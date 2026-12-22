import { useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import { api } from "../../services/api";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import { usePersonal } from "../../hooks/usePersonal";
import { computePlan } from "../../utils/personal";
import { formatCurrency, formatDate } from "../../utils/formatters";
import "./personalPanels.css";

export function PersonalPanels({
  panels,
  balance,
  device,
}: {
  panels: Record<string, ReactNode>;
  balance: number;
  device: string;
}) {
  const { user } = useAuth();
  const key = "personal-panels-" + user?.id + "-" + device;
  const { data } = usePersonal();
  const plan = data && computePlan(data, balance, false);
  const client = useQueryClient();
  const [privateMode, hide] = useState(false);
  const [busy, wait] = useState(false);
  const [favorites, mark] = useState<number[]>(() =>
    JSON.parse(localStorage.getItem(key + "-favorites") ?? "[]"),
  );
  const recent =
    data?.entries
      .filter(
        (t) =>
          t.type === "expense" &&
          !t.installment_group_id &&
          t.date <= data.today &&
          !t.payment_group &&
          !t.allocation,
      )
      .reverse() ?? [];
  const shortcuts = recent
    .filter((t) => favorites.includes(t.id))
    .concat(recent.filter((t) => !favorites.includes(t.id)).slice(0, 6));
  const blocks: Record<string, ReactNode> = {
    Disponível: plan && (
      <div className="pp-summary">
        <span>
          Até {formatDate(plan.until)} <b>{formatCurrency(plan.free / 100)}</b>
        </span>
        <span>
          Por dia <b>{formatCurrency(plan.daily / 100)}</b>
        </span>
        <Link to="/personal?area=futuro">Próximos salários →</Link>
      </div>
    ),
    "Repetir compra": !!shortcuts.length && (
      <details className="pp-repeat">
        <summary>Repetir compra ou favoritar</summary>
        {shortcuts.map((t) => (
          <div key={t.id}>
            <button
              aria-label={"Favoritar " + t.description}
              aria-pressed={favorites.includes(t.id)}
              onClick={() => {
                const updated = favorites.includes(t.id)
                  ? favorites.filter((v) => v !== t.id)
                  : [...favorites, t.id];
                mark(updated);
                localStorage.setItem(key + "-favorites", JSON.stringify(updated));
              }}
            >
              {favorites.includes(t.id) ? "★" : "☆"}
            </button>
            <span>
              {t.description}
              <small>
                {t.card ?? "Sem cartão"} · {formatCurrency(t.amount)}
              </small>
            </span>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  !data ||
                  !confirm(
                    "Registrar hoje " +
                      t.description +
                      " por " +
                      formatCurrency(t.amount) +
                      "? A categoria, o cartão e a conta serão mantidos. A despesa ficará " +
                      (t.card ? "pendente." : "paga."),
                  )
                )
                  return;
                wait(true);
                try {
                  await api.post("/transactions", {
                    type: t.type,
                    amount: t.amount,
                    category: t.category,
                    date: data.today,
                    description: t.description,
                    account_id: t.account_id,
                    card: t.card,
                    is_paid: !t.card,
                  });
                  await client.invalidateQueries();
                  toast.success("Compra registrada.");
                } catch {
                  toast.error("Confira os dados da compra e tente novamente.");
                } finally {
                  wait(false);
                }
              }}
            >
              Repetir
            </button>
          </div>
        ))}
      </details>
    ),
    ...panels,
  };
  const [saved, set] = useState<{ order: string[]; hidden: string[] }>(
    () => JSON.parse(localStorage.getItem(key) ?? "null") ?? { order: [], hidden: [] },
  );
  const names = [...new Set([...saved.order, ...Object.keys(blocks)])].filter((name) =>
    Object.hasOwn(blocks, name),
  );
  function update(order: string[], hidden: string[]) {
    set({ order, hidden });
    localStorage.setItem(key, JSON.stringify({ order, hidden }));
  }
  function move(i: number, step: number) {
    const copy = [...names];
    copy.splice(i + step, 0, ...copy.splice(i, 1));
    update(copy, saved.hidden);
  }
  return (
    <>
      <div className={"pp-actions" + (privateMode ? " pp-private" : "")}>
        <button aria-pressed={privateMode} onClick={() => hide(!privateMode)}>
          {privateMode ? "Mostrar valores" : "Ocultar valores"}
        </button>
        <Link to="/personal">Meu planejamento →</Link>
        <Link to="/personal?area=simular">Simulador</Link>
        <details>
          <summary>Personalizar painel</summary>
          {names.map((name, i) => (
            <div key={name}>
              <label>
                <input
                  type="checkbox"
                  checked={!saved.hidden.includes(name)}
                  onChange={(e) =>
                    update(
                      names,
                      e.target.checked ? saved.hidden.filter((x) => x !== name) : [...saved.hidden, name],
                    )
                  }
                />{" "}
                {name}
              </label>
              <button aria-label={"Subir " + name} disabled={!i} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button
                aria-label={"Descer " + name}
                disabled={i === names.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
            </div>
          ))}
          <button onClick={() => update([], [])}>Restaurar ordem</button>
        </details>
      </div>
      {names
        .filter((name) => !saved.hidden.includes(name))
        .map((name) => (
          <div key={name} className="contents">
            {blocks[name]}
          </div>
        ))}
    </>
  );
}
