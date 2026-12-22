import { Router } from "express";
import { z } from "zod";
import type { AuthRequest } from "../middleware/auth.middleware";
import db from "../config/db";
import { money } from "../validators/financial.schema";
import { createItem, confirmIncome, personalData, settle } from "../repositories/PersonalRepository";

const router = Router();
const owner = (req: AuthRequest) => req.user!.id;
router.get("/", async (req, res) => {
  res.set("Cache-Control", "no-store").json(await personalData(owner(req)));
});
router.post("/", async (req, res) => {
  res.status(201).json(await createItem(owner(req), req.body));
});
router.post("/receive", async (req, res) => {
  await confirmIncome(owner(req), req.body);
  res.sendStatus(204);
});
router.post("/settle", async (req, res) => {
  await settle(owner(req), req.body);
  res.sendStatus(204);
});
router.patch("/:id", async (req, res) => {
  const key = z.uuid().parse(req.params.id);
  const v = z
    .union([z.object({ end: z.iso.date() }), z.object({ balance: money }), z.object({ amount: money })])
    .parse(req.body);
  const { rows } = await db.query(
    `UPDATE personal_items SET details=details||$3::jsonb,amount=coalesce($4,amount)
    WHERE user_id=$1 AND id=$2 AND kind=ANY($5::text[]) AND (NOT ($3::jsonb ? 'end') OR ($3::jsonb->>'end')::date>=start_date) RETURNING id`,
    [
      owner(req),
      key,
      JSON.stringify(v),
      "amount" in v ? v.amount : null,
      "amount" in v
        ? ["asset", "investment", "envelope", "reserve"]
        : "balance" in v
          ? ["debt"]
          : ["salary", "pix"],
    ],
  );
  res.sendStatus(rows.length ? 204 : 404);
});
router.delete("/:id", async (req, res) => {
  const { rows } = await db.query(
    `WITH removed AS (DELETE FROM personal_items WHERE user_id=$1 AND id=$2 RETURNING id,kind),
    pending AS (DELETE FROM transactions WHERE user_id=$1 AND installment_group_id IN (SELECT id::text FROM removed WHERE kind='debt')
    AND NOT is_paid AND matched_batch IS NULL) SELECT id FROM removed`,
    [owner(req), z.uuid().parse(req.params.id)],
  );
  res.sendStatus(rows.length ? 204 : 404);
});
router.put("/split/:id", async (req, res) => {
  const parts = z
    .array(z.object({ category: z.string().trim().min(1).max(80).toLowerCase(), amount: money.positive() }))
    .min(2)
    .max(50)
    .nullable()
    .parse(req.body.parts);
  const { rows } = await db.query(
    `UPDATE transactions SET allocation=$3::jsonb WHERE user_id=$1 AND id=$2 AND type='expense'
    AND NOT recurrence_hidden AND ($3::jsonb IS NULL OR valid_allocation($3::jsonb,amount)) RETURNING id`,
    [owner(req), z.coerce.number().int().positive().parse(req.params.id), parts ? JSON.stringify(parts) : null],
  );
  if (!rows.length) return res.status(409).json({ error: "A divisão precisa somar o valor exato da compra." });
  return res.sendStatus(204);
});
export default router;
