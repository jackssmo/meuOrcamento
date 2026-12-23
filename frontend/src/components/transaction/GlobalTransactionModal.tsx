import {useAuth} from "../../contexts/AuthContext";
import { sources, useSuggestion } from "../../hooks/useDataTools";
import { useState, type FormEvent, type ChangeEvent } from "react";
import { X, Check, ArrowDownLeft, ArrowUpRight, CreditCard } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { useRecurrences, useAccounts, useCards, useCategoryOptions } from "../../hooks/useFinancialQueries";
import { useSaveResource, useSaveTransaction } from "../../hooks/useFinancialMutations";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { useFinancial } from "../../hooks/useFinancial";
import { formatDate, financeToday, toCents, formatCurrency, formatCurrencyInput, splitAmountInCents } from "../../utils/formatters";
import { frequencies, similarCharge } from "../../utils/recurrences";
import type { Frequency, TransactionType } from "../../types/models";
import { displayName } from "../../utils/transactionDisplay";
import { MONTH_NAMES } from "../../constants/designSystem";
import { billForPurchase, expenseCycleDay, periodForDate, recurringDate } from "../../utils/financialCycle";

function capitalizeWords(value: string): string {
  return value.replace(/(^|\s)(\S)/gu, (_, separator: string, character: string) =>
    `${separator}${character.toLocaleUpperCase("pt-BR")}`
  );
}

export function GlobalTransactionModal() {
  const { isTransactionModalOpen, editingTransaction, defaultTransactionType } = useFinancial();
  if (!isTransactionModalOpen) return null;
  return <TransactionForm key={editingTransaction?.id ?? defaultTransactionType} />;
}

function TransactionForm() {
  const { closeTransactionModal, editingTransaction, defaultTransactionType, defaultRecurring, defaultDate, cycleDay } = useFinancial();
  const [type, setType] = useState<TransactionType>(editingTransaction?.type ?? defaultTransactionType);
  const [description, setDescription] = useState(editingTransaction?.description ?? "");
  const [amount, setAmount] = useState(() => editingTransaction
    ? formatCurrencyInput(String(toCents(editingTransaction.amount))) : "");
  const [date, setDate] = useState(() => editingTransaction?.date.slice(0, 10) ?? defaultDate ?? financeToday().iso);
  const budget = cycleDay !== 1 && date ? periodForDate(date, type === "expense" ? expenseCycleDay(cycleDay) : cycleDay) : null;
  const [manualCategory, setCategory] = useState(editingTransaction?.category ?? "");
  const [card, setCard] = useState(editingTransaction?.card ?? "");
  const suggestion = useSuggestion(description, type, !editingTransaction && !manualCategory, Number(amount.replace(/\D/g,""))/100,card);
  const category = manualCategory || suggestion?.category || "";
  const [isFixed, setIsFixed] = useState(Boolean(editingTransaction?.is_fixed ?? defaultRecurring));
  const [frequency, setFrequency] = useState<Frequency>("monthly");
  const [endDate, setEndDate] = useState("");
  const [subscription, setSubscription] = useState(false);
  const [reminder, setReminder] = useState("3");
  const overview = useRecurrences(isFixed && type === "expense" && !editingTransaction);
  const nextDate = isFixed && !editingTransaction ? recurringDate(date, 1, type === "income", frequency) : "";
  const [installments, setInstallments] = useState(String(editingTransaction?.installments ?? 1));
  const [isPaid, setIsPaid] = useState(Boolean(editingTransaction?.is_paid));
  const [showEditScopeModal, setShowEditScopeModal] = useState(false);
  const accounts = useAccounts();
  const {user}=useAuth();
  const [accountOverride,setAccountId]=useState<string|undefined>(editingTransaction?String(editingTransaction.account_id??""):undefined);
  const preferred=localStorage.getItem("default-account-"+user?.id+"-"+type);
  const accountId=accountOverride??String(accounts.data?.find(a=>String(a.id)===preferred)?.id??"");
  const cards = useCards();
  const categories = useCategoryOptions();
  const createCategory = useSaveResource("categories");
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const cardsList = cards.data ?? [];
  const selectedCard = cardsList.find(item => item.name === card);
  const billingDay = date === editingTransaction?.date.slice(0, 10) ? editingTransaction.billing_day : null;
  const billDue = selectedCard && billForPurchase(selectedCard, date, billingDay);
  const options = (categories.data ?? []).filter(c => c.type === type || c.type === "both");
  async function addCategory() {
    const name = newCategory?.trim();
    if (!name || name.length < 2 || createCategory.isPending) return;
    const key = name.toLowerCase();
    const existing = categories.data?.find(c => c.name.toLowerCase() === key);
    if (existing && !existing.historical) {
      if (existing.type !== type && existing.type !== "both") {
        toast.error("Esse nome já existe para outro tipo. Altere o tipo em Ajustes → Categorias.");
        return;
      }
    } else {
      try {
        await createCategory.mutateAsync({ data: { name, type, color: null } });
        toast.success("Categoria cadastrada.");
      } catch (error) {
        toast.error((isAxiosError(error) && error.response?.data?.error) || "Erro ao cadastrar categoria.");
        return;
      }
    }
    setCategory(key);
    setNewCategory(null);
  }
  const save = useSaveTransaction();
  const isSubmitting = save.isPending || createCategory.isPending;

  const editingRecurring = Boolean(editingTransaction?.is_fixed);
  const editingInstallment = !editingRecurring && editingTransaction?.type === "expense"
    && (editingTransaction.installments ?? 1) > 1;
  const creatingInstallments = !editingTransaction && type === "expense" && !isFixed && Number(installments) > 1;
  const amountCents = Number(amount.replace(/\D/g, ""));

  const similar = overview.data && similarCharge(overview.data.schedules, description, amountCents / 100);

  function handleAmountChange(e: ChangeEvent<HTMLInputElement>) {
    setAmount(formatCurrencyInput(e.target.value));
  }

  async function executeSubmit(isSeries = false) {
    const numericAmount = amountCents / 100;

    if (numericAmount <= 0) {
      toast.error("Informe um valor válido maior que zero.");
      return;
    }

    if (creatingInstallments && amountCents < Number(installments)) {
      toast.error("Cada parcela deve ter pelo menos R$ 0,01.");
      return;
    }

    if (!description.trim()) {
      toast.error("Informe a descrição da transação.");
      return;
    }

    if (!category) {
      toast.error("Selecione uma categoria.");
      return;
    }

    if (isSubmitting) return;
    try {
      await save.mutateAsync({
        id: editingTransaction?.id,
        series: isSeries,
        data: {
          description,
          amount: numericAmount,
          date,
          type,
          category,
          ...(!isSeries || accountId !== String(editingTransaction?.account_id ?? "")
            ? { account_id: accountId ? Number(accountId) : null } : {}),
          card: type === "expense" ? card || null : null,
          is_paid: type === "expense" ? isPaid : true,
          ...(!editingTransaction && {
            is_fixed: isFixed,
            ...(isFixed && {
              frequency, recurrence_end_date: endDate || null,
              subscription: type === "expense" && subscription,
              reminder_days: type === "expense" && reminder !== "" ? Number(reminder) : null,
            }),
            installments: type === "expense" && !isFixed ? Number(installments) || 1 : 1,
          }),
        },
      });
      toast.success(!editingTransaction ? "Transação adicionada com sucesso!"
        : isSeries ? "Série atualizada!" : "Transação atualizada com sucesso!");
      closeTransactionModal();
    } catch (error) {
      if (isAxiosError(error)) {
        toast.error(error.response?.data?.error || error.response?.data?.message || "Erro ao salvar transação.");
      } else {
        toast.error("Erro inesperado ao salvar.");
      }
    } finally {
      setShowEditScopeModal(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (newCategory !== null) {
      void addCategory();
      return;
    }

    if ((editingInstallment || editingRecurring) && editingTransaction?.installment_group_id?.trim()) {
      setShowEditScopeModal(true);
      return;
    }

    void executeSubmit(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#152e22]/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-[#e8e1d5] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Cabeçalho do Modal */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e8e1d5] bg-[#fbf9f4]">
          <div>
            <h2 className="text-lg font-bold text-[#1b2920]">
              {editingTransaction ? "Editar Transação" : "Nova Transação"}
            </h2>
            <p className="text-xs text-[#64756a] mt-0.5">
              {editingTransaction ? "Altere os dados do lançamento." : "Registre uma receita ou despesa."}
            </p>
          </div>
          <button
            type="button"
            disabled={isSubmitting} onClick={closeTransactionModal}
            className="p-1.5 text-[#64756a] hover:text-[#1b2920] hover:bg-[#f4efe6] rounded-lg transition-colors cursor-pointer"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulário com Scroll se necessário */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
          {(cards.isError || categories.isError || accounts.isError) && <FinancialRequestStatus queries={[cards, categories, accounts]} />}
          {/* Seletor Tipo: Receita vs Despesa */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-2">
              Tipo de Lançamento
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={createCategory.isPending || editingInstallment || (editingRecurring && type === "expense")}
                title={editingInstallment ? "Parcelas de despesa não podem ser convertidas em receita." : undefined}
                onClick={() => {
                  if (type === "income") return;
                  setType("income");
                  setCategory("");
                  setNewCategory(null);
                  setCard("");
                  setIsPaid(true);
                }}
                className={`disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all cursor-pointer border ${
                  type === "income"
                    ? "bg-[#eef7f2] text-[#1b6e44] border-[#c2ded0] shadow-xs"
                    : "bg-[#f4efe6] text-[#64756a] border-transparent hover:bg-[#ede5d8]"
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>Receita</span>
              </button>
              <button
                type="button"
                disabled={createCategory.isPending || (editingRecurring && type === "income")}
                onClick={() => {
                  if (type === "expense") return;
                  setType("expense");
                  setCategory("");
                  setNewCategory(null);
                  setIsPaid(false);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold transition-all cursor-pointer border ${
                  type === "expense"
                    ? "bg-[#fdf4f4] text-[#b33a3a] border-[#f5cece] shadow-xs"
                    : "bg-[#f4efe6] text-[#64756a] border-transparent hover:bg-[#ede5d8]"
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Despesa</span>
              </button>
            </div>
          </div>

          {/* Descrição */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
              Descrição
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(capitalizeWords(e.target.value))}
              placeholder="Ex.: Supermercado, Aluguel, Salário..."
              className="bespoke-input text-sm"
              autoFocus={!editingTransaction}
            />
          </div>

          {(editingInstallment || editingRecurring) && !editingTransaction?.installment_group_id?.trim() && (
            <p className="text-xs text-[#b86214]">
              Sem identificador de série, as alterações valem apenas para este lançamento.
            </p>
          )}

          {/* Valor e Data */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                {isFixed ? "Valor por ocorrência (R$)" : creatingInstallments
                  ? "Valor total da compra (R$)"
                  : editingInstallment ? "Valor da parcela (R$)" : "Valor (R$)"}
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#64756a] pointer-events-none select-none">
                  R$
                </span>
                <input
                  type="text"
                  required
                  value={amount}
                  onChange={handleAmountChange}
                  placeholder="0,00"
                  className="bespoke-input pl-11 text-sm font-bold tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                {isFixed && !editingTransaction ? "Data de início" : "Data"}
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bespoke-input text-sm"
              />
              {budget && (
                <p className="mt-1 text-xs text-[#236344]">
                  Orçamento de {MONTH_NAMES[budget.month - 1]} de {budget.year}
                </p>
              )}
            </div>
          </div>

          {/* Categoria */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label htmlFor="transaction-category" className="text-xs font-bold uppercase tracking-wider text-[#64756a]">
                Categoria
              </label>
              <button type="button" className="text-xs font-bold text-[#236344]" disabled={isSubmitting || !categories.data}
                onClick={() => setNewCategory(newCategory === null ? "" : null)}>
                {newCategory === null ? "+ Nova categoria" : "Cancelar"}
              </button>
            </div>
            {newCategory !== null ? (
              <div className="flex gap-2">
                <input id="transaction-category" className="bespoke-input min-w-0 flex-1 text-sm" autoFocus
                  placeholder={type === "expense" ? "Categoria de despesa" : "Categoria de receita"}
                  maxLength={80} minLength={2} required value={newCategory} disabled={isSubmitting}
                  onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void addCategory(); } }}
                  onChange={e => setNewCategory(e.target.value)} />
                <button type="button" className="btn-primary rounded-xl px-3 text-sm disabled:opacity-50"
                  onClick={addCategory} disabled={isSubmitting || newCategory.trim().length < 2}>Cadastrar</button>
              </div>
            ) : (
              <select id="transaction-category" required value={category} onChange={e => setCategory(e.target.value)}
                className="bespoke-input text-sm bg-white">
                <option value="" disabled>{categories.data && !options.length ? "Cadastre uma categoria acima" : "Selecione uma categoria"}</option>
                {category && !options.some(c => c.name.toLowerCase() === category) &&
                  <option value={category}>{displayName(category)}</option>}
                {options.map(c => (
                  <option key={c.name} value={c.name.toLowerCase()}>
                    {c.historical ? displayName(c.name) : c.name}
                  </option>
                ))}
              </select>
            )}
            {newCategory === null && suggestion && <p className="mt-1 text-xs text-[#236344]">Categoria sugerida · {sources[suggestion.source]}. Você pode trocar.</p>}
          </div>

          <div>
            <label htmlFor="transaction-account" className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
              {type === "income" ? "Conta de recebimento" : "Conta de pagamento"}
            </label>
            <select id="transaction-account" value={accountId}
              onChange={event => setAccountId(event.target.value)}
              className="bespoke-input text-sm bg-white" disabled={accounts.isPending}>
              <option value="">Sem conta</option>
              {accounts.data?.map(account => (
                <option key={account.id} value={account.id}>{account.name} · {formatCurrency(account.current_balance)}</option>
              ))}
            </select>
            {type === "expense" && accountId && (
              <p className="mt-1 text-xs text-[#64756a]">O saldo da conta só muda quando a despesa estiver paga e a data do lançamento chegar.</p>
            )}
          </div>

          {/* Cartão de Crédito (Apenas para despesas) */}
          {type === "expense" && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#236344]" />
                <span>Cartão de Crédito (Opcional)</span>
              </label>
              <select
                value={card}
                onChange={(e) => setCard(e.target.value)}
                className="bespoke-input text-sm bg-white"
              >
                <option value="">Nenhum (pago via saldo / conta corrente)</option>
                {cardsList.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              {cards.data && !cardsList.length && (
                <p className="mt-1 text-xs text-[#64756a]">Você pode cadastrar seus cartões em Cartões → Novo Cartão.</p>
              )}
              {billDue && (
                <p className="mt-1 text-xs font-semibold text-[#236344]">
                  {creatingInstallments ? "Primeira parcela" : "Fatura"} com vencimento em {formatDate(billDue)}
                </p>
              )}
            </div>
          )}

          {/* Status de Pagamento (apenas para despesas) */}
          {type === "expense" && (
            <div className="p-3.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4]">
              <label htmlFor="modal-is-paid" className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  id="modal-is-paid"
                  checked={isPaid}
                  onChange={(e) => setIsPaid(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#ded7cb] text-[#236344] focus:ring-[#236344] accent-[#236344] cursor-pointer"
                />
                <div>
                  <span className="block text-xs font-bold text-[#1b2920]">
                    {!editingTransaction && isFixed ? "Primeira cobrança já paga?" : creatingInstallments ? "Primeira parcela já paga?" : "Despesa já quitada?"}
                  </span>
                  <span className="block text-[11px] text-[#64756a] mt-0.5 leading-relaxed">
                    {!editingTransaction && isFixed ? "As próximas cobranças continuarão pendentes." : creatingInstallments ? "As próximas parcelas continuarão pendentes." : "O pagamento libera o limite do cartão. O saldo considera a data do lançamento."}
                  </span>
                </div>
              </label>
            </div>
          )}

          {!editingTransaction && (
            <div className="p-3.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4]">
              <label htmlFor="modal-is-fixed" className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  id="modal-is-fixed"
                  checked={isFixed}
                  onChange={(e) => setIsFixed(e.target.checked)}
                  className="h-4 w-4 rounded border-[#ded7cb] text-[#236344] focus:ring-[#236344] accent-[#236344] cursor-pointer"
                />
                <div>
                  <span className="block text-xs font-bold text-[#1b2920]">
                    Repetir lançamento
                  </span>
                  <span className="block text-[11px] text-[#64756a] mt-0.5">
                    {type === "income" ? "Programe os próximos recebimentos." : "Para aluguel, assinaturas e outras despesas fixas. O valor se repete por inteiro."}
                  </span>
                </div>
              </label>
              {isFixed && (
                <div className="mt-3 space-y-3 border-t border-[#e8e1d5] pt-3 text-xs text-[#1b2920]">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="font-semibold">Frequência
                      <select value={frequency} onChange={event => setFrequency(event.target.value as Frequency)}
                        className="bespoke-input mt-1 text-sm bg-white">
                        {Object.entries(frequencies).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label className="font-semibold">Encerramento (opcional)
                      <input type="date" min={date} value={endDate} onChange={event => setEndDate(event.target.value)}
                        className="bespoke-input mt-1 text-sm bg-white" />
                    </label>
                  </div>
                  <p className="text-[#236344]" aria-live="polite">
                    {nextDate && (!endDate || nextDate <= endDate) ? <>Próximo lançamento em <strong>{formatDate(nextDate)}</strong>.</>
                      : date ? "Somente o lançamento inicial neste período." : "Informe a data de início."}
                    {!endDate && " Sem data final."}
                  </p>
                  {type === "expense" && <>
                    <label className="flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={subscription} onChange={event => setSubscription(event.target.checked)}
                        className="h-4 w-4 accent-[#236344]" />
                      É uma assinatura
                    </label>
                    <label className="block font-semibold">Lembrete de vencimento no painel
                      <select className="bespoke-input mt-1 text-sm bg-white" value={reminder}
                        onChange={event => setReminder(event.target.value)}>
                        <option value="">Sem lembrete</option>
                        <option value="0">No dia</option>
                        <option value="1">1 dia antes</option>
                        <option value="3">3 dias antes</option>
                        <option value="7">7 dias antes</option>
                      </select>
                    </label>
                    {similar && <p role="alert" className="font-semibold text-[#965011]">Possível duplicidade. Já existe uma recorrência de {formatCurrency(similar.amount)} com esse nome.</p>}
                  </>}
                  {card && type === "expense" && <p className="text-xs text-[#64756a]">Cada cobrança utiliza o limite do cartão a partir da data prevista.</p>}
                </div>
              )}
            </div>
          )}

          {/* Parcelamento de Despesa */}
          {!editingTransaction && !isFixed && type === "expense" && (() => {
            const numericAmount = amountCents / 100;
            const parsedInstallments = Math.min(60, Math.max(1, Math.floor(Number(installments) || 1)));
            const isInstallment = parsedInstallments > 1;
            const tooSmall = amountCents > 0 && amountCents < parsedInstallments;
            const installmentCents = isInstallment && amountCents > 0 && !tooSmall
              ? splitAmountInCents(numericAmount, parsedInstallments)
              : [];
            const firstCents = installmentCents[0] ?? 0;
            const lastCents = installmentCents[installmentCents.length - 1] ?? 0;
            const hasRemainder = firstCents !== lastCents;
            const higherCount = installmentCents.filter((c) => c === firstCents).length;
            const lowerCount = parsedInstallments - higherCount;

            return (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#64756a] mb-1.5">
                    Número de Parcelas
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min="1"
                      max="60"
                      value={installments}
                      onChange={(e) => setInstallments(e.target.value)}
                      className="bespoke-input w-28 text-sm tabular-nums"
                    />
                    <span className="text-xs text-[#64756a]">
                      {!isInstallment
                        ? "Lançamento à vista em parcela única."
                        : tooSmall
                          ? "Cada parcela deve ter pelo menos R$ 0,01."
                          : !amountCents
                            ? "Informe o valor total da compra para ver a prévia das parcelas."
                            : hasRemainder
                              ? `${higherCount}x de ${formatCurrency(firstCents / 100)} + ${lowerCount}x de ${formatCurrency(lastCents / 100)}`
                              : `${parsedInstallments}x mensais de ${formatCurrency(firstCents / 100)}`}
                    </span>
                  </div>
                </div>

                {installmentCents.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-[#1b2920]">
                        Prévia das parcelas ({parsedInstallments}x)
                      </span>
                      <span className="font-semibold text-[#64756a] tabular-nums">
                        Total: {formatCurrency(numericAmount)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-1">
                      {installmentCents.map((cents, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white border border-[#e8e1d5] text-xs tabular-nums"
                        >
                          <span className="font-semibold text-[#64756a]">
                            {index + 1}/{parsedInstallments}
                          </span>
                          <span className="font-bold text-[#1b2920]">
                            {formatCurrency(cents / 100)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Ações do Rodapé */}
          <div className="pt-3 border-t border-[#ede7dc] flex items-center gap-3">
            <button
              type="button"
              disabled={isSubmitting} onClick={closeTransactionModal}
              className="px-4 py-2.5 text-xs font-semibold text-[#64756a] hover:text-[#1b2920] hover:bg-[#f4efe6] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || newCategory !== null}
              className="btn-primary flex-1 sm:flex-none px-5 py-2.5 text-xs sm:text-sm font-semibold rounded-xl shadow-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  <span>Salvando...</span>
                </span>
              ) : (
                <span className="flex items-center justify-center gap-1.5">
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{editingTransaction ? "Salvar Alterações" : "Confirmar Lançamento"}</span>
                </span>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Escopo da edição em série */}
      {showEditScopeModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 animate-in fade-in duration-100">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-[#e8e1d5] space-y-4">
            <h3 className="text-base font-bold text-[#1b2920]">
              {editingRecurring ? "Atualizar recorrência" : "Atualizar Despesa Parcelada"}
            </h3>
            <p className="text-xs text-[#64756a] leading-relaxed">
              {editingRecurring
                ? type === "expense"
                  ? "A edição em série inclui esta ocorrência e as próximas cobranças pendentes. As próximas já pagas serão preservadas."
                  : "A edição em série inclui esta ocorrência e os próximos recebimentos."
                : Number(editingTransaction?.amount) === amountCents / 100
                ? "Cada parcela manterá seu valor atual."
                : "Se atualizar a série, esta e cada uma das próximas parcelas passarão a valer " + formatCurrency(amountCents / 100) + "."}
            </p>
            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void executeSubmit(false)}
                className="w-full py-2.5 px-4 text-xs font-semibold text-[#1b2920] bg-[#f4efe6] hover:bg-[#ede5d8] border border-[#ded7cb] rounded-xl transition-colors cursor-pointer text-left"
              >
                {editingRecurring ? "Atualizar apenas esta ocorrência" : "Atualizar apenas esta parcela"}
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void executeSubmit(true)}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#236344] hover:bg-[#1a4e35] rounded-xl transition-colors cursor-pointer text-left shadow-xs"
              >
                {editingRecurring ? "Atualizar esta e as próximas ocorrências" : "Atualizar esta e as próximas parcelas"}
              </button>
              <button
                type="button"
                onClick={() => setShowEditScopeModal(false)}
                className="w-full py-2 text-xs font-semibold text-[#64756a] hover:text-[#1b2920] cursor-pointer text-center"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
