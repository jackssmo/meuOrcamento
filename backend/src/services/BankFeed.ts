import { z } from "zod";
import type { ImportRow } from "../validators/dataTools.schema";

const record = z.object({
  id: z.string().min(1).max(160),
  description: z.string().min(1).max(255),
  type: z.enum(["DEBIT", "CREDIT"]),
  date: z.string(),
  amount: z.number(),
  status: z.string(),
  currencyCode: z.string(),
});
export function bankSettings(user: number) {
  const { PLUGGY_USER_ID, PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ACCOUNT_ID, PLUGGY_LOCAL_ACCOUNT } =
    process.env;
  if (
    String(user) !== PLUGGY_USER_ID ||
    !PLUGGY_CLIENT_ID ||
    !PLUGGY_CLIENT_SECRET ||
    !PLUGGY_ACCOUNT_ID ||
    !Number.isSafeInteger(Number(PLUGGY_LOCAL_ACCOUNT)) ||
    Number(PLUGGY_LOCAL_ACCOUNT) < 1
  )
    return null;
  return {
    clientId: PLUGGY_CLIENT_ID,
    clientSecret: PLUGGY_CLIENT_SECRET,
    accountId: PLUGGY_ACCOUNT_ID,
    local: Number(PLUGGY_LOCAL_ACCOUNT),
  };
}
type Settings = NonNullable<ReturnType<typeof bankSettings>>;
export async function bankRows(config: Settings, request = fetch) {
  const base = "https://api.pluggy.ai";
  const auth = await request(base + "/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ clientId: config.clientId, clientSecret: config.clientSecret }),
  });
  if (!auth.ok) throw new Error("Autenticação indisponível");
  const { apiKey } = z.object({ apiKey: z.string().min(1) }).parse(await auth.json());
  const rows: ImportRow[] = [];
  const from = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  for (let page = 1; page <= 10; page++) {
    const params = new URLSearchParams({
      accountId: config.accountId,
      from,
      page: String(page),
      pageSize: "500",
    });
    const response = await request(base + "/transactions?" + params, {
      headers: { "X-API-KEY": apiKey },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Consulta indisponível");
    const data = z
      .object({ results: z.array(record), totalPages: z.number().int() })
      .parse(await response.json());
    for (const t of data.results) {
      if (t.status !== "POSTED" || !t.amount || t.currencyCode !== "BRL") continue;
      rows.push({
        description: t.description,
        date: z.iso.date().parse(t.date.slice(0, 10)),
        amount: Math.round(Math.abs(t.amount) * 100) / 100,
        type: t.type === "DEBIT" ? "expense" : "income",
        account_id: config.local,
        is_paid: true,
        card: null,
        reference: "pluggy:" + t.id,
      });
    }
    if (page >= data.totalPages) return rows;
  }
  throw new Error("Mais de 5000 linhas");
}
