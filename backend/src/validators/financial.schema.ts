import { z } from 'zod';

// DECIMAL(12,2). Comparing the round trip accepts amounts like 0.29.
export const money = z.number().finite().min(0).max(9_999_999_999.99)
  .refine(value => Math.round(value * 100) / 100 === value, {
    message: 'Use no máximo duas casas decimais.',
  });
const name = z.string().trim().min(2).max(120);

export const transferSchema = z.object({
  source_account_id: z.number().int().positive().max(2147483647),
  destination_account_id: z.number().int().positive().max(2147483647),
  amount: money.positive(),
  date: z.iso.date().refine(day => !day.startsWith('0000')),
  description: z.string().trim().max(160).default(''),
}).refine(data => data.source_account_id !== data.destination_account_id);

export type TransferInput = z.infer<typeof transferSchema>;

const cardDay = z.number().int().min(1).max(31).nullable().optional();
const cardFields = z.object({
  name,
  credit_limit: money.optional().default(0),
  closing_day: cardDay,
  due_day: cardDay,
});

function hasPairedDays({ closing_day, due_day }: Pick<z.infer<typeof cardFields>, 'closing_day' | 'due_day'>) {
  return (typeof closing_day === 'number' && typeof due_day === 'number') || closing_day === due_day;
}
const cycleMessage = 'Informe fechamento e vencimento juntos ou deixe ambos em branco.';
export const cardPatch = cardFields.partial().refine(hasPairedDays, cycleMessage);

export const financialSchemas = {
  cards: cardFields.refine(hasPairedDays, cycleMessage),
  accounts: z.object({
    name: name.max(80),
    type: z.enum(['checking', 'cash', 'savings', 'credit_card']),
    initial_balance: z.number().refine(value => money.safeParse(Math.abs(value)).success).optional(),
    credit_limit: money.nullable().optional(),
    closing_day: z.number().int().min(1).max(31).nullable().optional(),
    due_day: z.number().int().min(1).max(31).nullable().optional(),
  }),
  categories: z.object({
    name: z.string().trim().min(2).max(80),
    type: z.enum(['income', 'expense', 'both']),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  }),
  budgets: z.object({
    category: z.string().trim().min(1).max(80).toLowerCase(),
    rollover: z.boolean().optional(),
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2200),
    amount: money,
  }),
  goals: z.object({
    name,
    target_amount: money.positive(),
    current_amount: money.optional(),
    deadline: z.iso.date().refine(day => !day.startsWith('0000')).nullable().optional(),
    account_id: z.number().int().positive().nullable().optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    icon: z.enum(['piggy', 'target', 'shield', 'wallet', 'bank', 'growth']).optional(),
  }),
} as const;

export const goalPatch = financialSchemas.goals.partial();
export type GoalPatch = z.infer<typeof goalPatch>;
export type GoalInput = z.infer<typeof financialSchemas.goals>;
export const goalMovementSchema = z.object({
  amount: money.positive(),
  note: z.string().trim().max(160).default(''),
});

export type FinancialResource = keyof typeof financialSchemas;
