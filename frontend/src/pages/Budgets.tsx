import { useState } from "react";
import { ArrowLeftRight, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { BudgetDialog, type BudgetAction } from "../components/planning/BudgetDialog";
import { BudgetProgress, BudgetSummary } from "../components/planning/BudgetSummary";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FinancialRequestStatus } from "../components/ui/FinancialRequestStatus";
import { Link } from "react-router-dom";
import { useFinancial } from "../hooks/useFinancial";
import { useBudgets, useCategoryOptions } from "../hooks/useFinancialQueries";
import { LAST_WEEKDAY } from "../utils/financialCycle";
import { transferable } from "../utils/budgets";
import { formatCurrency } from "../utils/formatters";
import { displayName } from "../utils/transactionDisplay";

export function Budgets() {
  const { selectedMonth, selectedYear } = useFinancial();
  return <MonthlyBudget key={selectedYear + "-" + selectedMonth} />;
}

function MonthlyBudget() {
  const { selectedMonth, selectedYear, periodLabel, cycleRange, cycleDay } = useFinancial();
  const overview = useBudgets(selectedMonth, selectedYear);
  const categories = useCategoryOptions();
  const [action, setAction] = useState<BudgetAction | null>(null);
  if (!overview.data || overview.isError || !categories.data || categories.isError) {
    return <FinancialRequestStatus queries={[overview, categories]} />;
  }

  const data = overview.data;
  const planned = new Set(data.budgets.map(item => item.category));
  const choices = [...new Set([
    ...categories.data.filter(c => c.type !== "income").map(c => c.name.trim().toLowerCase()),
    ...data.unplanned.map(item => item.category), ...Object.keys(data.suggestions), ...Object.keys(data.previous),
  ])].filter(name => name && !planned.has(name)).sort((a, b) => displayName(a).localeCompare(displayName(b), "pt-BR"));
  const unplanned = new Map(data.unplanned.map(item => [item.category, item.spent_amount]));
  const suggestions = choices.filter(name => unplanned.has(name) || Object.hasOwn(data.suggestions, name));
  const canCopy = Object.keys(data.previous).some(name => !planned.has(name));
  const canMove = planned.size > 1 && data.budgets.some(item => transferable(item) > 0);

  return (
    <div className="budget-page space-y-5 text-[#1b2920]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Orçamento de {periodLabel}</h2>
          <p className="text-xs text-[#64756a]">{cycleDay === LAST_WEEKDAY ? "Mês do calendário · " : cycleRange ? "Ciclo de " + cycleRange + " · " : ""}Inclui despesas pagas e pendentes.</p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <Button size="sm" variant="outline" disabled={!canCopy} onClick={() => setAction({ mode: "copy" })}
            title={canCopy ? "Importar categorias ainda sem limite" : "Sem limites novos para copiar do mês anterior"}>
            Copiar mês anterior
          </Button>
          <Button size="sm" variant="secondary" disabled={!canMove} leftIcon={<ArrowLeftRight size={15} />}
            onClick={() => setAction({ mode: "move" })} title="Redistribuir valores entre dois limites deste mês">
            Transferir
          </Button>
          <Button size="sm" className="col-span-2" leftIcon={<Plus size={15} />} disabled={!choices.length} onClick={() => setAction({ mode: "new" })}>
            Novo limite
          </Button>
        </div>
      </div>

      {planned.size ? (
        <>
          <Card padding="md" className="budget-summary"><BudgetSummary data={data} /></Card>
          <Card padding="none" className="overflow-hidden">
            <h3 className="border-b border-[#ede7dc] px-4 py-4 text-base font-bold sm:px-5">Limites por categoria</h3>
            <div className="hidden lg:grid grid-cols-[1.3fr_1fr_1fr_1fr_1.5fr_72px] gap-3 bg-[#f7f4ed] px-5 py-3 text-xs font-semibold text-[#64756a]">
              <span>Categoria</span><span>Planejado</span><span>Gasto</span><span>Disponível</span><span>Progresso</span><span>Ações</span>
            </div>
            <div className="divide-y divide-[#ede7dc]">
              {data.budgets.map(item => {
                const name = displayName(item.category);
                return (
                  <article key={item.id} aria-label={name}
                    className="grid grid-cols-3 items-center gap-x-2 gap-y-3 px-4 py-4 text-xs tabular-nums sm:px-5 sm:text-sm lg:grid-cols-[1.3fr_1fr_1fr_1fr_1.5fr_72px] lg:gap-3">
                    <h4 className="col-span-2 text-sm font-bold wrap-anywhere lg:col-span-1">{name}</h4>
                    <div className="order-1 wrap-anywhere lg:order-none">
                      <span className="block text-[11px] text-[#64756a] lg:hidden">Planejado</span>
                      {formatCurrency(item.amount)}
                      {item.rollover && <span className="block text-[11px] text-[#236344]">+ {formatCurrency(item.carried_amount)} acumulado</span>}
                    </div>
                    <div className="order-1 wrap-anywhere lg:order-none">
                      <span className="block text-[11px] text-[#64756a] lg:hidden">Gasto</span>
                      {formatCurrency(item.spent_amount)}
                    </div>
                    <div className={`order-1 font-semibold wrap-anywhere lg:order-none ${item.remaining_amount < 0 ? "text-[#b33a3a]" : "text-[#236344]"}`}>
                      <span className="block text-[11px] font-normal text-[#64756a] lg:hidden">Disponível</span>
                      {formatCurrency(item.remaining_amount)}
                    </div>
                    <div className="order-2 col-span-3 min-w-0 lg:order-none lg:col-span-1">
                      <BudgetProgress item={item} />
                    </div>
                    <div className="flex justify-end gap-1">
                      <button type="button" aria-label={"Editar limite de " + name} onClick={() => setAction({ mode: "edit", item })}
                        className="rounded-lg p-2 text-[#64756a] hover:bg-[#eef7f2] hover:text-[#236344]"><Pencil size={16} /></button>
                      <button type="button" aria-label={"Excluir limite de " + name} onClick={() => setAction({ mode: "remove", item })}
                        className="rounded-lg p-2 text-[#64756a] hover:bg-[#fdf4f4] hover:text-[#b33a3a]"><Trash2 size={16} /></button>
                    </div>
                  </article>
                );
              })}
            </div>
          </Card>
        </>
      ) : (
        <Card padding="lg" className="space-y-2 text-center">
          <Wallet className="mx-auto text-[#236344]" size={30} />
          <h3 className="font-bold">Planeje os gastos deste mês</h3>
          {!choices.length ? (
            <Link className="inline-block text-sm font-semibold text-[#236344] underline" to="/settings?tab=categories">
              Cadastre uma categoria de despesa para definir o primeiro limite
            </Link>
          ) : (
            <p className="mx-auto max-w-md text-sm text-[#64756a]">Defina o primeiro limite{canCopy ? " ou copie o mês anterior" : ""}. Você verá um alerta ao usar 80% e outro ao atingir 100% do valor.</p>
          )}
        </Card>
      )}
      {suggestions.length > 0 && (
        <Card padding="md">
          <h3 className="text-base font-bold">Categorias sem limite</h3>
          <p className="mt-1 text-xs text-[#64756a]">As sugestões usam a média dos últimos três ciclos, considerando os que têm despesas registradas.</p>
          <ul className="mt-3 divide-y divide-[#ede7dc]">
            {suggestions.map(name => (
              <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <strong className="text-sm wrap-anywhere">{displayName(name)}</strong>
                  <p className="text-xs text-[#64756a]">
                    Gasto {formatCurrency(unplanned.get(name) ?? 0)}
                    {Object.hasOwn(data.suggestions, name) && " · Sugestão " + formatCurrency(data.suggestions[name])}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setAction({ mode: "new", category: name })}>Definir limite</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {action && <BudgetDialog action={action} data={data} choices={choices} close={() => setAction(null)} />}
    </div>
  );
}
