import { useState, type FormEvent } from "react";
import { Landmark, Plus, Pencil, Trash2, Check, X, PiggyBank, Wallet, CreditCard, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { toCents, formatCurrency, formatCurrencyInput } from "../../utils/formatters";
import type { Account, AccountType } from "../../types/models";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { Link } from "react-router-dom";
import { Transfers } from "./Transfers";
import { useAccounts } from "../../hooks/useFinancialQueries";
import { useSaveResource } from "../../hooks/useFinancialMutations";

const ACCOUNT_TYPE_LABELS: Record<AccountType, { label: string; icon: typeof Landmark; desc: string }> = {
  checking: {
    label: "Conta Corrente",
    icon: Landmark,
    desc: "Movimentação diária e transferências",
  },
  savings: {
    label: "Poupança / Investimento",
    icon: PiggyBank,
    desc: "Reservas de emergência e aplicações",
  },
  cash: {
    label: "Dinheiro / Carteira",
    icon: Wallet,
    desc: "Dinheiro físico e pequenos gastos",
  },
  credit_card: {
    label: "Cartão de Crédito",
    icon: CreditCard,
    desc: "Saldo e dados de referência do cartão",
  },
};

export function AccountsTab({ onDelete }: { onDelete: (id: number, name: string) => void }) {
  const query = useAccounts();
  const save = useSaveResource("accounts");
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState<AccountType>("checking");
  const [accInitialBalanceInput, setAccInitialBalanceInput] = useState("");
  const [negative, setNegative] = useState(false);
  const [accCreditLimitInput, setAccCreditLimitInput] = useState("");
  const [accClosingDay, setAccClosingDay] = useState<number | "">("");
  const [accDueDay, setAccDueDay] = useState<number | "">("");

  const openCreateAccount = () => {
    setEditingAccount(null);
    setAccName("");
    setAccType("checking");
    setAccInitialBalanceInput("");
    setNegative(false);
    setAccCreditLimitInput("");
    setAccClosingDay("");
    setAccDueDay("");
    setIsAccountModalOpen(true);
  };

  const openEditAccount = (acc: Account) => {
    setEditingAccount(acc);
    setAccName(acc.name);
    setAccType(acc.type);
    setNegative(Number(acc.initial_balance) < 0);
    setAccInitialBalanceInput(
      acc.initial_balance ? String(Math.abs(toCents(acc.initial_balance))) : ""
    );
    setAccCreditLimitInput(
      acc.credit_limit ? String(toCents(acc.credit_limit)) : ""
    );
    setAccClosingDay(acc.closing_day ?? "");
    setAccDueDay(acc.due_day ?? "");
    setIsAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = accName.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      toast.error("O nome da conta deve ter entre 2 e 80 caracteres.");
      return;
    }

    const rawBal = accInitialBalanceInput.replace(/\D/g, "");
    const initial_balance = rawBal ? Number(rawBal) * (negative ? -1 : 1) / 100 : 0;

    let credit_limit: number | null = null;
    let closing_day: number | null = null;
    let due_day: number | null = null;

    if (accType === "credit_card") {
      const rawLimit = accCreditLimitInput.replace(/\D/g, "");
      credit_limit = rawLimit ? Number(rawLimit) / 100 : 0;
      closing_day = accClosingDay !== "" ? Number(accClosingDay) : null;
      due_day = accDueDay !== "" ? Number(accDueDay) : null;

      if (closing_day !== null && (closing_day < 1 || closing_day > 31)) {
        toast.error("O dia de fechamento deve ser entre 1 e 31.");
        return;
      }
      if (due_day !== null && (due_day < 1 || due_day > 31)) {
        toast.error("O dia de vencimento deve ser entre 1 e 31.");
        return;
      }
    }

    try {
      await save.mutateAsync({
        id: editingAccount?.id,
        data: { name: cleanName, type: accType, initial_balance, credit_limit, closing_day, due_day },
      });
      toast.success(editingAccount ? "Conta atualizada com sucesso!" : "Conta cadastrada com sucesso!");
      setIsAccountModalOpen(false);
    } catch (error) {
      const msg = isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(msg || "Erro ao salvar conta bancária.");
    }
  };

  if (!query.data || query.isError) return <FinancialRequestStatus queries={[query]} />;
  const accounts = query.data;
  const total = accounts.reduce((sum, account) => sum + toCents(account.current_balance), 0) / 100;

  return (
    <>
      <div className="space-y-6">
        <Card padding="md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-[#1b2920]">
                Instituições e Contas Bancárias
              </h3>
              <p className="text-xs text-[#64756a] mt-0.5">
                Cadastre suas contas correntes, carteiras de dinheiro, poupanças e cartões.
              </p>
            </div>

            {accounts.length > 0 && (
              <Button size="sm" leftIcon={<Plus size={16} />} onClick={openCreateAccount}>Nova conta</Button>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ede7dc] mt-4 pt-4 text-xs text-[#64756a]">
            {accounts.length > 0 && (
              <dl>
                <dt>Saldo das contas</dt>
                <dd className={`mt-1 font-bold text-xl tabular-nums ${total < 0 ? "text-[#b33a3a]" : "text-[#236344]"}`}>
                  {formatCurrency(total)}
                </dd>
                <dd>Soma dos saldos das contas cadastradas até hoje.</dd>
              </dl>
            )}
            <Link to="/transactions?account_id=none" className="font-semibold text-[#236344] hover:underline">
              Ver lançamentos sem conta
            </Link>
          </div>
        </Card>

        {accounts.length === 0 ? (
          <Card padding="lg" className="text-center py-12">
            <div className="w-12 h-12 rounded-2xl bg-[#eef7f2] text-[#236344] flex items-center justify-center mx-auto mb-3 border border-[#c2ded0]">
              <Landmark className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold text-[#1b2920]">
              Nenhuma conta financeira cadastrada
            </h4>
            <p className="text-xs text-[#64756a] max-w-sm mx-auto mt-1 mb-4">
              Cadastre uma conta para acompanhar o saldo dela. Os lançamentos sem conta continuam no saldo do mês.
            </p>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={openCreateAccount}
            >
              Cadastrar Conta
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {accounts.map((acc) => {
              const config = ACCOUNT_TYPE_LABELS[acc.type] || ACCOUNT_TYPE_LABELS.checking;
              const IconComponent = config.icon;

              return (
                <Card
                  key={acc.id}
                  padding="md"
                  className="space-y-3 hover:border-[#236344]/40 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-xl bg-[#eef7f2] text-[#236344] border border-[#c2ded0]">
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-[#1b2920] tracking-tight">
                          {acc.name}
                        </h4>
                        <span className="text-[11px] text-[#64756a]">
                          {config.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditAccount(acc)}
                        className="p-1.5 rounded-lg text-[#64756a] hover:text-[#236344] hover:bg-[#eef7f2] transition-colors"
                        title="Editar Conta"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onDelete(acc.id, acc.name)
                        }
                        className="p-1.5 rounded-lg text-[#64756a] hover:text-[#b33a3a] hover:bg-[#fdf4f4] transition-colors"
                        title="Excluir Conta"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5 border-t border-[#ede7dc] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64756a]">Saldo atual</span>
                      <strong className={acc.current_balance < 0 ? "text-base text-[#b33a3a]" : "text-base text-[#236344]"}>
                        {formatCurrency(acc.current_balance)}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#64756a]">Saldo inicial</span>
                      <span className="font-bold text-[#1b2920] tabular-nums">
                        {formatCurrency(Number(acc.initial_balance) || 0)}
                      </span>
                    </div>

                    {acc.type === "credit_card" && (
                      <>
                        {acc.credit_limit !== null && acc.credit_limit !== undefined && (
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#64756a]">Limite:</span>
                            <span className="font-semibold text-[#4a5850] tabular-nums">
                              {formatCurrency(Number(acc.credit_limit))}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-[#8a9990] pt-1">
                          <span>
                            Fechamento: Dia {acc.closing_day || "-"}
                          </span>
                          <span>
                            Vencimento: Dia {acc.due_day || "-"}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                  <Link className="block text-xs font-bold text-[#236344] hover:underline" to={"/transactions?account_id=" + acc.id}>
                    Ver lançamentos do mês
                  </Link>
                </Card>
              );
            })}
          </div>
        )}
        {accounts.length > 0 && <Transfers accounts={accounts} />}
      </div>
      {isAccountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-[#ffffff] rounded-2xl border border-[#ded7cb] shadow-xl w-full max-w-lg p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#ede7dc] pb-3">
              <div className="flex items-center gap-2">
                <Landmark className="w-5 h-5 text-[#236344]" />
                <h3 className="text-base font-bold text-[#1b2920]">
                  {editingAccount ? "Editar Conta" : "Nova Conta Financeira"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="text-[#8a9990] hover:text-[#1b2920] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAccount} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Nome da Conta / Instituição
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Ex: Nubank, Itaú Corrente, Carteira Física..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Tipo de Conta
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["checking", "savings", "cash", "credit_card"] as AccountType[]).map((type) => {
                    const info = ACCOUNT_TYPE_LABELS[type];
                    const IconComp = info.icon;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setAccType(type)}
                        className={`p-3 rounded-xl text-left border transition-all flex items-start gap-2.5 ${
                          accType === type
                            ? "bg-[#152e22] text-[#fbf9f4] border-[#152e22]"
                            : "bg-[#fbf9f4] text-[#64756a] border-[#ded7cb] hover:bg-[#f4efe6]"
                        }`}
                      >
                        <IconComp className={`w-4 h-4 mt-0.5 ${accType === type ? "text-[#5bc48a]" : "text-[#236344]"}`} />
                        <div>
                          <p className="text-xs font-bold leading-tight">{info.label}</p>
                          <p className={`text-[10px] mt-0.5 ${accType === type ? "text-[#c2ded0]" : "text-[#8a9990]"}`}>
                            {info.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Saldo Inicial
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8a9990]">
                    R$
                  </span>
                  <input
                    type="text"
                    value={formatCurrencyInput(accInitialBalanceInput)}
                    onChange={(e) => setAccInitialBalanceInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm font-semibold text-[#1b2920] tabular-nums focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344]"
                  />
                </div>
                <label className="flex items-center gap-2 mt-2 text-xs text-[#4a5850]">
                  <input type="checkbox" checked={negative} onChange={event => setNegative(event.target.checked)} />
                  Saldo inicial negativo
                </label>
                <p className="mt-2 text-xs text-[#64756a]">Informe o saldo anterior ao primeiro lançamento que você registrou para evitar contar o mesmo valor duas vezes.</p>
              </div>

              {/* Campos Condicionais para Cartão de Crédito */}
              {accType === "credit_card" && (
                <div className="p-4 rounded-xl bg-[#f4efe6]/70 border border-[#ded7cb] space-y-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1b2920]">
                    <Sparkles className="w-3.5 h-3.5 text-[#236344]" />
                    <span>Detalhes do Cartão de Crédito</span>
                  </div>
                  <p className="text-xs text-[#64756a]">Estes dados valem apenas para a conta. Configure as faturas das compras em Planejamento → Cartões.</p>

                  <div>
                    <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                      Limite de Crédito
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8a9990]">
                        R$
                      </span>
                      <input
                        type="text"
                        value={formatCurrencyInput(accCreditLimitInput)}
                        onChange={(e) => setAccCreditLimitInput(e.target.value)}
                        placeholder="0,00"
                        className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-[#ded7cb] bg-white text-sm font-semibold text-[#1b2920] tabular-nums focus:outline-none focus:border-[#236344]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                        Dia de Fechamento
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={accClosingDay}
                        onChange={(e) =>
                          setAccClosingDay(e.target.value === "" ? "" : Number(e.target.value))
                        }
                        placeholder="Ex: 10"
                        className="w-full px-3 py-2 rounded-xl border border-[#ded7cb] bg-white text-sm text-[#1b2920] tabular-nums focus:outline-none focus:border-[#236344]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                        Dia de Vencimento
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={31}
                        value={accDueDay}
                        onChange={(e) =>
                          setAccDueDay(e.target.value === "" ? "" : Number(e.target.value))
                        }
                        placeholder="Ex: 17"
                        className="w-full px-3 py-2 rounded-xl border border-[#ded7cb] bg-white text-sm text-[#1b2920] tabular-nums focus:outline-none focus:border-[#236344]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#ede7dc]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAccountModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  isLoading={save.isPending}
                  variant="primary"
                  leftIcon={<Check className="w-4 h-4" />}
                >
                  {editingAccount ? "Atualizar Conta" : "Salvar Conta"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
