import { useEffect, useRef, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { Button } from "../ui/Button";
import { useFinancial } from "../../hooks/useFinancial";
import { useCopyBudget, useDeleteResource, useMoveBudget, useSaveResource } from "../../hooks/useFinancialMutations";
import type { Budget, BudgetOverview } from "../../types/models";
import { transferable } from "../../utils/budgets";
import { formatCurrency, formatCurrencyInput, toCents } from "../../utils/formatters";
import { displayName } from "../../utils/transactionDisplay";
import { MONTH_NAMES } from "../../constants/designSystem";

export type BudgetAction =
  | { mode: "new"; category?: string }
  | { mode: "edit" | "remove"; item: Budget }
  | { mode: "move" | "copy" };

const titles = { new: "Novo limite", edit: "Editar limite", remove: "Excluir limite", move: "Transferir entre categorias", copy: "Copiar mês anterior" };

function notifySaved(message: string) {
  toast.success(message, {
    id: "budget-saved", duration: 2200,
    position: window.matchMedia("(max-width: 767px)").matches ? "top-center" : "bottom-right",
  });
}

export function BudgetDialog({ action, data, choices, close }: {
  action: BudgetAction; data: BudgetOverview; choices: string[]; close: () => void;
}) {
  const { selectedMonth: month, selectedYear: year, periodLabel } = useFinancial();
  const dialog = useRef<HTMLDialogElement>(null);
  const item = "item" in action ? action.item : undefined;
  const [category, setCategory] = useState(item?.category ?? (action.mode === "new" ? action.category : "") ?? "");
  const [rollover, setRollover] = useState(item?.rollover ?? false);
  const [digits, setDigits] = useState(item ? String(toCents(item.amount)) : "");
  const [sourceId, setSourceId] = useState(data.budgets.find(b => transferable(b) > 0)?.id);
  const [targetId, setTargetId] = useState<number>();
  const [error, setError] = useState("");
  const save = useSaveResource("budgets");
  const remove = useDeleteResource("budgets");
  const move = useMoveBudget();
  const copy = useCopyBudget();
  const busy = save.isPending || remove.isPending || move.isPending || copy.isPending;
  const source = data.budgets.find(b => b.id === sourceId);
  const suggestion = Object.hasOwn(data.suggestions, category) ? data.suggestions[category] : 0;
  const previous = Object.hasOwn(data.previous, category) ? data.previous[category] : 0;
  const lastMonth = MONTH_NAMES[(month + 10) % 12] + " de " + (month === 1 ? year - 1 : year);
  const amount = Number(digits) / 100;
  const moving = action.mode === "move";
  const deleting = action.mode === "remove";

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      if (action.mode === "remove") {
        await remove.mutateAsync(action.item.id);
        notifySaved("Limite excluído.");
      } else if (action.mode === "copy") {
        const { copied } = await copy.mutateAsync({ month, year });
        notifySaved(copied ? (copied === 1 ? "1 limite copiado." : copied + " limites copiados.") : "Todos os limites já existem.");
      } else if (action.mode === "move") {
        if (!source || !targetId || amount <= 0 || amount > transferable(source)) {
          setError("Escolha duas categorias e um valor positivo dentro do disponível.");
          return;
        }
        await move.mutateAsync({ month, year, source_id: source.id, destination_id: targetId, amount });
        notifySaved("Valor transferido entre as categorias.");
      } else {
        if (!digits || !category) {
          setError("Informe a categoria e o valor planejado.");
          return;
        }
        await save.mutateAsync({ id: item?.id, data: { month, year, category, amount, rollover } });
        notifySaved("Limite salvo.");
      }
      close();
    } catch (err) {
      setError((isAxiosError(err) && err.response?.data?.error) || "Não foi possível alterar o orçamento.");
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="budget-title" onCancel={event => {
      event.preventDefault();
      if (!busy) close();
    }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-[#1b2920] shadow-xl backdrop:bg-[#152e22]/50">
      <h2 id="budget-title" className="text-lg font-bold">{titles[action.mode]}</h2>
      <p className="mb-4 text-sm text-[#64756a]">{periodLabel}</p>
      <form onSubmit={submit} className="space-y-4 text-sm">
        {action.mode === "copy" ? (
          <p>Copiar os limites e a opção de acumular saldo de <strong>{lastMonth}</strong>? As categorias já planejadas neste mês serão preservadas.</p>
        ) : deleting ? (
          <p>Excluir o limite de <strong>{displayName(action.item.category)}</strong>? Os lançamentos serão mantidos. O saldo acumulado dos meses seguintes será recalculado.</p>
        ) : (
          <>
            {moving ? (
              <>
                <label className="block font-semibold">De
                  <select className="bespoke-input mt-1.5" required value={sourceId ?? ""}
                    onChange={e => { setSourceId(Number(e.target.value)); setTargetId(undefined); }}>
                    {data.budgets.filter(b => transferable(b) > 0).map(b => (
                      <option key={b.id} value={b.id}>{displayName(b.category)} · {formatCurrency(transferable(b))}</option>
                    ))}
                  </select>
                </label>
                <label className="block font-semibold">Para
                  <select className="bespoke-input mt-1.5" required value={targetId ?? ""} onChange={e => setTargetId(Number(e.target.value))}>
                    <option value="" disabled>Escolha o destino</option>
                    {data.budgets.filter(b => b.id !== sourceId).map(b => (
                      <option key={b.id} value={b.id}>{displayName(b.category)}</option>
                    ))}
                  </select>
                </label>
                <p className="text-xs text-[#64756a]">Transfira até {formatCurrency(source ? transferable(source) : 0)} do limite deste mês. O saldo acumulado permanece na categoria e nenhuma conta bancária é movimentada.</p>
              </>
            ) : (
              <label className="block font-semibold">Categoria
                <select className="bespoke-input mt-1.5" required disabled={!!item} value={category}
                  onChange={e => { setCategory(e.target.value); setDigits(""); }}>
                  <option value="" disabled>Escolha uma categoria</option>
                  {(item ? [item.category] : choices).map(name => <option key={name} value={name}>{displayName(name)}</option>)}
                </select>
              </label>
            )}
            <label className="block font-semibold">{moving ? "Valor a transferir (R$)" : "Valor planejado (R$)"}
              <input required type="text" inputMode="numeric" className="bespoke-input mt-1.5 tabular-nums"
                placeholder="0,00" value={formatCurrencyInput(digits)} onChange={e => {
                  const raw = e.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
                  if (raw.length <= 12) setDigits(raw);
                }} />
            </label>
            {!moving && <>
              {suggestion > 0 && <button type="button" className="rounded-lg bg-[#eef7f2] px-3 py-2 text-left text-xs text-[#236344]"
                onClick={() => setDigits(String(toCents(suggestion)))}>
                <strong>Usar sugestão de {formatCurrency(suggestion)}</strong> · Média de {data.history_months} {data.history_months === 1 ? "ciclo" : "ciclos"}
              </button>}
              <label className="flex items-start gap-2.5 text-sm font-semibold">
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#236344]" checked={rollover} onChange={e => setRollover(e.target.checked)} />
                <span>Somar a sobra do mês anterior
                  <span className="mt-1 block text-xs font-normal text-[#64756a]">
                    {previous > 0 ? formatCurrency(previous) + " de " + lastMonth + "." : "Só o saldo positivo de um limite anterior é acumulado."}
                  </span>
                </span>
              </label>
              {rollover && previous > 0 && <p className="text-sm">Limite com a sobra <strong>{formatCurrency((toCents(amount) + toCents(previous)) / 100)}</strong></p>}
            </>}
          </>
        )}
        {error && <p role="alert" className="text-sm text-[#b33a3a]">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={close}>Cancelar</Button>
          <Button type="submit" size="sm" variant={deleting ? "danger" : "primary"} isLoading={busy}>
            {deleting ? "Excluir limite" : moving ? "Transferir valor" : action.mode === "copy" ? "Copiar limites" : "Salvar limite"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
