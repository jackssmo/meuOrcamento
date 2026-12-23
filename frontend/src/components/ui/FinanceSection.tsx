import { Pencil, Trash2, type LucideIcon } from "lucide-react";

type Metric = {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: "positive" | "negative" | "pending";
};

export function MetricStrip({ items }: { items: Metric[] }) {
  return (
    <dl className="metric-strip">
      {items.map(({ label, value, icon: Icon, tone }) => (
        <div key={label}>
          <dt><Icon size={15} aria-hidden="true" />{label}</dt>
          <dd className={tone}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RowActions({ name, edit, remove }: { name: string; edit: () => void; remove: () => void }) {
  return (
    <div className="row-actions">
      <button type="button" onClick={edit} aria-label={"Editar " + name} title="Editar"><Pencil size={15} /></button>
      <button type="button" onClick={remove} aria-label={"Excluir " + name} title="Excluir"><Trash2 size={15} /></button>
    </div>
  );
}
