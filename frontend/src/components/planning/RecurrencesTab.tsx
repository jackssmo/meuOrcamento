import { Calendar, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { useFinancial } from "../../hooks/useFinancial";
import { useRecurrences } from "../../hooks/useFinancialQueries";
import { usePauseRecurrence } from "../../hooks/useFinancialMutations";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { dueLabel, frequencies, similarCharge, subscriptionCosts } from "../../utils/recurrences";
import type { Recurrence } from "../../types/models";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";

export function ReminderNotice() {
  const { data } = useRecurrences();
  const first = data?.reminders[0];
  if (!first) return null;
  return (
    <Link to="/planning?tab=recurrences"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5d3af] bg-[#fff8e9] px-4 py-3 text-xs text-[#844512]">
      <span className="min-w-0 wrap-anywhere">
        <strong>{dueLabel(first.days_left)}</strong> · {first.description} · {formatCurrency(first.amount)} · {formatDate(first.date)}
      </span>
      <strong>Ver lembretes ({data.reminders.length}) →</strong>
    </Link>
  );
}

export function RecurrencesTab() {
  const { openNewTransaction, openEditTransaction } = useFinancial();
  const overview = useRecurrences();
  const pause = usePauseRecurrence();
  if (!overview.data || overview.isError) return <FinancialRequestStatus queries={[overview]} />;
  const { schedules, reminders, suggestions } = overview.data;
  const costs = subscriptionCosts(schedules);

  async function toggle(item: Recurrence) {
    try {
      await pause.mutateAsync({ id: item.id, paused: !item.paused });
      toast.success(item.paused ? "Recorrência retomada." : "Recorrência pausada.");
    } catch {
      toast.error("Não foi possível alterar a recorrência.");
    }
  }

  return (
    <div className="space-y-5 text-[#1b2920]">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-lg font-bold">Recorrências e assinaturas</h2>
        <Button size="sm" leftIcon={<Plus size={16} />} onClick={() => openNewTransaction("expense", true)}>
          Nova recorrência
        </Button>
      </div>
      {reminders.length > 0 && (
        <Card padding="md">
          <h3 className="font-bold flex gap-2 items-center"><Calendar size={17} /> Vencimentos</h3>
          <ul className="mt-2 divide-y divide-[#ede7dc] max-h-56 overflow-y-auto">
            {reminders.map(item => (
              <li key={item.id}>
                <button type="button" onClick={() => openEditTransaction(item)}
                  className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm cursor-pointer hover:text-[#236344]">
                  <span className="min-w-0 wrap-anywhere">
                    <strong>{item.description}</strong>
                    <span className={item.days_left < 0 ? "block text-xs text-[#b33a3a]" : "block text-xs text-[#965011]"}>
                      {dueLabel(item.days_left)} · {formatDate(item.date)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {formatCurrency(item.amount)}
                    <span className="block text-xs font-semibold text-[#236344]">Abrir lançamento</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card padding="md" className="space-y-3">
        <h3 className="font-bold">Assinaturas ativas</h3>
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
          {([["Média mensal", costs.monthly], ["Estimativa anual", costs.annual]] as const).map(([label, cost]) => (
            <div key={label} className="rounded-xl bg-[#eef7f2] px-3 py-3 text-[#236344]">
              <div className="text-xs font-medium">{label}</div>
              <strong className="text-base sm:text-xl tabular-nums wrap-anywhere">{formatCurrency(cost)}</strong>
            </div>
          ))}
        </div>
        <p className="text-xs text-[#64756a]">Estimativa para um ano completo aos preços atuais. Considera 52 cobranças semanais, 26 quinzenais, 12 mensais ou uma anual.</p>
      </Card>
      {suggestions.length > 0 && (
        <Card padding="md" className="space-y-2">
          <h3 className="font-bold">Possíveis assinaturas</h3>
          <p className="text-xs text-[#64756a]">Encontramos despesas com o mesmo nome e valor em intervalos regulares. Confira antes de criar uma recorrência.</p>
          {suggestions.map(s => (
            <div className="flex items-center justify-between gap-2 text-sm" key={s.label + s.amount}>
              <span className="capitalize wrap-anywhere">{s.label} · {s.occurrences}x · {formatDate(s.last_date)}</span>
              <strong className="shrink-0">{formatCurrency(s.amount)}</strong>
            </div>
          ))}
        </Card>
      )}
      <div>
        <h3 className="font-bold">Seus lançamentos recorrentes</h3>
        <p className="mt-1 text-xs text-[#64756a]">Pausar suspende as previsões a partir de hoje. Retomar mantém o calendário original e pula as datas que passaram durante a pausa.</p>
      </div>
      {!schedules.length && <Card padding="lg" className="text-center text-sm text-[#64756a]">
        Cadastre uma despesa fixa, assinatura ou receita para acompanhar as próximas datas.
      </Card>}
      <div className="grid gap-4 md:grid-cols-2">
        {schedules.map(item => {
          const duplicate = item.type === "expense" && !item.finished && similarCharge(schedules, item.description, item.amount, item.id);
          const estimate = subscriptionCosts([item]);
          return (
            <Card key={item.id} padding="md" className="space-y-3 text-sm">
              <div className="flex justify-between flex-wrap gap-2">
                <h4 className="font-bold wrap-anywhere">{item.description}</h4>
                <strong className="tabular-nums">{formatCurrency(item.amount)}</strong>
              </div>
              <div className="text-xs text-[#64756a] space-y-1">
                <p><strong className="text-[#236344]">{item.finished ? "Encerrada" : item.paused ? "Pausada" : "Ativa"}</strong>
                  {" · "}{item.subscription ? "Assinatura" : item.type === "income" ? "Receita" : "Despesa"} · {frequencies[item.frequency]}</p>
                <p>{formatDate(item.start_date)} {item.end_date ? "a " + formatDate(item.end_date) : "· Sem data final"}</p>
                {item.upcoming && <p>Próxima ocorrência em <strong>{formatDate(item.upcoming.date)}</strong></p>}
                {item.card && <p>Cartão · {item.card}</p>}
                {item.reminder_days !== null && <p>Lembrete {item.reminder_days === 0 ? "no dia" : item.reminder_days === 1 ? "1 dia antes" : item.reminder_days + " dias antes"}</p>}
                {estimate.annual > 0 && <p>{formatCurrency(estimate.monthly)}/mês · {formatCurrency(estimate.annual)}/ano</p>}
                {duplicate && <p className="font-semibold text-[#965011]">Possível duplicidade de cobrança. Confira a outra recorrência com este nome e valor.</p>}
              </div>
              {!item.finished && <div className="flex gap-2 flex-wrap">
                {item.upcoming && <Button size="sm" variant="outline" onClick={() => openEditTransaction(item.upcoming!)}>Editar próxima</Button>}
                <Button size="sm" variant="secondary" disabled={pause.isPending} onClick={() => void toggle(item)}>
                  {item.paused ? "Retomar" : "Pausar"}
                </Button>
              </div>}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
