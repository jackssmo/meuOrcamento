import { useState, type FormEvent } from "react";
import { Tags, Plus, Pencil, Trash2, Check, X } from "lucide-react";
import toast from "react-hot-toast";
import { isAxiosError } from "axios";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";
import { SYSTEM_CATEGORY_COLORS } from "../../constants/designSystem";
import type { Category, CategoryType } from "../../types/models";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";
import { useCategories } from "../../hooks/useFinancialQueries";
import { useSaveResource } from "../../hooks/useFinancialMutations";

// Paleta selecionada de cores harmônicas para categorias personalizadas
const PRESET_COLORS = [
  "#236344", // Verde Musgo
  "#1B6E44", // Verde Esmeralda
  "#3D795A", // Verde Folha
  "#5B8E73", // Sálvia Profunda
  "#2D5A7B", // Azul Petróleo
  "#5D7C8A", // Ardósia
  "#B86214", // Âmbar Queimado
  "#C68A35", // Mostarda Suave
  "#B33A3A", // Terracota
  "#8A755D", // Castanho Linho
  "#7C5D8A", // Ameixa
  "#152E22", // Verde Floresta
];

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function CategoriesTab({ onDelete }: { onDelete: (id: number, name: string) => void }) {
  const query = useCategories();
  const save = useSaveResource("categories");
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catType, setCatType] = useState<CategoryType>("expense");
  const [catColor, setCatColor] = useState("#236344");

  const openCreateCategory = () => {
    setEditingCategory(null);
    setCatName("");
    setCatType("expense");
    setCatColor("#236344");
    setIsCategoryModalOpen(true);
  };

  const openEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatType(cat.type);
    setCatColor(cat.color || "#236344");
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = catName.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      toast.error("O nome da categoria deve ter entre 2 e 80 caracteres.");
      return;
    }
    if (catColor && !HEX_COLOR_PATTERN.test(catColor)) {
      toast.error("A cor deve ser um código hexadecimal de 6 dígitos (ex: #236344).");
      return;
    }
    const colorInUse = query.data?.find(
      (category) =>
        category.id !== editingCategory?.id &&
        category.color?.toLowerCase() === catColor.toLowerCase(),
    );
    if (colorInUse) {
      toast.error(`A cor já está sendo usada pela categoria "${colorInUse.name}".`);
      return;
    }
    if (
      editingCategory?.color?.toLowerCase() !== catColor.toLowerCase() &&
      SYSTEM_CATEGORY_COLORS.some((color) => color.toLowerCase() === catColor.toLowerCase())
    ) {
      toast.error("Essa cor é reservada para o uso automático do sistema.");
      return;
    }

    try {
      await save.mutateAsync({ id: editingCategory?.id, data: { name: cleanName, type: catType, color: catColor } });
      toast.success(editingCategory ? "Categoria atualizada com sucesso!" : "Categoria criada com sucesso!");
      setIsCategoryModalOpen(false);
    } catch (error) {
      const msg = isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(msg || "Erro ao salvar categoria.");
    }
  };

  if (!query.data || query.isError) return <FinancialRequestStatus queries={[query]} />;
  const categories = query.data;

  return (
    <>
      <div className="space-y-6">
        <Card padding="md">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-[#1b2920]">
                Categorias Customizadas
              </h3>
              <p className="text-xs text-[#64756a] mt-0.5">
                Além das categorias padrão do sistema (como Alimentação, Moradia e Salário), 
                você pode criar categorias próprias com cores personalizadas.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={openCreateCategory}
            >
              Nova Categoria
            </Button>
          </div>
        </Card>

        {categories.length === 0 ? (
          <Card padding="lg" className="text-center py-12">
            <div className="w-12 h-12 rounded-2xl bg-[#f4efe6] text-[#b86214] flex items-center justify-center mx-auto mb-3 border border-[#ded7cb]">
              <Tags className="w-6 h-6" />
            </div>
            <h4 className="text-base font-bold text-[#1b2920]">
              Nenhuma categoria customizada cadastrada
            </h4>
            <p className="text-xs text-[#64756a] max-w-sm mx-auto mt-1 mb-4">
              Crie categorias sob medida para organizar suas receitas e despesas com maior precisão.
            </p>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-3.5 h-3.5" />}
              onClick={openCreateCategory}
            >
              Cadastrar Categoria
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {categories.map((cat) => (
              <Card
                key={cat.id}
                padding="md"
                className="space-y-3 hover:border-[#236344]/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-4 h-4 rounded-full flex-shrink-0 shadow-sm border border-black/10"
                      style={{ backgroundColor: cat.color || "#236344" }}
                    />
                    <div>
                      <h4 className="text-sm font-bold text-[#1b2920] tracking-tight">
                        {cat.name}
                      </h4>
                      <span className="text-[11px] font-mono text-[#8a9990]">
                        {cat.color || "#236344"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditCategory(cat)}
                      className="p-1.5 rounded-lg text-[#64756a] hover:text-[#236344] hover:bg-[#eef7f2] transition-colors"
                      title="Editar Categoria"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDelete(cat.id, cat.name)
                      }
                      className="p-1.5 rounded-lg text-[#64756a] hover:text-[#b33a3a] hover:bg-[#fdf4f4] transition-colors"
                      title="Excluir Categoria"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#ede7dc] pt-2.5">
                  <Badge
                    variant={
                      cat.type === "income"
                        ? "income"
                        : cat.type === "expense"
                        ? "expense"
                        : "neutral"
                    }
                    size="sm"
                  >
                    {cat.type === "income"
                      ? "Receita"
                      : cat.type === "expense"
                      ? "Despesa"
                      : "Receita e Despesa"}
                  </Badge>

                  <span className="text-[11px] text-[#8a9990]">
                    ID #{cat.id}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-[#ffffff] rounded-2xl border border-[#ded7cb] shadow-xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#ede7dc] pb-3">
              <div className="flex items-center gap-2">
                <Tags className="w-5 h-5 text-[#236344]" />
                <h3 className="text-base font-bold text-[#1b2920]">
                  {editingCategory ? "Editar Categoria" : "Nova Categoria"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="text-[#8a9990] hover:text-[#1b2920] p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Nome da Categoria
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Ex: Cursos Online, Manutenção do Carro..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-sm text-[#1b2920] focus:outline-none focus:border-[#236344] focus:ring-1 focus:ring-[#236344]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Tipo de Aplicação
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["expense", "income", "both"] as CategoryType[]).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setCatType(type)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                        catType === type
                          ? "bg-[#152e22] text-[#fbf9f4] border-[#152e22]"
                          : "bg-[#fbf9f4] text-[#64756a] border-[#ded7cb] hover:bg-[#f4efe6]"
                      }`}
                    >
                      {type === "expense"
                        ? "Despesa"
                        : type === "income"
                        ? "Receita"
                        : "Ambas"}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#4a5850] uppercase tracking-wider mb-1.5">
                  Cor da Categoria
                </label>
                <div className="grid grid-cols-6 gap-2 mb-3">
                  {PRESET_COLORS.map((color) => (
                    (() => {
                      const usedBy = categories.find(
                        (category) =>
                          category.id !== editingCategory?.id &&
                          category.color?.toLowerCase() === color.toLowerCase(),
                      );
                      const isSystemColor =
                        editingCategory?.color?.toLowerCase() !== color.toLowerCase() &&
                        SYSTEM_CATEGORY_COLORS.some(
                          (systemColor) => systemColor.toLowerCase() === color.toLowerCase(),
                        );
                      return (
                        <button
                          key={color}
                          type="button"
                          disabled={Boolean(usedBy) || isSystemColor}
                          onClick={() => setCatColor(color)}
                          title={
                            usedBy
                              ? `Já usada por ${usedBy.name}`
                              : isSystemColor
                                ? "Usada automaticamente pelo sistema"
                                : "Cor disponível"
                          }
                          className={`relative h-8 rounded-xl transition-transform flex items-center justify-center border ${
                            catColor.toLowerCase() === color.toLowerCase()
                              ? "ring-2 ring-[#236344] scale-105 border-white"
                              : usedBy || isSystemColor
                                ? "border-black/10 opacity-45 cursor-not-allowed"
                                : "border-black/10 hover:scale-105"
                          }`}
                          style={{ backgroundColor: color }}
                        >
                          {catColor.toLowerCase() === color.toLowerCase() && (
                            <Check className="w-4 h-4 text-white drop-shadow" />
                          )}
                          {(usedBy || isSystemColor) && (
                            <span className="absolute inset-0 rounded-xl bg-black/20" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })()
                  ))}
                </div>

                {(categories.some((category) => category.color) || SYSTEM_CATEGORY_COLORS.length > 0) && (
                  <div className="mb-3 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64756a] mb-2">
                      Cores já usadas ou reservadas
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {SYSTEM_CATEGORY_COLORS.map((color) => (
                        <span
                          key={`system-${color}`}
                          title={`${color} - usada automaticamente pelo sistema`}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#ded7cb] bg-white px-2 py-1 text-[10px] font-semibold text-[#4a5850]"
                        >
                          <span
                            className="h-3 w-3 rounded-full border border-black/10"
                            style={{ backgroundColor: color }}
                          />
                          Sistema
                        </span>
                      ))}
                      {categories
                        .filter((category) => category.color)
                        .map((category) => (
                          <span
                            key={category.id}
                            title={`${category.name}: ${category.color}`}
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#ded7cb] bg-white px-2 py-1 text-[10px] font-semibold text-[#4a5850]"
                          >
                            <span
                              className="h-3 w-3 rounded-full border border-black/10"
                              style={{ backgroundColor: category.color || "#236344" }}
                            />
                            {category.name}
                          </span>
                        ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div
                    className="w-8 h-8 rounded-xl border border-black/10 flex-shrink-0"
                    style={{ backgroundColor: catColor }}
                  />
                  <input
                    type="color"
                    value={HEX_COLOR_PATTERN.test(catColor) ? catColor : "#236344"}
                    onChange={(e) => setCatColor(e.target.value.toUpperCase())}
                    title="Escolher qualquer cor"
                    aria-label="Escolher qualquer cor"
                    className="h-8 w-10 cursor-pointer rounded-lg border border-[#ded7cb] bg-white p-0.5"
                  />
                  <input
                    type="text"
                    value={catColor}
                    onChange={(e) => {
                      let val = e.target.value.trim();
                      if (!val.startsWith("#")) val = "#" + val;
                      setCatColor(val.slice(0, 7));
                    }}
                    placeholder="#236344"
                    maxLength={7}
                    className="w-full px-3 py-2 rounded-xl border border-[#ded7cb] bg-[#fbf9f4] text-xs font-mono uppercase text-[#1b2920] focus:outline-none focus:border-[#236344]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#ede7dc]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsCategoryModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  isLoading={save.isPending}
                  variant="primary"
                  leftIcon={<Check className="w-4 h-4" />}
                >
                  {editingCategory ? "Atualizar" : "Salvar Categoria"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
