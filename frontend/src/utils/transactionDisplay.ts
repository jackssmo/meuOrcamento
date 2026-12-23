// Display old, unaccented transaction keys without creating selectable categories.
const legacyLabels: Record<string, string> = {
  alimentacao: "Alimentação",
  salario: "Salário",
  saude: "Saúde",
  educacao: "Educação",
  dividas: "Dívidas",
};

export type GroupMode = "list" | "card" | "category";

export function displayName(value: string): string {
  const normalized = value.toLowerCase().trim();
  if (Object.hasOwn(legacyLabels, normalized)) {
    return legacyLabels[normalized];
  }
  return value.replace(/_/g, " ").replace(/(^|\s)\p{L}/gu, l => l.toLocaleUpperCase("pt-BR"));
}
