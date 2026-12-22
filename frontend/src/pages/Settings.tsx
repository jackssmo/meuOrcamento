import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { User, Tags, Landmark, Trash2, Calendar } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { useDeleteResource } from "../hooks/useFinancialMutations";
import { CategoriesTab } from "../components/settings/CategoriesTab";
import { AccountsTab } from "../components/settings/AccountsTab";
import { ProfileTab } from "../components/settings/ProfileTab";
import { PreferencesTab } from "../components/settings/PreferencesTab";
import { Button } from "../components/ui/Button";

export function Settings() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab");
  const activeTab = tab === "accounts" || tab === "categories" || tab === "preferences" ? tab : "profile";

  const [itemToDelete, setItemToDelete] = useState<{
    type: "category" | "account";
    id: number;
    title: string;
  } | null>(null);
  const deletion = useDeleteResource(itemToDelete?.type === "category" ? "categories" : "accounts");
  const isDeleting = deletion.isPending;

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      await deletion.mutateAsync(itemToDelete.id);
      toast.success(itemToDelete.type === "category" ? "Categoria excluída com sucesso!" : "Conta excluída com sucesso!");
      setItemToDelete(null);
    } catch (error) {
      const msg = isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(msg || "Não foi possível excluir o item selecionado.");
    }
  };

  return (
    <div className="desk-page space-y-6 max-w-6xl mx-auto">
      <div className="mobile-tabs settings-tabs lg:hidden" role="group" aria-label="Ajustes">
        <button type="button" aria-pressed={activeTab === "profile"}
          onClick={() => setParams({}, { replace: true })}>
          <User size={16} /> Perfil
        </button>
        <button type="button" aria-pressed={activeTab === "categories"}
          onClick={() => setParams({ tab: "categories" }, { replace: true })}>
          <Tags size={16} /> Categorias
        </button>
        <button type="button" aria-pressed={activeTab === "accounts"}
          onClick={() => setParams({ tab: "accounts" }, { replace: true })}>
          <Landmark size={16} /> Contas
        </button>
        <button type="button" aria-pressed={activeTab === "preferences"}
          onClick={() => setParams({ tab: "preferences" }, { replace: true })}>
          <Calendar size={16} /> Preferências
        </button>
      </div>

      {activeTab === "profile" && <ProfileTab />}
      {activeTab === "preferences" && <PreferencesTab />}
      {activeTab === "categories" && (
        <CategoriesTab onDelete={(id, title) => setItemToDelete({ type: "category", id, title })} />
      )}
      {activeTab === "accounts" && (
        <AccountsTab onDelete={(id, title) => setItemToDelete({ type: "account", id, title })} />
      )}

      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-[#ffffff] rounded-2xl border border-[#ded7cb] shadow-xl w-full max-w-sm p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#fdf4f4] text-[#b33a3a] border border-[#f5c6c6] flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-base font-bold text-[#1b2920]">
                Confirmar Exclusão
              </h3>
              <p className="text-xs text-[#64756a] leading-relaxed">
                Tem certeza que deseja excluir{" "}
                {itemToDelete.type === "category" ? "a categoria" : "a conta"}{" "}
                <strong className="text-[#1b2920]">"{itemToDelete.title}"</strong>?
                Esta ação não pode ser desfeita.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setItemToDelete(null)}
                disabled={isDeleting}
              >
                Cancelar
              </Button>
              <Button
                variant="danger"
                leftIcon={<Trash2 className="w-4 h-4" />}
                onClick={handleConfirmDelete}
                isLoading={isDeleting}
              >
                Excluir
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
