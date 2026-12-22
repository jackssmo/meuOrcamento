import { z } from 'zod';
import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';
import { copyPreviousBudget, moveBudget, readBudget } from '../repositories/BudgetRepository';
import { financialSchemas, money } from '../validators/financial.schema';
import { extendSchedules } from '../repositories/RecurrenceRepository';

const period = financialSchemas.budgets.pick({ month: true, year: true });
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const transfer = period.extend({
  source_id: id, destination_id: id, amount: money.positive(),
}).refine(data => data.source_id !== data.destination_id);

export async function budgetOverview(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const input = period.safeParse({ month: Number(req.query.month), year: Number(req.query.year) });
  if (!input.success) return res.status(400).json({ error: 'Período inválido para o orçamento.' });
  await extendSchedules(req.user.id, input.data.year);
  return res.json(await readBudget(req.user.id, input.data));
}

export async function copyBudget(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const input = period.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: 'Período inválido para o orçamento.' });
  return res.json({ copied: await copyPreviousBudget(req.user.id, input.data) });
}

export async function transferBudget(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const input = transfer.safeParse(req.body);
  if (!input.success) return res.status(400).json({ error: 'Escolha categorias diferentes e informe um valor positivo.' });
  await extendSchedules(req.user.id, input.data.year);
  const result = await moveBudget(req.user.id,input.data);
  if (result === 'missing') return res.status(404).json({ error: 'Orçamento não encontrado neste mês.' });
  if (result === 'insufficient') return res.status(409).json({ error: 'Valor acima do disponível para transferir ou do limite de destino.' });
  return res.status(204).send();
}
