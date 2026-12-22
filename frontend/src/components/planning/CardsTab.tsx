import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { BillSummary } from "./BillSummary";
import { cardLimits, cardReport } from "../../utils/cardReport";
import { useState } from "react";
import { CreditCard, Plus, Pencil, Trash2, CheckCircle2, AlertCircle, X } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { useCards, useMonthlyReport } from "../../hooks/useFinancialQueries";
import { BillPaymentDialog, type Bill } from "./BillPaymentDialog";
import { useSaveResource } from "../../hooks/useFinancialMutations";
import { useFinancial } from "../../hooks/useFinancial";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { toCents, formatCurrency, formatCurrencyInput } from "../../utils/formatters";
import { MONTH_NAMES } from "../../constants/designSystem";
import type { CardItem } from "../../types/models";

export function CardsTab({ onDelete }: { onDelete: (id: number, name: string) => void }) {
  const { selectedMonth, selectedYear } = useFinancial();
  const cardsQuery = useCards();
  const report = useMonthlyReport(selectedMonth, selectedYear);
  const saveCard = useSaveResource("cards");
  const isSubmitting = saveCard.isPending;
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CardItem | null>(null);
  const [cardName, setCardName] = useState("");
  const [cardLimitInput, setCardLimitInput] = useState("");
  const [closingDay, setClosingDay] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [cardToPay, setCardToPay] = useState<Bill | null>(null);

  function openCreateCard() {
    setEditingCard(null);
    setClosingDay("");
    setDueDay("");
    setCardName("");
    setCardLimitInput("");
    setIsCardModalOpen(true);
  }

  function openEditCard(card: CardItem) {
    setEditingCard(card);
    setClosingDay(String(card.closing_day ?? ""));
    setDueDay(String(card.due_day ?? ""));
    setCardName(card.name);
    setCardLimitInput(card.credit_limit ? String(toCents(card.credit_limit)) : "");
    setIsCardModalOpen(true);
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    const rawLimit = cardLimitInput.replace(/\D/g, "");
    const numericLimit = rawLimit ? Number(rawLimit) / 100 : 0;

    try {
      await saveCard.mutateAsync({
        id: editingCard?.id,
        data: {
          name: cardName.trim(), credit_limit: numericLimit,
          closing_day: closingDay ? Number(closingDay) : null,
          due_day: dueDay ? Number(dueDay) : null,
        },
      });
      toast.success(editingCard ? "Cartão atualizado com sucesso!" : "Cartão cadastrado com sucesso!");
      setIsCardModalOpen(false);
    } catch (err) {
      if (isAxiosError(err)) {
        toast.error(err.response?.data?.error || "Erro ao salvar cartão.");
      } else {
        toast.error("Erro inesperado ao salvar cartão.");
      }
    }
  }

  if (!cardsQuery.data || !report.data || cardsQuery.isError || report.isError) {
    return <FinancialRequestStatus queries={[cardsQuery, report]} />;
  }
  const cards = cardsQuery.data;
  const { total: byCardExpenses, pending: cardUnpaidExpenses } = cardReport(report.data.byCard);

  return (
    <>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#1b2920]">Cartões de Crédito</h3>
            <p className="text-xs text-[#64756a]">Selecione o mês de vencimento para consultar a fatura.</p>
          </div>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={openCreateCard}
          >
            Novo Cartão
          </Button>
        </div>

        {cards.length === 0 ? (
          <Card padding="lg" className="text-center py-12 space-y-3">
            <CreditCard className="w-10 h-10 text-[#64756a] mx-auto opacity-70" />
            <p className="text-sm font-semibold text-[#1b2920]">Nenhum cartão cadastrado.</p>
            <p className="text-xs text-[#64756a] max-w-sm mx-auto">
              Cadastre seus cartões de crédito para acompanhar faturas e limites em tempo real.
            </p>
            <div className="pt-2">
              <Button variant="secondary" size="sm" onClick={openCreateCard}>
                Cadastrar Primeiro Cartão
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {cards.map((c) => {
              const { limit, used, available, usagePercentage, isOverLimit } = cardLimits(c);

              const monthSpent = byCardExpenses[c.name] || 0;
              const monthUnpaid = cardUnpaidExpenses[c.name] || 0;
              const isBillPaid = monthSpent > 0 && monthUnpaid === 0;

              return (
                <Card key={c.id} padding="md" className="space-y-4">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#f4efe6] border border-[#ded7cb] text-[#236344]">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-base font-bold text-[#1b2920]">{c.name}</h4>
                        <span className="text-xs text-[#64756a] tabular-nums font-medium">
                          Fatura de {MONTH_NAMES[selectedMonth - 1]}: {formatCurrency(monthSpent)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditCard(c)}
                        className="p-1.5 text-[#64756a] hover:text-[#236344] hover:bg-[#eef7f2] rounded-lg cursor-pointer"
                        title="Editar cartão"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(c.id, c.name)}
                        className="p-1.5 text-[#64756a] hover:text-[#b33a3a] hover:bg-[#fdf4f4] rounded-lg cursor-pointer"
                        title="Excluir cartão"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <BillSummary card={c} month={selectedMonth} year={selectedYear} total={monthSpent} pending={monthUnpaid} />

                  {/* Métricas de Limite */}
                  {limit > 0 ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#fbf9f4] border border-[#ded7cb] text-center text-xs tabular-nums">
                        <div>
                          <span className="block text-[#64756a] font-medium text-[11px]">Limite Total</span>
                          <strong className="text-[#1b2920] font-bold text-sm">{formatCurrency(limit)}</strong>
                        </div>
                        <div>
                          <span className="block text-[#64756a] font-medium text-[11px]">Usado</span>
                          <strong className={`font-bold text-sm ${isOverLimit ? "text-[#b33a3a]" : "text-[#b86214]"}`}>
                            {formatCurrency(used)}
                          </strong>
                        </div>
                        <div>
                          <span className="block text-[#64756a] font-medium text-[11px]">Disponível</span>
                          <strong className={`font-bold text-sm ${available < 0 ? "text-[#b33a3a]" : "text-[#1b6e44]"}`}>
                            {formatCurrency(available)}
                          </strong>
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs text-[#64756a] mb-1 font-medium">
                          <span>{usagePercentage}% utilizado</span>
                          {isOverLimit && (
                            <span className="inline-flex items-center gap-1 font-bold text-[#b33a3a]">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Limite estourado!
                            </span>
                          )}
                        </div>
                        <div className="h-2 w-full bg-[#ede7dc] rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOverLimit ? "bg-[#b33a3a]" : usagePercentage >= 80 ? "bg-[#b86214]" : "bg-[#236344]"
                            }`}
                            style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-[#fbf9f4] border border-[#ded7cb] text-xs text-[#64756a] flex justify-between items-center">
                      <span>Limite de crédito não configurado</span>
                      <button
                        type="button"
                        onClick={() => openEditCard(c)}
                        className="text-[#236344] font-bold hover:underline cursor-pointer"
                      >
                        Definir Limite
                      </button>
                    </div>
                  )}

                  {/* Ação de Quitação de Fatura com Confirmação Bespoke */}
                  {monthSpent > 0 && (
                    <div className="pt-2 border-t border-[#ede7dc]">
                      {isBillPaid ? (
                        <div className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#eef7f2] border border-[#c2ded0] text-xs font-bold text-[#1b6e44]">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Fatura de {MONTH_NAMES[selectedMonth - 1]} quitada!</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCardToPay({ id: c.id, name: c.name, amount: monthUnpaid, month: selectedMonth, year: selectedYear })}
                          className="btn-primary w-full py-2.5 px-4 text-xs font-bold rounded-xl shadow-xs"
                        >
                          Pagar fatura de {MONTH_NAMES[selectedMonth - 1]} ({formatCurrency(monthUnpaid)})
                        </button>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>
      {/* Modal de Cartão */}
      {isCardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#152e22]/50 backdrop-blur-xs animate-in fade-in select-none">
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto bg-white rounded-2xl p-6 shadow-2xl border border-[#e8e1d5] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#1b2920]">
                {editingCard ? "Editar Cartão de Crédito" : "Novo Cartão de Crédito"}
              </h3>
              <button
                type="button"
                onClick={() => setIsCardModalOpen(false)}
                className="p-1.5 text-[#64756a] hover:text-[#1b2920] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCard} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Nome do Cartão
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  placeholder="Ex.: Nubank Ultravioleta, Itaú Black"
                  className="bespoke-input text-sm"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                  Limite Total de Crédito (R$)
                </label>
                <input
                  type="text"
                  value={cardLimitInput ? formatCurrencyInput(cardLimitInput) : ""}
                  onChange={(e) => setCardLimitInput(e.target.value)}
                  placeholder="0,00"
                  className="bespoke-input text-sm font-bold tabular-nums"
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-bold text-[#1b2920]">Ciclo da fatura</legend>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-[#64756a]">Dia de fechamento
                    <input type="number" inputMode="numeric" min={1} max={31} placeholder="1 a 31"
                      value={closingDay} onChange={event => setClosingDay(event.target.value)}
                      required={Boolean(dueDay)} className="bespoke-input mt-1 text-sm" />
                  </label>
                  <label className="text-xs font-semibold text-[#64756a]">Dia de vencimento
                    <input type="number" inputMode="numeric" min={1} max={31} placeholder="1 a 31"
                      value={dueDay} onChange={event => setDueDay(event.target.value)}
                      required={Boolean(closingDay)} className="bespoke-input mt-1 text-sm" />
                  </label>
                </div>
                <p className="text-xs text-[#64756a]">
                  {closingDay && dueDay
                    ? `Compras até o dia ${closingDay} vencem no dia ${dueDay} ${Number(closingDay) >= Number(dueDay) ? "do mês seguinte" : "do mesmo mês"}. Em meses curtos, vale o último dia disponível.`
                    : "Preencha os dois dias ou deixe ambos em branco para usar o mês do calendário."}
                </p>
                {editingCard && (Number(closingDay) !== (editingCard.closing_day ?? 0) || Number(dueDay) !== (editingCard.due_day ?? 0)) && (
                  <p className="text-xs text-[#965011]">A mudança também reagrupa as compras anteriores. Datas e pagamentos serão preservados.</p>
                )}
              </fieldset>

              <div className="pt-2 flex justify-end gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsCardModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isSubmitting}>
                  Salvar Cartão
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cardToPay && cardToPay.month === selectedMonth && cardToPay.year === selectedYear && (
        <BillPaymentDialog bill={cardToPay} close={() => setCardToPay(null)} />
      )}
    </>
  );
}
