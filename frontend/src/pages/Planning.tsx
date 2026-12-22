import { lazy, Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CreditCard, PiggyBank, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { useDeleteResource } from "../hooks/useFinancialMutations";
import { CardsTab } from "../components/planning/CardsTab";
import { Budgets } from "./Budgets";
import { RecurrencesTab } from "../components/planning/RecurrencesTab";
import { GoalsTab } from "../components/planning/GoalsTab";
import { Button } from "../components/ui/Button";

const Calendar = lazy(() => import("../components/planning/FinancialCalendar"));
const Forecast = lazy(() => import("../components/planning/Forecast"));

export function Planning() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  const activeTab = tab === "calendar" || tab === "forecast" || tab === "goals" || tab === "recurrences" || tab === "budgets" ? tab : "cards";

  const [itemToDelete, setItemToDelete] = useState<{
    type: "card" | "goal";
    id: number;
    title: string;
  } | null>(null);
  const deletion = useDeleteResource(itemToDelete?.type === "goal" ? "goals" : "cards");
  const isSubmitting = deletion.isPending;

  async function handleConfirmDelete() {
    if (!itemToDelete) return;
    try {
      await deletion.mutateAsync(itemToDelete.id);
      toast.success(itemToDelete.type === "goal" ? "Meta excluída com sucesso!" : "Cartão excluído com sucesso!");
      setItemToDelete(null);
    } catch (err) {
      if (isAxiosError(err)) {
        toast.error(err.response?.data?.error || "Erro ao excluir item.");
      } else {
        toast.error("Erro inesperado ao excluir item.");
      }
    }
  }

  return (
    <div className="desk-page space-y-6 sm:space-y-8 animate-in fade-in duration-150">
      <div className="mobile-tabs planning-tabs lg:hidden" role="group" aria-label="Planejamento">
        <button type="button" aria-pressed={activeTab === "budgets"}
          onClick={() => setParams({ tab: "budgets" }, { replace: true })}>
          Orçamentos
        </button>
        <button type="button" aria-pressed={activeTab === "cards"}
          onClick={() => setParams({}, { replace: true })}>
          <CreditCard size={16} /> Cartões
        </button>
        <button type="button" aria-pressed={activeTab === "recurrences"}
          onClick={() => setParams({ tab: "recurrences" }, { replace: true })}>
          Recorrências
        </button>
        <button type="button" aria-pressed={activeTab === "goals"}
          onClick={() => setParams({ tab: "goals" }, { replace: true })}>
          <PiggyBank size={16} /> Metas
        </button>
        <button type="button" aria-pressed={activeTab === "calendar"}
          onClick={() => setParams({ tab: "calendar" }, { replace: true })}>Calendário</button>
        <button type="button" aria-pressed={activeTab === "forecast"}
          onClick={() => setParams({ tab: "forecast" }, { replace: true })}>Previsão</button>
      </div>

      <Suspense fallback={<p role="status">Carregando movimentações…</p>}>
        {activeTab === "calendar" && <Calendar />}
        {activeTab === "forecast" && <Forecast />}
      </Suspense>
      {activeTab === "budgets" && <Budgets />}
      {activeTab === "recurrences" && <RecurrencesTab />}
      {activeTab === "cards" && (
        <CardsTab onDelete={(id, title) => setItemToDelete({ type: "card", id, title })} />
      )}
      {activeTab === "goals" && (
        <GoalsTab onDelete={(id, title) => setItemToDelete({ type: "goal", id, title })} />
      )}

      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#152e22]/50 backdrop-blur-xs animate-in fade-in select-none">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-[#e8e1d5] space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-[#fdf4f4] border border-[#f5cece] text-[#b33a3a]">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#1b2920]">
                  Excluir {itemToDelete.type === "card" ? "Cartão" : "Meta"}
                </h3>
                <p className="text-xs text-[#64756a]">Ação irreversível de remoção</p>
              </div>
            </div>

            <p className="text-xs text-[#64756a] leading-relaxed">
              Tem certeza que deseja excluir <strong>{itemToDelete.title}</strong>? {itemToDelete.type === "goal"
                ? "O histórico de aportes e retiradas também será excluído. O saldo das contas será preservado."
                : "As despesas e lançamentos financeiros históricos serão preservados."}
            </p>

            <div className="pt-2 flex justify-end gap-2.5">
              <Button
                variant="ghost"
                size="sm"
                disabled={isSubmitting}
                onClick={() => setItemToDelete(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                size="sm"
                isLoading={isSubmitting}
                onClick={handleConfirmDelete}
              >
                Confirmar Exclusão
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
