import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeftRight, ArrowRight, Pencil, Trash2, X } from "lucide-react";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { useFinancial } from "../../hooks/useFinancial";
import { useTransfers } from "../../hooks/useFinancialQueries";
import { useDeleteTransfer, useSaveTransfer } from "../../hooks/useFinancialMutations";
import { financeToday, formatCurrency, formatCurrencyInput, formatDate, toCents } from "../../utils/formatters";
import { periodForDate } from "../../utils/financialCycle";
import type { Account, AccountTransfer } from "../../types/models";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";

type Action = { mode: "create" } | { mode: "edit" | "delete"; transfer: AccountTransfer };

export function Transfers({ accounts }: { accounts: Account[] }) {
  const { selectedMonth, selectedYear, periodLabel, cycleRange } = useFinancial();
  const history = useTransfers(selectedMonth, selectedYear);
  const [action, setAction] = useState<Action | null>(null);
  const today = financeToday().iso;

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#1b2920]">Transferências entre contas</h3>
          <p className="text-xs text-[#64756a]">{periodLabel} · {cycleRange || "Sem impacto no saldo geral"}</p>
        </div>
        {accounts.length >= 2 && (
          <Button size="sm" leftIcon={<ArrowLeftRight size={16} />} onClick={() => setAction({ mode: "create" })}>
            Nova transferência
          </Button>
        )}
      </div>
      {accounts.length < 2 ? (
        <p className="text-sm text-[#64756a]">Cadastre uma segunda conta para registrar transferências.</p>
      ) : !history.data || history.isError ? (
        <FinancialRequestStatus queries={[history]} />
      ) : history.data.length === 0 ? (
        <p className="text-sm text-[#64756a]">Nenhuma transferência neste mês.</p>
      ) : (
        <ul className="divide-y divide-[#ede7dc]">
          {history.data.map(item => (
            <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-52">
                <p className="flex flex-wrap items-center gap-2 font-semibold break-all">
                  {item.source_name}<ArrowRight size={15} className="text-[#236344]" />{item.destination_name}
                </p>
                <p className="mt-1 text-xs text-[#64756a] break-words">
                  {formatDate(item.date)}{item.date > today && " · Prevista"}{item.description && " · " + item.description}
                </p>
              </div>
              <strong className="tabular-nums">{formatCurrency(item.amount)}</strong>
              <div className="flex items-center gap-1">
                <button type="button" className="p-2 text-[#236344]" title="Editar transferência"
                  onClick={() => setAction({ mode: "edit", transfer: item })}><Pencil size={16} /></button>
                <button type="button" className="p-2 text-[#b33a3a]" title="Excluir transferência"
                  onClick={() => setAction({ mode: "delete", transfer: item })}><Trash2 size={16} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {action && <TransferDialog accounts={accounts} action={action} close={() => setAction(null)} />}
    </Card>
  );
}

function TransferDialog({ accounts, action, close }: { accounts: Account[]; action: Action; close: () => void }) {
  const { dates, cycleDay, setPeriod } = useFinancial();
  const save = useSaveTransfer();
  const deletion = useDeleteTransfer();
  const busy = save.isPending || deletion.isPending;
  const original = action.mode === "create" ? undefined : action.transfer;
  const today = financeToday().iso;
  const [date, setDate] = useState(original?.date ?? (dates.includes(today) ? today : dates[0]));
  const [source, setSource] = useState(String(original?.source_account_id ?? ""));
  const [destination, setDestination] = useState(String(original?.destination_account_id ?? ""));
  const [amount, setAmount] = useState(original ? String(toCents(original.amount)) : "");
  const [description, setDescription] = useState(original?.description ?? "");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    try {
      if (action.mode === "delete") {
        await deletion.mutateAsync(action.transfer.id);
        toast.success("Transferência excluída.");
      } else {
        const cents = Number(amount.replace(/\D/g, ""));
        if (!source || !destination || source === destination) return setError("Selecione duas contas diferentes.");
        if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 999999999999) return setError("Informe um valor válido.");
        await save.mutateAsync({ id: original?.id, data: {
          source_account_id: Number(source), destination_account_id: Number(destination),
          amount: cents / 100, date, description: description.trim(),
        } });
        const period = periodForDate(date, cycleDay);
        setPeriod(period.month, period.year);
        toast.success(original ? "Transferência atualizada." : "Transferência registrada.");
      }
      close();
    } catch (error) {
      setError((isAxiosError(error) && error.response?.data?.error) || "Não foi possível alterar a transferência.");
    }
  }

  const title = action.mode === "delete" ? "Excluir transferência" : original ? "Editar transferência" : "Nova transferência";
  return (
    <dialog ref={dialog} aria-labelledby="transfer-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 text-[#1b2920] shadow-xl backdrop:bg-black/40"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-bold" id="transfer-title">{title}</h3>
        <button type="button" aria-label="Fechar" onClick={close} disabled={busy}><X size={20} /></button>
      </div>
      <form onSubmit={submit} className="mt-4 space-y-4 text-sm">
        {action.mode === "delete" ? (
          <p>Excluir o registro de <b>{formatCurrency(action.transfer.amount)}</b> de {action.transfer.source_name} para {action.transfer.destination_name}? Os saldos das duas contas serão recalculados.</p>
        ) : (
          <>
            <label className="block font-semibold">Conta de origem
              <select required className="bespoke-input mt-1" value={source} onChange={event => {
                setSource(event.target.value);
                if (event.target.value === destination) setDestination("");
              }}>
                <option value="">Selecione a origem</option>
                {accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {formatCurrency(a.current_balance)}</option>)}
              </select>
            </label>
            <label className="block font-semibold">Conta de destino
              <select required className="bespoke-input mt-1" value={destination} onChange={e => setDestination(e.target.value)}>
                <option value="">Selecione o destino</option>
                {accounts.filter(a => String(a.id) !== source).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="min-w-0 font-semibold">Valor (R$)
                <input required inputMode="numeric" placeholder="0,00" className="bespoke-input mt-1"
                  value={formatCurrencyInput(amount)} onChange={event => setAmount(event.target.value)} />
              </label>
              <label className="min-w-0 font-semibold">Data
                <input required type="date" max="9999-12-31" className="bespoke-input mt-1"
                  value={date} onChange={event => setDate(event.target.value)} />
              </label>
            </div>
            <label className="block font-semibold">Descrição (opcional)
              <input maxLength={160} className="bespoke-input mt-1" value={description}
                placeholder="Ex. Reserva do mês" onChange={event => setDescription(event.target.value)} />
            </label>
            <p className="text-xs text-[#64756a]">
              Este registro não movimenta dinheiro no banco.{date > today && " Os saldos mudarão na data informada."}
            </p>
          </>
        )}
        {error && <p role="alert" className="text-sm text-[#b33a3a]">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-[#ede7dc] pt-4">
          <Button type="button" variant="outline" size="sm" onClick={close} disabled={busy}>Cancelar</Button>
          <Button type="submit" size="sm" variant={action.mode === "delete" ? "danger" : "primary"} isLoading={busy}>
            {action.mode === "delete" ? "Excluir" : "Salvar transferência"}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
