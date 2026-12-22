import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, _next) => {
  if(error?.constraint==='allocation_total') return res.status(409).json({error:'Remova a divisão antes de alterar o valor ou o tipo.'});
  if (error?.code === '42P01' && _req.originalUrl.includes('/financial/tools')) {
    return res.status(503).json({ error: 'Aplique a migração 015 no backend para habilitar as ferramentas do extrato.' });
  }
  if (error?.type === 'entity.too.large') return res.status(413).json({ error: 'Arquivo muito grande. Divida os lançamentos em lotes menores.' });
  if (error?.code === '23503' && error.constraint === 'fk_goals_account_owner') {
    return res.status(409).json({ error: 'Verifique a conta vinculada à meta.' });
  }
  if (error?.code === '23505' && error.table === 'budgets') {
    return res.status(409).json({ error: 'Já existe um limite para essa categoria neste mês.' });
  }
  if (error instanceof ZodError) {
    return res.status(400).json({
      error: 'Dados inválidos.',
      details: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }

  const status = typeof error?.statusCode === 'number' ? error.statusCode : 500;
  const message = status >= 500 ? 'Erro interno do servidor.' : error.message;
  if (status >= 500) console.error(error);
  return res.status(status).json({ error: message });
};
