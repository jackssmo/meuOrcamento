import type { Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middleware/auth.middleware';
import { readAdvancedReport } from '../repositories/ReportRepository';
import { extendSchedules } from '../repositories/RecurrenceRepository';

const day = z.iso.date().refine(value => !value.startsWith('0000'));
const filters = z.object({
  start: day, end: day, compareStart: day, compareEnd: day,
  account: z.union([z.literal('none'), z.string().regex(/^[1-9]\d*$/).refine(v => Number.isSafeInteger(Number(v)))]).optional(),
  card: z.string().max(120).optional(),
  basis: z.enum(['budget', 'date']).optional(),
  scope: z.enum(['realized', 'all']).default('realized'),
}).refine(q => q.start <= q.end && q.compareStart <= q.compareEnd);

export type ReportFilters = z.infer<typeof filters>;

export async function advancedReport(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const parsed = filters.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'Verifique os períodos e filtros do relatório.' });
  const query = parsed.data;
  const year = Math.max(Number(query.end.slice(0, 4)), Number(query.compareEnd.slice(0, 4)));
  await extendSchedules(req.user.id, query.scope === 'all' ? year : undefined);
  const report = await readAdvancedReport(req.user.id, query);
  if (!report) return res.status(404).json({ error: 'Conta não encontrada.' });
  return res.status(200).json(report);
}
