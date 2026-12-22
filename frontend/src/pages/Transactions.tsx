import { useAccounts, useCards, useCategories, useTransactions } from "../hooks/useFinancialQueries";
import { useDeleteTransaction } from "../hooks/useFinancialMutations";
import { FinancialRequestStatus } from "../components/ui/FinancialRequestStatus";
import { useDesktop } from "../hooks/useDesktop";
import { useLocation, useNavigate } from "react-router-dom";
import { lazy, Suspense, useState, useRef, useEffect, useMemo } from "react";
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  X,
  SlidersHorizontal,
  Check,
} from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { useFinancial } from "../hooks/useFinancial";
import { useDebounce } from "../hooks/useDebounce";
import { Card } from "../components/ui/Card";
import { DeleteTransactionModal } from "../components/transaction/DeleteTransactionModal";
import { displayName, type GroupMode } from "../utils/transactionDisplay";
import { TransactionList } from "../components/transaction/TransactionList";
import { DEFAULT_CATEGORY_LABELS } from "../constants/designSystem";
import type { Transaction } from "../types/models";

const ToolsDialog = lazy(() => import("../components/tools/ToolsDialog"));

export function Transactions() {
  const desktop = useDesktop();
  const {
    selectedMonth,
    cycleRange,
    selectedYear,
  } = useFinancial();

  // Estados de filtros
  const location = useLocation();
  const navigate = useNavigate();
  const tool = new URLSearchParams(location.search).get("tools");
  function openTool(value: string) {
    const query = new URLSearchParams(location.search);
    if (value) query.set("tools",value);
    else query.delete("tools");
    navigate({ search:query.toString() }, {replace:true});
  }
  const searchField = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (location.search === "?search") {
      searchField.current?.focus();
      searchField.current?.select();
    }
  }, [location]);
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebounce(searchInput, 300);

  const [recurring, setRecurring] = useState(false);
  const [onlyType, setOnlyType] = useState<"all" | "income" | "expense">("all");
  const [status, setStatus] = useState<"all" | "paid" | "pending">(location.search === "?status=pending" ? "pending" : "all");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedCard, setSelectedCard] = useState("");
  const [groupMode, setGroupMode] = useState<GroupMode>("list");

  const [selectedAccount, setSelectedAccount] = useState(() => new URLSearchParams(location.search).get("account_id") ?? "");
  const accounts = useAccounts();
  const cards = useCards();
  const categories = useCategories();
  const cardsList = cards.data ?? [];
  const deletion = useDeleteTransaction();

  // Estados dos modais de exclusão e drawer mobile
  const [transactionToDelete, setTransactionToDelete] = useState<Transaction | null>(null);
  const isDeleting = deletion.isPending;
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Lista combinada de categorias
  const allCategoryOptions = useMemo(() => {
    const defaultKeys = Object.keys(DEFAULT_CATEGORY_LABELS);
    const customKeys = (categories.data ?? []).map((c) => c.name.toLowerCase());
    return Array.from(new Set([...defaultKeys, ...customKeys])).sort();
  }, [categories.data]);

  const filters = useMemo(() => ({
    month: selectedMonth,
    year: selectedYear,
    search: debouncedSearch || undefined,
    recurring: recurring || undefined,
    type: onlyType === "all" ? undefined : onlyType,
    status: status === "all" ? undefined : status,
    category: selectedCategory || undefined,
    card: selectedCard || undefined,
    account_id: selectedAccount === "none" ? "none" as const : selectedAccount ? Number(selectedAccount) : undefined,
    group: groupMode === "list" ? undefined : groupMode,
  }), [selectedMonth, selectedYear, debouncedSearch, recurring, onlyType, status, selectedCategory, selectedCard, selectedAccount, groupMode]);

  const [pagination, setPagination] = useState({ filters, page: 1 });
  const page = pagination.filters === filters ? pagination.page : 1;
  if (pagination.filters !== filters) setPagination({ filters, page: 1 });

  const request = useTransactions({ ...filters, page, pageSize: 20 });
  const isLoading = request.isFetching;
  const totalCount = request.data?.pagination.total ?? 0;
  const totalPages = request.data?.pagination.totalPages ?? 1;
  if (request.data && page > Math.max(1, totalPages)) setPagination({ filters, page: Math.max(1, totalPages) });

  // Contador de filtros ativos
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (debouncedSearch) count += 1;
    if (recurring) count += 1;
    if (onlyType !== "all") count += 1;
    if (status !== "all") count += 1;
    if (selectedCategory) count += 1;
    if (selectedCard) count += 1;
    if (selectedAccount) count += 1;
    return count;
  }, [debouncedSearch, recurring, onlyType, status, selectedCategory, selectedCard, selectedAccount]);

  function handleClearFilters() {
    setSearchInput("");
    setOnlyType("all");
    setRecurring(false);
    setStatus("all");
    setSelectedCategory("");
    setSelectedCard("");
    setSelectedAccount("");
    setGroupMode("list");
  }

  const recurringFilter = (
    <label className="inline-flex items-center gap-2 py-1 text-xs font-semibold text-[#236344] cursor-pointer">
      <input type="checkbox" checked={recurring} onChange={event => setRecurring(event.target.checked)}
        className="h-4 w-4 accent-[#236344]" />
      Só recorrentes
    </label>
  );

  const accountFilter = (
    <select
      value={selectedAccount}
      aria-label="Filtrar por conta"
      onChange={event => setSelectedAccount(event.target.value)}
      className="bespoke-input text-xs sm:text-sm bg-white"
    >
      <option value="">Todas as contas</option>
      <option value="none">Sem conta</option>
      {accounts.data?.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
    </select>
  );

  // Confirmar exclusão (com suporte a ?scope=series)
  async function handleConfirmDelete(scope?: "series") {
    if (!transactionToDelete) return;

    try {
      const res = await deletion.mutateAsync({ id: transactionToDelete.id, scope });
      toast.success(res?.message || "Transação excluída com sucesso!");
      setTransactionToDelete(null);
    } catch (error) {
      if (isAxiosError(error)) {
        toast.error(error.response?.data?.error || "Erro ao excluir transação.");
      } else {
        toast.error("Erro inesperado ao excluir.");
      }
    }
  }

  return (
    <div className="desk-page space-y-6 animate-in fade-in duration-150">
      {cycleRange && <p className="lg:hidden text-xs font-semibold text-[#236344]">Ciclo de {cycleRange}</p>}
      {/* 2. Barra de Busca e Filtros Combináveis */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2 text-sm text-[#64756a]">
          <h2 className="font-semibold text-[#1b2920]">Extrato do mês</h2>
          <span>{totalCount} {totalCount === 1 ? "lançamento" : "lançamentos"}{activeFiltersCount > 0 && " · " + activeFiltersCount + (activeFiltersCount === 1 ? " filtro" : " filtros")}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[["import","Importar"],["export","Exportar"],["batch","Editar em lote"],["filters","Filtros salvos"],["rules","Regras"],["notices","Notificações"]].map(([key,label]) =>
            <button key={key} onClick={() => openTool(key)} className="cursor-pointer rounded-lg border border-[#ded7cb] bg-[#fbf9f4] px-3 py-2 text-xs font-semibold text-[#236344] hover:bg-[#eef7f2]">{label}</button>)}
        </div>
        {tool && <Suspense fallback={<p role="status">Carregando ferramentas…</p>}>
          <ToolsDialog initial={tool} close={() => openTool("")}
            accounts={accounts.data ?? []} cards={cardsList} categories={allCategoryOptions} items={request.data?.data ?? []}
            filters={filters} restore={f => {
              setSearchInput(f.search ?? ""); setRecurring(!!f.recurring); setOnlyType(f.type ?? "all");
              setStatus(f.status ?? "all"); setSelectedCategory(f.category ?? ""); setSelectedCard(f.card ?? "");
              setSelectedAccount(String(f.account_id ?? "")); setGroupMode(f.group ?? "list");
              openTool("");
            }} />
        </Suspense>}
        {/* Linha da Busca Textual + Botão Drawer Mobile */}
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64756a] absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              ref={searchField}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={desktop ? "Buscar por descrição, cartão ou categoria..." : "Buscar transações..."}
              className="bespoke-input pl-10 pr-9 text-sm"
              aria-label="Buscar transações"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput("")}
                className="absolute right-3 top-2.5 p-1 text-[#64756a] hover:text-[#1b2920] rounded cursor-pointer"
                title="Limpar busca"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Botão de Filtros no Mobile */}
          <button
            type="button"
            onClick={() => setIsMobileFilterOpen(true)}
            className="md:hidden relative flex items-center justify-center p-2.5 rounded-xl border border-[#ded7cb] bg-white text-[#1b2920] hover:bg-[#f4efe6] transition-colors cursor-pointer"
            title="Abrir filtros"
          >
            <Filter className="w-5 h-5" />
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#236344] text-white text-[10px] font-bold grid place-items-center">
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>

        {/* Filtros em Grid (Desktop / Telas Médias) */}
        <div className="hidden md:grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Filtro por Tipo */}
          <select
            value={onlyType}
            onChange={(e) => setOnlyType(e.target.value as "all" | "income" | "expense")}
            className="bespoke-input text-xs sm:text-sm bg-white"
          >
            <option value="all">Todos os tipos</option>
            <option value="income">Somente receitas</option>
            <option value="expense">Somente despesas</option>
          </select>

          {/* Filtro por Status */}
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as "all" | "paid" | "pending")}
            className="bespoke-input text-xs sm:text-sm bg-white"
          >
            <option value="all">Todos os status</option>
            <option value="paid">Somente pagas</option>
            <option value="pending">Somente pendentes</option>
          </select>

          {/* Filtro por Categoria */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bespoke-input text-xs sm:text-sm bg-white"
          >
            <option value="">Todas as categorias</option>
            {allCategoryOptions.map((cat) => (
              <option key={cat} value={cat}>
                {displayName(cat)}
              </option>
            ))}
          </select>

          {accountFilter}
          {/* Filtro por Cartão */}
          <select
            value={selectedCard}
            onChange={(e) => setSelectedCard(e.target.value)}
            className="bespoke-input text-xs sm:text-sm bg-white"
          >
            <option value="">Todos os cartões</option>
            {cardsList.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Linha de Atalhos Rápidos de Exibição e Agrupamento */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#ede7dc]">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
            <div className="hidden md:block">{recurringFilter}</div>
            {/* Status Rápido */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#64756a]">
              <span>Status:</span>
              {(
                [
                  ["all", "Todas"],
                  ["paid", "Pagas"],
                  ["pending", "Pendentes"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setStatus(val)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    status === val
                      ? val === "paid"
                        ? "bg-[#236344] text-white shadow-xs"
                        : val === "pending"
                        ? "bg-[#b86214] text-white shadow-xs"
                        : "bg-[#236344] text-white shadow-xs"
                      : "bg-[#f4efe6] text-[#64756a] hover:bg-[#ede5d8]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Agrupamento */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[#64756a]">
              <span>Exibir:</span>
              {(
                [
                  ["list", "Lista"],
                  ["card", "Por Cartão"],
                  ["category", "Por Categoria"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setGroupMode(val)}
                  className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    groupMode === val
                      ? "bg-[#152e22] text-white shadow-xs"
                      : "bg-[#f4efe6] text-[#64756a] hover:bg-[#ede5d8]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-bold text-[#b33a3a] hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </Card>

      {/* 3. Visualização: Tabela Desktop vs. Cards Mobile */}
      {(cards.isError || categories.isError || accounts.isError) && <FinancialRequestStatus queries={[cards, categories, accounts]} />}
      {!request.data || request.isError ? <FinancialRequestStatus queries={[request]} /> : (
      <Card padding="none" className="overflow-hidden">
        <TransactionList transactions={request.data.data} groupMode={groupMode} onDelete={setTransactionToDelete} />

        {/* 4. Paginação Editorial */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-[#e8e1d5] bg-[#fbf9f4] flex items-center justify-between gap-4 select-none">
            <span className="text-xs text-[#64756a] tabular-nums font-medium">
              Página <strong className="text-[#1b2920] font-bold">{page}</strong> de{" "}
              <strong className="text-[#1b2920] font-bold">{totalPages}</strong> ({totalCount} lançamentos)
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPagination({ filters, page: page - 1 })}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>

              <button
                type="button"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPagination({ filters, page: page + 1 })}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
              >
                <span>Próxima</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </Card>
      )}

      {/* 5. Mobile Bottom Sheet / Drawer de Filtros Deslizante */}
      {isMobileFilterOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/50 animate-in fade-in duration-150">
          <div className="w-full bg-white rounded-t-3xl border-t border-[#e8e1d5] p-6 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom duration-200">
            {/* Cabeçalho do Drawer */}
            <div className="flex items-center justify-between pb-3 border-b border-[#ede7dc]">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#236344]" />
                <h3 className="text-base font-bold text-[#1b2920]">
                  Filtros Avançados
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="p-1.5 text-[#64756a] hover:text-[#1b2920] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo dos Filtros */}
            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Tipo de Lançamento
                </label>
                <select
                  value={onlyType}
                  onChange={(e) => setOnlyType(e.target.value as "all" | "income" | "expense")}
                  className="bespoke-input text-sm bg-white"
                >
                  <option value="all">Todos os tipos</option>
                  <option value="income">Somente receitas</option>
                  <option value="expense">Somente despesas</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Status de Pagamento
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as "all" | "paid" | "pending")}
                  className="bespoke-input text-sm bg-white"
                >
                  <option value="all">Todos os status</option>
                  <option value="paid">Somente pagas</option>
                  <option value="pending">Somente pendentes</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Categoria
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="bespoke-input text-sm bg-white"
                >
                  <option value="">Todas as categorias</option>
                  {allCategoryOptions.map((cat) => (
                    <option key={cat} value={cat}>
                      {displayName(cat)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Conta
                </label>
                {accountFilter}
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Cartão de Crédito
                </label>
                <select
                  value={selectedCard}
                  onChange={(e) => setSelectedCard(e.target.value)}
                  className="bespoke-input text-sm bg-white"
                >
                  <option value="">Todos os cartões</option>
                  {cardsList.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Exibir
                </label>
                <div className="mb-2">{recurringFilter}</div>
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ["list", "Lista"],
                      ["card", "Por Cartão"],
                      ["category", "Por Categoria"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setGroupMode(val)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                        groupMode === val
                          ? "bg-[#152e22] text-white shadow-xs"
                          : "bg-[#f4efe6] text-[#64756a] hover:bg-[#ede5d8]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Ações no Rodapé do Drawer */}
            <div className="pt-4 border-t border-[#ede7dc] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleClearFilters}
                className="text-xs font-bold text-[#b33a3a] hover:underline cursor-pointer"
              >
                Limpar filtros
              </button>

              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="btn-primary py-2.5 px-5 text-sm font-semibold rounded-xl cursor-pointer"
              >
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>Ver Resultados ({totalCount})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Modal Editorial de Exclusão (sem window.confirm) */}
      <DeleteTransactionModal
        isOpen={Boolean(transactionToDelete)}
        transaction={transactionToDelete}
        onClose={() => setTransactionToDelete(null)}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />
    </div>
  );
}
