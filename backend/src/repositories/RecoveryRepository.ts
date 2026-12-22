import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import db from "../config/db";
import { itemSchema } from "./PersonalRepository";
import { financialBackup, tables } from "./DataToolsRepository";

const fail = (message: string) => Object.assign(new Error(message), { statusCode: 409 });
const day = "(now() AT TIME ZONE 'America/Sao_Paulo')::date";
export async function snapshot(user: number, daily: boolean, client: Pick<PoolClient, "query"> = db) {
  if (
    daily &&
    (await client.query(`SELECT 1 FROM financial_snapshots WHERE user_id=$1 AND daily=${day}`, [user])).rows
      .length
  )
    return;
  const data = await financialBackup(user, client);
  await client.query(
    `INSERT INTO financial_snapshots(user_id,daily,payload) VALUES($1,CASE WHEN $2 THEN ${day} END,$3)
     ON CONFLICT DO NOTHING`,
    [user, daily, data],
  );
  await client.query(
    `DELETE FROM financial_snapshots WHERE user_id=$1 AND id IN (
    SELECT id FROM financial_snapshots WHERE user_id=$1 AND daily IS NOT NULL ORDER BY id DESC OFFSET 30)`,
    [user],
  );
}

export async function recover(user: number, body: unknown) {
  const { file, id, confirm } = z
    .object({
      file: z.unknown().optional(),
      id: z.string().regex(/^\d+$/).optional(),
      confirm: z.string().length(64).optional(),
    })
    .parse(body);
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [user]);
    const source = id
      ? (await client.query("SELECT payload FROM financial_snapshots WHERE user_id=$1 AND id=$2", [user, id]))
          .rows[0]?.payload
      : file;
    const data = z.record(z.string(), z.unknown()).parse(source);
    const version = z.union([z.literal(1), z.literal(2)]).parse(data.version);
    const cycle = z.number().int().min(0).max(31).parse(data.cycle_day);
    if (version === 2 && String(data.owner) !== String(user)) throw fail("Backup de outro usuário.");
    if (version === 1) data.personal_items = [];
    const selected = [...tables, "goal_movements"];
    const count: Record<string, number> = {};
    const goals = new Set<string>();
    for (const table of selected) {
      const rows = z.array(z.record(z.string(), z.unknown())).parse(data[table]);
      count[table] = rows.length;
      for (const row of rows) {
        if (table === "personal_items") itemSchema.parse(row);
        if (table === "goals") goals.add(String(row.id));
        if (table === "goal_movements" ? !goals.has(String(row.goal_id)) : String(row.user_id) !== String(user))
          throw fail("Vínculo inválido ou dados de outro usuário.");
        if (
          "id" in row &&
          !["personal_items", "recurrences", "import_batches"].includes(table) &&
          (!Number.isSafeInteger(Number(row.id)) || Number(row.id) < 1)
        )
          throw fail("Identificador inválido.");
      }
    }
    const token = createHash("sha256").update(JSON.stringify(data)).digest("hex");
    if (confirm && confirm !== token) throw fail("O backup mudou. Revise novamente.");
    const current = (await client.query("SELECT count(*)::int AS n FROM transactions WHERE user_id=$1", [user]))
      .rows[0].n;
    if (confirm) await snapshot(user, false, client);
    // Test the same FK, unique, type and check constraints in the preview and roll it back.
    for (const table of [...tables].reverse())
      await client.query("DELETE FROM " + table + " WHERE user_id=$1", [user]);
    await client.query("UPDATE users SET cycle_day=$1 WHERE id=$2", [cycle, user]);
    for (const table of selected) {
      if (count[table])
        await client.query(
          `INSERT INTO ${table} OVERRIDING SYSTEM VALUE
        SELECT * FROM jsonb_populate_recordset(NULL::${table},$1::jsonb)`,
          [JSON.stringify(data[table])],
        );
    }
    await client.query(confirm ? "COMMIT" : "ROLLBACK");
    return { token, count, current, restored: !!confirm };
  } catch (e) {
    await client.query("ROLLBACK");
    if (e instanceof z.ZodError || (e as { statusCode?: number }).statusCode) throw e;
    throw fail(
      "Não foi possível restaurar. Confira o formato e os vínculos do backup. Nenhuma alteração foi salva.",
    );
  } finally {
    client.release();
  }
}
