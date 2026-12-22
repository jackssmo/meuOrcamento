import { DEFAULT_CATEGORY_LABELS } from "../constants/designSystem";

export type GroupMode = "list" | "card" | "category";

export function displayName(value: string): string {
  const normalized = value.toLowerCase().trim();
  if (Object.hasOwn(DEFAULT_CATEGORY_LABELS, normalized)) {
    return DEFAULT_CATEGORY_LABELS[normalized];
  }
  return value.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());
}
