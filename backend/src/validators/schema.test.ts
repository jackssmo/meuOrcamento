import { describe, it, expect } from 'vitest';
import { transactionSchema } from './transaction.schema';
import { cardPatch, financialSchemas } from './financial.schema';

describe('Transaction Schema', () => {
  it('should accept valid transaction with is_paid true', () => {
    const data = {
      description: 'Supermercado',
      amount: 150.50,
      type: 'expense',
      category: 'alimentacao',
      date: '2026-10-23',
      card: 'Nubank',
      is_paid: true,
    };
    const parsed = transactionSchema.safeParse(data);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.is_paid).toBe(true);
    }
  });

  it('should default is_paid to false when not provided', () => {
    const data = {
      description: 'Supermercado',
      amount: 150.50,
      type: 'expense',
      category: 'alimentacao',
      date: '2026-10-23',
    };
    const parsed = transactionSchema.safeParse(data);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.is_paid).toBe(false);
    }
  });
});

describe('Financial Schemas - Cards', () => {
  it('requires a pair of valid days or a complete reset', () => {
    for (const days of [{ closing_day: 25 }, { due_day: null }, { closing_day: 0, due_day: 5 },
      { closing_day: 31, due_day: 32 }, { closing_day: 5, due_day: null }]) {
      expect(financialSchemas.cards.safeParse({ name: 'Inter', ...days }).success).toBe(false);
      expect(cardPatch.safeParse(days).success).toBe(false);
    }
    expect(cardPatch.safeParse({ closing_day: null, due_day: null }).success).toBe(true);
  });

  it('should accept card with credit_limit', () => {
    const parsed = financialSchemas.cards.safeParse({
      name: 'Nubank Ultravioleta',
      credit_limit: 10000,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.credit_limit).toBe(10000);
    }
  });

  it('should default credit_limit to 0 when omitted', () => {
    const parsed = financialSchemas.cards.safeParse({
      name: 'Inter Mastercard',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.credit_limit).toBe(0);
    }
  });
});

describe('monetary amounts', () => {
  const data = { description: 'Livro', category: 'estudo', type: 'expense', date: '2026-01-15' };

  it.each([0, -1, 0.001, 1.005, 10_000_000_000])('rejects invalid amount %s', amount => {
    expect(transactionSchema.safeParse({ ...data, amount }).success).toBe(false);
  });

  it('accepts exact cents through the DECIMAL(12,2) limit', () => {
    for (const amount of [0.01, 0.29, 9_999_999_999.99]) {
      expect(transactionSchema.safeParse({ ...data, amount }).success).toBe(true);
    }
  });

  it('validates frequency, end dates and reminders separately from installments', () => {
    const fixed = { ...data, amount: 0.01, is_fixed: true, frequency: 'weekly' };
    expect(transactionSchema.safeParse({ ...fixed, recurrence_end_date: null }).success).toBe(true);
    expect(transactionSchema.safeParse({ ...fixed, recurrence_end_date: '2026-01-14' }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...fixed, frequency: 'daily' }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...fixed, amount: 50, installments: 2 }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...fixed, is_fixed: false }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...fixed, reminder_days: 31 }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...fixed, type: 'income', subscription: true }).success).toBe(false);
  });

  it('requires at least one cent per installment on creation', () => {
    expect(transactionSchema.safeParse({ ...data, amount: 0.59, installments: 60 }).success).toBe(false);
    expect(transactionSchema.safeParse({ ...data, amount: 0.60, installments: 60 }).success).toBe(true);
  });

  it('also validates precision in card limits and savings targets', () => {
    expect(financialSchemas.cards.safeParse({ name: 'Card', credit_limit: 0.001 }).success).toBe(false);
    expect(financialSchemas.goals.safeParse({ name: 'Goal', target_amount: 2.333 }).success).toBe(false);
  });
});
