import { z } from 'zod';
import { money } from './financial.schema';

export const transactionUpdateSchema = z.object({
  description: z.string().trim().min(2, 'A descrição deve ter pelo menos 2 caracteres.'),
  amount: money.positive('O valor deve ser maior que zero.'),
  type: z.enum(['income', 'expense']),
  category: z.string().trim().min(1, 'A categoria é obrigatória.'),
  date: z.union([
    z.iso.date().transform(day => new Date(day + 'T00:00:00Z')),
    z.date(),
  ], { message: 'Informe uma data válida no formato AAAA-MM-DD.' }),
  is_fixed: z.boolean().optional().default(false),
  installments: z.number().int().min(1).max(60).optional().default(1),
  account_id: z.number().int().positive().max(2147483647).nullable().optional(),
  card: z.string().trim().min(2).max(120).nullable().optional(),
  is_paid: z.boolean().optional().default(false),
});

// Only creation receives the purchase total. An update receives a single installment.
export const transactionSchema = transactionUpdateSchema.extend({
  frequency: z.enum(['weekly', 'biweekly', 'monthly', 'yearly']).optional(),
  recurrence_end_date: z.iso.date().nullable().optional(),
  subscription: z.boolean().optional(),
  reminder_days: z.number().int().min(0).max(30).nullable().optional(),
}).refine(
  data => !data.frequency || data.is_fixed,
  { message: 'Escolha uma frequência para a recorrência.' },
).refine(
  data => !data.recurrence_end_date || (data.frequency && data.recurrence_end_date >= data.date.toISOString().slice(0, 10)),
  { message: 'O encerramento deve ser igual ou posterior ao início.' },
).refine(
  data => (!data.subscription && data.reminder_days == null) || (data.frequency && data.type === 'expense'),
  { message: 'Assinaturas e lembretes exigem uma despesa recorrente.' },
).refine(
  data => !data.is_fixed || data.installments === 1,
  { path: ['installments'], message: 'Escolha recorrência ou parcelamento.' },
).refine(
  data => data.type !== 'expense' || Math.round(data.amount * 100) >= data.installments,
  { path: ['amount'], message: 'Cada parcela deve ter pelo menos R$ 0,01.' },
);

export type TransactionInput = z.infer<typeof transactionSchema>;
