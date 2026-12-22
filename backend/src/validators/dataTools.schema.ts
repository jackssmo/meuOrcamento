import { z } from 'zod';
import { money } from './financial.schema';

const text = (max: number) => z.string().trim().min(1).max(max).refine(v => !v.includes('\0'));
const id = z.number().int().positive();
const kind = z.enum(['income', 'expense']);
const category = text(80).transform(v => v.toLowerCase());
const threshold=z.preprocess(v=>v===''?null:v==null?v:Number(v),money.nullish());
export const ruleSchema = z.object({ pattern: text(120), kind: z.enum(['income','expense','both']), category,
  min:threshold,max:threshold,card:z.string().trim().max(120).optional()
}).refine(v=>v.min==null||v.max==null||v.max>=v.min);
export const filterSchema = z.object({
  name: text(80),
  filters: z.object({
    search: z.string().max(255).optional(), recurring: z.boolean().optional(),
    type: kind.optional(), status: z.enum(['paid','pending']).optional(),
    category: text(80).optional(), card: text(120).optional(),
    account_id: z.union([id, z.literal('none')]).optional(),
    group: z.enum(['category','card']).optional(),
  }),
});
export const importRow = z.object({
  date: z.iso.date().refine(d => !d.startsWith('0000')), description: text(255),
  type: kind, amount: money.positive(), category: category.optional(),
  is_paid: z.boolean(), account_id: id.nullable(), card: text(120).nullable(),
  reference: text(180).nullable(), allowSimilar: z.boolean().optional(), match:id.optional(),
});
export const previewSchema = z.object({ rows: z.array(importRow).min(1).max(5000) });
export const commitSchema = previewSchema.extend({ id: z.uuid(), filename: text(255) });
export const batchEditSchema = z.object({
  ids: z.array(id).min(1).max(100).refine(ids => new Set(ids).size === ids.length),
  account_id: id.nullable().optional(), category: category.optional(), is_paid: z.boolean().optional(),
}).refine(input => input.category || input.account_id !== undefined || input.is_paid !== undefined);
export const suggestionSchema = z.object({ description: text(255), type: kind,amount:money.optional(),card:z.string().max(120).optional() });
export type ImportRow = z.infer<typeof importRow>;
export type BatchEdit = z.infer<typeof batchEditSchema>;
