import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';
import { readTransfers, removeTransfer, saveTransfer } from '../repositories/AccountRepository';
import { transferSchema } from '../validators/financial.schema';

function validId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export async function listTransfers(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 1 || year > 9999) {
    return res.status(400).json({ error: 'Informe mês e ano válidos.' });
  }
  return res.json(await readTransfers(req.user.id, month, year));
}

export async function writeTransfer(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const id = req.params.id === undefined ? undefined : Number(req.params.id);
  if (id !== undefined && !validId(id)) return res.status(400).json({ error: 'Transferência inválida.' });
  const input = transferSchema.safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ error: 'Informe contas diferentes, data válida e valor positivo com até duas casas decimais.' });
  }
  try {
    const transfer = await saveTransfer(req.user.id, input.data, id);
    if (!transfer) return res.status(404).json({ error: 'Transferência não encontrada.' });
    return res.status(id === undefined ? 201 : 200).json(transfer);
  } catch (error) {
    if ((error as { code?: string }).code === '23503') {
      return res.status(400).json({ error: 'Selecione duas contas suas.' });
    }
    throw error;
  }
}

export async function deleteTransfer(req: AuthRequest, res: Response) {
  if (!req.user) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const id = Number(req.params.id);
  if (!validId(id)) return res.status(400).json({ error: 'Transferência inválida.' });
  if (!await removeTransfer(req.user.id, id)) return res.status(404).json({ error: 'Transferência não encontrada.' });
  return res.status(204).send();
}
