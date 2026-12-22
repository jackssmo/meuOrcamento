import type { Account, CardItem, Transaction, TransactionFilters } from "../../types/models";
import type { SavedFilters, ToolData } from "../../hooks/useDataTools";

export type ToolProps = {
  accounts: Account[]; cards: CardItem[]; categories: string[]; items: Transaction[];
  filters: Omit<TransactionFilters,"page"|"pageSize">; restore: (filters: SavedFilters) => void;
};
export type Actions = {
  data: ToolData; busy: boolean;
  run: (work: () => Promise<string>, change?: "transactions" | "tools") => Promise<boolean>;
};
