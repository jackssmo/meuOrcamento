import type { Response } from 'express';
import type { AuthRequest } from '../middleware/auth.middleware';
import { extendSchedules } from '../repositories/RecurrenceRepository';
import { readTimeline } from '../repositories/TimelineRepository';

export async function timeline(req: AuthRequest, res: Response) {
  const id = req.user?.id;
  if (!id) return res.status(401).json({ error: 'Usuário não autenticado.' });
  const { month, year } = req.query;
  if (month === undefined && year === undefined) {
    await extendSchedules(id);
    return res.json(await readTimeline(id));
  }
  if (typeof month !== 'string' || typeof year !== 'string' ||
      !/^\d{1,2}$/.test(month) || !/^\d{1,4}$/.test(year) ||
      Number(month) < 1 || Number(month) > 12 || Number(year) < 1) {
    return res.status(400).json({ error: 'Informe mês e ano válidos para o calendário.' });
  }
  await extendSchedules(id, Number(year));
  return res.json(await readTimeline(id, { month: Number(month), year: Number(year) }));
}
