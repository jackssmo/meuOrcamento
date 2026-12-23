import { useState, type FormEvent } from "react";
import { Calendar, Check } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth, type AuthUser } from "../../contexts/AuthContext";
import { useFinancial } from "../../hooks/useFinancial";
import { api } from "../../services/api";
import { MONTH_NAMES } from "../../constants/designSystem";
import { cycleDates, LAST_WEEKDAY, periodForDate } from "../../utils/financialCycle";
import { financeToday, formatDate } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";

export function PreferencesTab() {
  const { cycleDay } = useFinancial();
  const { updateUser } = useAuth();
  const [day, setDay] = useState(cycleDay);
  const [saving, setSaving] = useState(false);
  const { month, year } = periodForDate(financeToday().iso, day);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || day === cycleDay) return;
    setSaving(true);
    try {
      const { data } = await api.put<AuthUser>("/auth/preferences", { cycle_day: day });
      if (day === 1) {
        localStorage.removeItem("selected_month");
        localStorage.removeItem("selected_year");
      }
      updateUser(data);
      toast.success(day === 1 ? "Mês do calendário restaurado." : "Ciclo financeiro atualizado.");
    } catch {
      toast.error("Não foi possível salvar o ciclo financeiro. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <form onSubmit={save} className="max-w-2xl space-y-5 text-sm text-[#1b2920]">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Calendar size={19} className="text-[#236344]" /> Ciclo financeiro
          </h2>
          <p className="mt-1 text-[#64756a]">
            Escolha quando começa seu orçamento. Se o salário chega no fim do mês e a data varia com os fins de semana, escolha o último dia útil.
          </p>
        </div>
        <div>
          <label className="block font-semibold mb-2" htmlFor="cycle-day">Dia de início</label>
          <select id="cycle-day" value={day} disabled={saving} onChange={event => setDay(Number(event.target.value))}
            className="w-full max-w-sm rounded-xl border border-[#ded7cb] bg-white px-3 py-2.5 focus:outline-[#236344]">
            <option value={1}>Dia 1 · Mês do calendário (padrão)</option>
            <option value={LAST_WEEKDAY}>Último dia útil do mês</option>
            {Array.from({ length: 30 }, (_, i) => <option key={i + 2} value={i + 2}>Dia {i + 2}</option>)}
          </select>
          {day === LAST_WEEKDAY && (
            <p className="mt-2 text-xs text-[#64756a]">
              As receitas e transferências a partir do último dia de segunda a sexta entram no ciclo seguinte. Feriados não alteram essa data. As despesas e parcelas ficam no mês do lançamento, mesmo quando já estão pagas.
            </p>
          )}
          {day > 26 && (
            <p className="mt-2 text-xs leading-relaxed text-[#64756a]">
              Um dia fixo pode juntar dois salários no mesmo ciclo se o pagamento for antecipado.
              {day > 28 && " Em meses mais curtos, o ciclo começa no último dia disponível."}
            </p>
          )}
        </div>
        <div aria-live="polite" className="rounded-xl bg-[#eef7f2] p-4 text-[#205137] space-y-2">
          <h3 className="font-semibold">{day === LAST_WEEKDAY ? "Ciclos das receitas e transferências" : "Ciclo atual e próximo ciclo"}</h3>
          {[month, month + 1].map(m => {
            const dates = cycleDates(m, year, day);
            return (
              <div key={m} className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                <span>{MONTH_NAMES[(m - 1) % 12]} de {m === 13 ? year + 1 : year}</span>
                <span className="tabular-nums">{formatDate(dates[0])} a {formatDate(dates[dates.length - 1])}</span>
              </div>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-[#64756a]">
          A escolha vale para o painel, o extrato, os relatórios e o histórico de transferências, inclusive de meses anteriores.
          As datas dos lançamentos e os saldos das contas permanecem iguais. As faturas seguem o ciclo de cada cartão.
        </p>
        <Button type="submit" disabled={day === cycleDay} isLoading={saving} leftIcon={<Check size={16} />}>
          Salvar preferência
        </Button>
      </form>
    </Card>
  );
}
