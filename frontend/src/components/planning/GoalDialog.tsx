import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { Check, X } from "lucide-react";
import toast from "react-hot-toast";
import { useGoalHistory } from "../../hooks/useFinancialQueries";
import { useGoalMovement, useSaveResource } from "../../hooks/useFinancialMutations";
import type { Account, Goal } from "../../types/models";
import { formatCurrency, formatCurrencyInput, goalPlan, toCents } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { goalColors, goalIcons } from "./goalOptions";

export type GoalAction = { mode: "create" } | { mode: "edit" | "contribution" | "withdrawal" | "history"; goal: Goal };

const titles = { create: "Nova meta", edit: "Editar meta", contribution: "Registrar aporte", withdrawal: "Registrar retirada", history: "Histórico" };
const kinds = { opening: "Saldo inicial", contribution: "Aporte", withdrawal: "Retirada" };
const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function History({ id }: { id: number }) {
  const query = useGoalHistory(id);
  if (!query.data || query.isError) return <FinancialRequestStatus queries={[query]} />;
  if (!query.data.length) return <p className="py-6 text-center text-sm text-[#64756a]">Nenhuma movimentação registrada.</p>;
  return (
    <ol className="divide-y divide-[#ede7dc] text-sm tabular-nums">
      {query.data.map(entry => {
        const withdrawal = entry.kind === "withdrawal";
        return (
          <li key={entry.id} className="py-3">
            <div className="flex flex-wrap justify-between gap-x-2 font-semibold">
              <span>{kinds[entry.kind]}</span>
              <span className={withdrawal ? "text-[#b33a3a]" : "text-[#236344]"}>
                {withdrawal ? "−" : "+"}{formatCurrency(entry.amount)}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap justify-between gap-x-2 text-xs text-[#64756a]">
              <span>{entry.created_at ? timestamp.format(new Date(entry.created_at)) : "Anterior ao histórico"}</span>
              <span>Saldo de {formatCurrency(entry.balance_after)}</span>
            </div>
            {entry.note && <p className="mt-1 wrap-anywhere text-xs">{entry.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

function MoneyInput({ label, digits, change, optional }: {
  label: string; digits: string; change: (digits: string) => void; optional?: boolean;
}) {
  return (
    <label className="block min-w-0 font-semibold">{label}
      <input className="bespoke-input mt-1.5 tabular-nums" required={!optional} inputMode="numeric" placeholder="0,00"
        value={formatCurrencyInput(digits)} onChange={e => change(e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))} />
    </label>
  );
}

export function GoalDialog({ action, accounts, close }: { action: GoalAction; accounts: Account[]; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { mode } = action;
  const goal = "goal" in action ? action.goal : undefined;
  const editing = mode === "create" || mode === "edit";
  const [digits, setDigits] = useState(mode === "edit" ? String(toCents(action.goal.target_amount)) : "");
  const [initial, setInitial] = useState("");
  const [deadline, setDeadline] = useState(goal?.deadline?.slice(0, 10) ?? "");
  const [color, setColor] = useState(goal?.color ?? "#236344");
  const [icon, setIcon] = useState<Goal["icon"]>(goal?.icon ?? "piggy");
  const [error, setError] = useState("");
  const save = useSaveResource("goals");
  const movement = useGoalMovement();
  const busy = save.isPending || movement.isPending;
  const amount = Number(digits) / 100;
  const current = goal ? Number(goal.current_amount) : Number(initial) / 100;
  const { monthly, months } = goalPlan(current, editing ? amount : Number(goal?.target_amount), deadline);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || mode === "history") return;
    if (!amount || amount > 9999999999.99 || current > 9999999999.99) {
      return setError("Informe um valor positivo e respeite o limite de R$ 9.999.999.999,99 por campo.");
    }
    if (mode === "withdrawal" && amount > current) return setError("Saldo insuficiente na meta.");
    const fields = new FormData(event.currentTarget);
    setError("");
    try {
      if (mode === "create" || mode === "edit") {
        const name = String(fields.get("name")).trim();
        if (name.length < 2) return setError("Use pelo menos dois caracteres no nome.");
        await save.mutateAsync({ id: goal?.id, data: {
          name, target_amount: amount, deadline: deadline || null, color, icon,
          account_id: Number(fields.get("account")) || null, ...(!goal && { current_amount: current }),
        } });
        toast.success(goal ? "Meta atualizada." : "Meta criada.");
      } else {
        await movement.mutateAsync({ id: action.goal.id, kind: mode, amount, note: String(fields.get("note") ?? "") });
        toast.success(mode === "withdrawal" ? "Retirada registrada." : "Aporte registrado.");
      }
      close();
    } catch (err) {
      setError((isAxiosError(err) && err.response?.data?.error) || "Não foi possível salvar. Tente novamente.");
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="goal-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-[#1b2920] shadow-xl backdrop:bg-[#152e22]/50">
      <header className="mb-4 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="goal-title" className="text-lg font-bold">{titles[mode]}</h2>
          {goal && <p className="wrap-anywhere text-sm text-[#64756a]">{goal.name} · {formatCurrency(current)} guardados</p>}
        </div>
        <button aria-label="Fechar" disabled={busy} onClick={close} className="cursor-pointer rounded-lg p-2 hover:bg-[#f4efe6]"><X size={18} /></button>
      </header>
      {mode === "history" ? <History id={action.goal.id} /> : (
        <form onSubmit={submit} className="space-y-4 text-sm">
          {editing ? (
            <>
              <label className="block font-semibold">Nome da meta
                <input name="name" required minLength={2} maxLength={120} defaultValue={goal?.name}
                  placeholder="Reserva de emergência" className="bespoke-input mt-1.5" />
              </label>
              <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
                <MoneyInput label="Valor alvo (R$)" digits={digits} change={setDigits} />
                {!goal && <MoneyInput label="Saldo inicial (R$)" digits={initial} change={setInitial} optional />}
                <label className="block min-w-0 font-semibold">Prazo opcional
                  <input type="date" className="bespoke-input mt-1.5 min-w-0" max="9999-12-31" value={deadline}
                    onChange={e => setDeadline(e.target.value)} />
                </label>
                <label className="block min-w-0 font-semibold">Conta vinculada
                  <select name="account" className="bespoke-input mt-1.5" defaultValue={goal?.account_id ?? ""}>
                    <option value="">Sem vínculo</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </label>
              </div>
              <p className="text-xs text-[#64756a]">A conta indica onde você guarda o dinheiro. Aportes e retiradas alteram apenas a meta.</p>
              {monthly !== null && <p className="rounded-xl bg-[#eef7f2] p-3 text-sm text-[#236344]">
                Guarde <strong>{formatCurrency(monthly)}/mês</strong> {months === 1 ? "até o prazo." : "a partir deste mês."}
              </p>}
              <fieldset>
                <legend className="mb-2 font-semibold">Ícone</legend>
                <div className="grid grid-cols-6 gap-1.5">
                  {Object.entries(goalIcons).map(([value, { Icon, label }]) => (
                    <button key={value} type="button" aria-label={label} title={label} aria-pressed={icon === value}
                      onClick={() => setIcon(value as Goal["icon"])} style={{ color, borderColor: icon === value ? color : "#e8e1d5", backgroundColor: icon === value ? color + "16" : undefined }}
                      className="grid h-10 cursor-pointer place-items-center rounded-xl border"><Icon size={20} /></button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 font-semibold">Cor</legend>
                <div className="grid grid-cols-6 gap-1.5">
                  {Object.entries(goalColors).map(([value, label]) => (
                    <button key={value} type="button" aria-label={label} title={label} aria-pressed={color === value}
                      onClick={() => setColor(value)} className="grid h-10 cursor-pointer place-items-center">
                      <span className="grid size-8 place-items-center rounded-full text-white" style={{ backgroundColor: value }}>
                        {color === value && <Check size={18} />}
                      </span>
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            <>
              <MoneyInput label={mode === "withdrawal" ? "Valor da retirada (R$)" : "Valor do aporte (R$)"} digits={digits} change={setDigits} />
              {mode === "contribution" && monthly !== null && (
                <button type="button" className="cursor-pointer text-xs font-semibold text-[#236344] underline" onClick={() => setDigits(String(toCents(monthly)))}>
                  Usar sugestão mensal de {formatCurrency(monthly)}
                </button>
              )}
              <label className="block font-semibold">Nota opcional
                <input name="note" className="bespoke-input mt-1.5" maxLength={160} />
              </label>
              <p className="text-xs text-[#64756a]">Esta operação altera apenas o saldo da meta.</p>
            </>
          )}
          {error && <p role="alert" className="text-sm text-[#b33a3a]">{error}</p>}
          <footer className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={close}>Cancelar</Button>
            <Button type="submit" size="sm" isLoading={busy}>{editing ? "Salvar meta" : mode === "withdrawal" ? "Confirmar retirada" : "Confirmar aporte"}</Button>
          </footer>
        </form>
      )}
    </dialog>
  );
}
