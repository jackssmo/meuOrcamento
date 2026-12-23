import { Fragment, useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight, CreditCard, Layers, Pencil, Trash2 } from "lucide-react";
import { useFinancial } from "../../hooks/useFinancial";
import { useTogglePayment } from "../../hooks/useFinancialMutations";
import { displayName, type GroupMode } from "../../utils/transactionDisplay";
import { financeToday, formatCurrency, formatDate } from "../../utils/formatters";
import type { Transaction } from "../../types/models";

interface TransactionListProps {
  transactions: Transaction[];
  groupMode: GroupMode;
  onDelete: (transaction: Transaction) => void;
}

export function TransactionList({ transactions, groupMode, onDelete }: TransactionListProps) {
  const { openEditTransaction } = useFinancial();
  const handleTogglePaid = useTogglePayment();
  const today = financeToday().iso;

  // Agrupamento de transações
  const groupedTransactions = useMemo(() => {
    if (groupMode === "list") {
      return [["Todas as transações", transactions] as const];
    }
    const groups = transactions.reduce<Record<string, Transaction[]>>((acc, t) => {
      const key = groupMode === "card" ? t.card || "Sem cartão" : t.category;
      (acc[key] ||= []).push(t);
      return acc;
    }, Object.create(null));

    return Object.entries(groups).sort(([first], [second]) => {
      if (groupMode === "card") {
        if (first === "Sem cartão") return 1;
        if (second === "Sem cartão") return -1;
      }
      return first.localeCompare(second);
    });
  }, [groupMode, transactions]);

  return (
    <>
      {/* A. Tabela Editorial Desktop */}
      <div className="statement-table overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#f7f4ed] text-[#64756a] text-xs font-bold uppercase tracking-wider border-b border-[#e8e1d5]">
              <th className="p-4">Descrição</th>
              <th className="p-4">Data</th>
              <th className="p-4 text-right">Valor</th>
              <th className="p-4 text-center">Status</th>
              <th className="p-4 text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ede7dc] text-sm">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-12 text-center text-[#64756a] space-y-2">
                  <p className="font-semibold text-base text-[#1b2920]">
                    Nenhuma transação encontrada.
                  </p>
                  <p className="text-xs">
                    Altere os filtros acima ou registre um novo lançamento para este mês.
                  </p>
                </td>
              </tr>
            ) : (
              groupedTransactions.map(([group, groupItems]) => (
                <Fragment key={group}>
                  {groupMode !== "list" && (
                    <tr className="bg-[#f4efe6]/70">
                      <td
                        colSpan={5}
                        className="px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#1b2920]"
                      >
                        <div className="flex items-center gap-2">
                          {groupMode === "card" ? (
                            <CreditCard className="w-3.5 h-3.5 text-[#236344]" />
                          ) : (
                            <Layers className="w-3.5 h-3.5 text-[#236344]" />
                          )}
                          <span>{groupMode === "card" ? group : displayName(group)}</span>
                          <span className="text-[#64756a] normal-case font-medium">
                            ({groupItems.length} {groupItems.length === 1 ? "lançamento" : "lançamentos"})
                          </span>
                        </div>
                      </td>
                    </tr>
                  )}
                  {groupItems.map((t) => {
                    const isIncome = t.type === "income";
                    return (
                      <tr
                        key={t.id}
                        className="hover:bg-[#fbf9f4] transition-colors group"
                      >
                        {/* Descrição + Categoria + Cartão */}
                        <td className="p-4 font-semibold text-[#1b2920]">
                          <div className="flex items-center gap-3">
                          <span className="finance-icon" data-kind={t.type}>
                            {isIncome ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                          </span>
                          <div className="min-w-0 wrap-anywhere">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span>{t.description}</span>
                            {t.card && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold bg-[#f4efe6] text-[#4a554e] border border-[#ded7cb]">
                                <CreditCard className="w-3 h-3 text-[#236344]" />
                                <span>{t.card}</span>
                              </span>
                            )}
                            {Boolean(t.is_fixed) && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#eef7f2] text-[#1b6e44] border border-[#c2ded0]">
                                {isIncome ? "Receita fixa" : "Despesa fixa"}
                              </span>
                            )}
                            {Boolean(!t.is_fixed && t.installments && t.installments > 1) && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#fef7ee] text-[#b86214] border border-[#f5dfc6]">
                                {t.installments}x
                              </span>
                            )}
                          </div>
                          <span className="block text-xs text-[#64756a] capitalize font-normal mt-0.5">
                            {displayName(t.category)} · {t.account_name ?? "Sem conta"}
                          </span>
                          </div>
                          </div>
                        </td>

                        {/* Data */}
                        <td className="p-4 text-xs font-medium text-[#64756a]">
                          {formatDate(t.date)}
                        </td>

                        {/* Valor */}
                        <td
                          className={`p-4 font-bold text-right tabular-nums text-sm ${
                            isIncome ? "text-[#1b6e44]" : "text-[#b33a3a]"
                          }`}
                        >
                          {isIncome ? "+" : "-"} {formatCurrency(t.amount)}
                        </td>

                        {/* Status de Pagamento */}
                        <td className="p-4 text-center">
                          {!isIncome ? (
                            <button
                              type="button"
                              onClick={() => handleTogglePaid(t)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
                                t.is_paid
                                  ? "bg-[#eef7f2] text-[#1b6e44] border border-[#c2ded0] hover:bg-[#e2f1e8]"
                                  : "bg-[#fef7ee] text-[#b86214] border border-[#f5dfc6] hover:bg-[#fbf0e1]"
                              }`}
                              title={t.is_paid ? "Clique para marcar como pendente" : "Clique para marcar como paga"}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  t.is_paid ? "bg-[#1b6e44]" : "bg-[#b86214]"
                                }`}
                              />
                              <span>{t.is_paid ? "Paga" : "Pendente"}</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-[#eef7f2] text-[#1b6e44] border border-[#c2ded0]">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#1b6e44]" />
                              {t.date.slice(0, 10) > today ? "Prevista" : "Recebida"}
                            </span>
                          )}
                        </td>

                        {/* Ações (Editar e Excluir) */}
                        <td className="p-4 text-center space-x-1">
                          <button
                            type="button"
                            onClick={() => openEditTransaction(t)}
                            className="p-1.5 text-[#64756a] hover:text-[#236344] hover:bg-[#eef7f2] rounded-lg transition-colors cursor-pointer"
                            title="Editar transação"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(t)}
                            className="p-1.5 text-[#64756a] hover:text-[#b33a3a] hover:bg-[#fdf4f4] rounded-lg transition-colors cursor-pointer"
                            title="Excluir transação"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* B. Cards Escaneáveis por Toque (Mobile) */}
      <div className="statement-cards divide-y divide-[#ede7dc]">
        {transactions.length === 0 ? (
          <div className="p-8 text-center text-[#64756a] space-y-2">
            <p className="font-semibold text-sm text-[#1b2920]">
              Nenhuma transação encontrada.
            </p>
            <p className="text-xs">
              Toque no botão de filtros ou registre um novo lançamento.
            </p>
          </div>
        ) : (
          groupedTransactions.map(([group, groupItems]) => (
            <Fragment key={group}>
              {groupMode !== "list" && (
                <div className="px-4 py-2.5 bg-[#f4efe6]/70 text-xs font-bold uppercase tracking-wider text-[#1b2920] flex items-center gap-2">
                  {groupMode === "card" ? (
                    <CreditCard className="w-3.5 h-3.5 text-[#236344]" />
                  ) : (
                    <Layers className="w-3.5 h-3.5 text-[#236344]" />
                  )}
                  <span>{groupMode === "card" ? group : displayName(group)}</span>
                  <span className="text-[#64756a] normal-case font-medium">
                    ({groupItems.length} {groupItems.length === 1 ? "lançamento" : "lançamentos"})
                  </span>
                </div>
              )}
              {groupItems.map((t) => {
                const isIncome = t.type === "income";
                return (
                  <div key={t.id} className="p-4 space-y-3 bg-white">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#1b2920] leading-tight">
                      {t.description}
                    </h4>
                    <p className="text-xs text-[#64756a] mt-0.5">
                      {t.is_fixed ? "Recorrente · " : ""}{displayName(t.category)} • {formatDate(t.date)} · {t.account_name ?? "Sem conta"}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-base font-bold tabular-nums block ${
                        isIncome ? "text-[#1b6e44]" : "text-[#b33a3a]"
                      }`}
                    >
                      {isIncome ? "+" : "-"} {formatCurrency(t.amount)}
                    </span>
                  </div>
                </div>

                {/* Badges e Ações na Linha Inferior do Card */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#f4efe6]">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {t.card && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-[#f4efe6] text-[#4a554e] border border-[#ded7cb]">
                        <CreditCard className="w-3 h-3 text-[#236344]" />
                        <span>{t.card}</span>
                      </span>
                    )}

                    {!isIncome ? (
                      <button
                        type="button"
                        onClick={() => handleTogglePaid(t)}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold cursor-pointer ${
                          t.is_paid
                            ? "bg-[#eef7f2] text-[#1b6e44] border border-[#c2ded0]"
                            : "bg-[#fef7ee] text-[#b86214] border border-[#f5dfc6]"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            t.is_paid ? "bg-[#1b6e44]" : "bg-[#b86214]"
                          }`}
                        />
                        <span>{t.is_paid ? "Paga" : "Pendente"}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#eef7f2] text-[#1b6e44] border border-[#c2ded0]">
                        {t.date.slice(0, 10) > today ? "Prevista" : "Recebida"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditTransaction(t)}
                      className="p-1.5 text-[#64756a] hover:text-[#236344] hover:bg-[#eef7f2] rounded-lg cursor-pointer"
                      title="Editar"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(t)}
                      className="p-1.5 text-[#64756a] hover:text-[#b33a3a] hover:bg-[#fdf4f4] rounded-lg cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
                );
              })}
            </Fragment>
          ))
        )}
      </div>
    </>
  );
}
