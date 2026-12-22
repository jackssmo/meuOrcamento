import { useState } from "react";
import { CheckCircle2, Clock, Pencil, PiggyBank, Plus, Trash2 } from "lucide-react";
import { useAccounts, useGoals } from "../../hooks/useFinancialQueries";
import { formatCurrency, formatDate, goalPlan, toCents } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { GoalDialog, type GoalAction } from "./GoalDialog";
import { goalIcons } from "./goalOptions";

export function GoalsTab({ onDelete }: { onDelete: (id: number, name: string) => void }) {
  const query = useGoals();
  const accounts = useAccounts();
  const [action, setAction] = useState<GoalAction | null>(null);
  if (!query.data || query.isError || !accounts.data || accounts.isError) {
    return <FinancialRequestStatus queries={[query, accounts]} />;
  }
  const goals = query.data;
  const saved = goals.reduce((sum, g) => sum + toCents(g.current_amount), 0) / 100;
  const names = new Map(accounts.data.map(a => [String(a.id), a.name]));

  return (
    <section className="space-y-5 text-[#1b2920]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">Metas financeiras</h3>
          {goals.length > 0 && <p className="text-sm text-[#64756a]">Total guardado · {formatCurrency(saved)}</p>}
        </div>
        <Button size="sm" leftIcon={<Plus size={16} />} onClick={() => setAction({ mode: "create" })}>Nova meta</Button>
      </header>
      {!goals.length && (
        <Card padding="lg" className="space-y-2 text-center">
          <PiggyBank size={40} className="mx-auto text-[#236344]" />
          <p className="font-semibold">O que você quer conquistar?</p>
          <p className="text-sm text-[#64756a]">Crie uma meta com prazo para saber quanto guardar por mês.</p>
        </Card>
      )}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {goals.map(goal => {
          const { percent, remaining, status, months, monthly } = goalPlan(goal.current_amount, goal.target_amount, goal.deadline);
          const done = status === "completed";
          const late = status === "overdue";
          const { Icon } = goalIcons[goal.icon] ?? goalIcons.piggy;
          const account = names.get(String(goal.account_id));
          return (
            <Card key={goal.id} className="flex min-w-0 flex-col gap-4 text-sm tabular-nums">
              <header className="flex items-start gap-2">
                <span className="rounded-xl p-2.5" style={{ color: goal.color, backgroundColor: goal.color + "16" }}>
                  <Icon size={21} />
                </span>
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <h4 className="text-base font-bold">{goal.name}</h4>
                  <p className="text-xs text-[#64756a]">{account || "Sem conta vinculada"}</p>
                </div>
                <div className="flex">
                  <button aria-label="Editar meta" className="cursor-pointer rounded-lg p-2 text-[#64756a] hover:bg-[#eef7f2]"
                    onClick={() => setAction({ mode: "edit", goal })}><Pencil size={16} /></button>
                  <button aria-label="Excluir meta" className="cursor-pointer rounded-lg p-2 text-[#64756a] hover:bg-[#fdf4f4] hover:text-[#b33a3a]"
                    onClick={() => onDelete(goal.id, goal.name)}><Trash2 size={16} /></button>
                </div>
              </header>
              <div>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
                  <p className="text-xs text-[#64756a]"><strong className="text-base text-[#1b2920]">{formatCurrency(goal.current_amount)}</strong> de {formatCurrency(goal.target_amount)}</p>
                  <strong>{percent}%</strong>
                </div>
                <div role="progressbar" aria-label={goal.name} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-[#ede7dc]">
                  <div className="h-full rounded-full transition-all" style={{ width: percent + "%", backgroundColor: goal.color }} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${late
                  ? "bg-[#fdf0ee] text-[#a03731]" : done ? "bg-[#e5f4ea] text-[#1b6e44]" : "bg-[#f4efe6] text-[#5c594c]"}`}>
                  {done && <CheckCircle2 size={14} />}
                  {done ? "Concluída" : late ? "Atrasada" : "Em andamento"}
                </span>
                <span className="text-[#64756a]">{done
                  ? goal.completed_at ? "Concluída em " + formatDate(goal.completed_at) : "Data de conclusão desconhecida"
                  : goal.deadline ? "Prazo em " + formatDate(goal.deadline) : "Sem prazo"}</span>
              </div>
              {!done && (
                <div className="flex flex-wrap justify-between gap-2 text-xs text-[#64756a]">
                  <div>Faltam<strong className="block text-sm text-[#1b2920]">{formatCurrency(remaining)}</strong></div>
                  {months && monthly !== null ? (
                    <div className="text-right">
                      {months === 1 ? "Último mês" : months + " meses restantes"}
                      <strong className="block text-sm text-[#236344]">{formatCurrency(monthly)}/mês</strong>
                    </div>
                  ) : (
                    <button onClick={() => setAction({ mode: "edit", goal })} className="cursor-pointer font-semibold text-[#236344] underline">
                      {late ? "Revisar prazo" : "Definir prazo"}
                    </button>
                  )}
                </div>
              )}
              <footer className="mt-auto flex flex-wrap items-center gap-2 border-t border-[#ede7dc] pt-3">
                <button onClick={() => setAction({ mode: "history", goal })}
                  className="mr-auto inline-flex min-h-10 cursor-pointer items-center gap-1 text-xs font-semibold text-[#52655a] hover:underline">
                  <Clock size={15} /> Histórico
                </button>
                <Button variant="outline" size="sm" disabled={Number(goal.current_amount) <= 0}
                  onClick={() => setAction({ mode: "withdrawal", goal })}>Retirar</Button>
                <Button size="sm" onClick={() => setAction({ mode: "contribution", goal })}>Aportar</Button>
              </footer>
            </Card>
          );
        })}
      </div>
      {action && <GoalDialog action={action} accounts={accounts.data} close={() => setAction(null)} />}
    </section>
  );
}
