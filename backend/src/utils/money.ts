export function toCents(amount: number): number {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents) || cents / 100 !== amount) {
    throw new Error('Valor inválido em centavos.');
  }
  return cents;
}

export function splitAmountInCents(amount: number, parts: number): number[] {
  const totalCents = toCents(amount);
  if (!Number.isInteger(parts) || parts < 1 || parts > 60 || totalCents < parts) {
    throw new Error('Parcelamento inválido.');
  }
  const baseCents = Math.floor(totalCents / parts);
  const remainder = totalCents % parts;
  return Array.from({ length: parts }, (_, index) => baseCents + (index < remainder ? 1 : 0));
}
