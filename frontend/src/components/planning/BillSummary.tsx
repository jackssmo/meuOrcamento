import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { useCardBill } from "../../hooks/useFinancialQueries";
import type { CardItem } from "../../types/models";
import { billDates, billStatus, shortDate } from "../../utils/financialCycle";
import { financeToday, formatCurrency, formatDate, toCents } from "../../utils/formatters";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";

type Props = { card: CardItem; month: number; year: number; total: number; pending: number };

export function BillSummary({ card, month, year, total, pending }: Props) {
  const [open, setOpen] = useState(false);
  const items = useCardBill(card.id, month, year, open && total > 0);
  const dates = billDates(card, month, year);
  const status = billStatus(dates, total, pending, financeToday().iso);
  const paid = (toCents(total) - toCents(pending)) / 100;

  return (
    <div className="space-y-2 text-xs text-[#64756a]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="tabular-nums">
          {dates ? <>Fecha em <strong>{shortDate(dates.close)}</strong> · Vence em <strong>{shortDate(dates.due)}</strong></> : "Mês do calendário"}
        </span>
        <strong className={status === "Vencida" ? "text-[#b33a3a]" : "text-[#236344]"}>{status}</strong>
      </div>
      {total > 0 && <>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-1 font-semibold text-[#236344] cursor-pointer py-1">
          {open ? "Ocultar lançamentos" : "Ver fatura"}
          <ChevronRight size={14} className={open ? "-rotate-90" : "rotate-90"} />
        </button>
        {open && <div className="rounded-xl border border-[#e8e1d5] bg-white px-3 py-2">
          {dates && <p className="mb-1">Ciclo de {formatDate(dates.start)} a {formatDate(dates.close)}</p>}
          {!items.data || items.isError ? <FinancialRequestStatus queries={[items]} /> : (
            <ul className="max-h-56 overflow-y-auto divide-y divide-[#ede7dc]">
              {items.data.map(item => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1b2920] wrap-anywhere">{item.description}</p>
                    {formatDate(item.date)} · {item.is_paid ? "Pago" : "Pendente"}
                  </div>
                  <strong className="shrink-0 text-[#1b2920]">{formatCurrency(item.amount)}</strong>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-between gap-1 border-t border-[#ede7dc] pt-2 font-semibold">
            <span>Pago {formatCurrency(paid)}</span>
            <span>Pendente {formatCurrency(pending)}</span>
          </div>
        </div>}
      </>}
    </div>
  );
}
