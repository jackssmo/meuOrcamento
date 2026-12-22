import { useState } from "react";
import { api } from "../../services/api";
import { formatCurrency as brl, formatDate as date, toCents } from "../../utils/formatters";
import { billForPurchase } from "../../utils/financialCycle";
import { computePlan, simulate, sum, type Entry } from "../../utils/personal";
import { AddItem, Manage, Payment, type Common } from "./PersonalForms";

export function CreditPlan({ tab, common, balance }: { tab: string; common: Common; balance: number }) {
  const { cards, accounts, run, data } = common;
  const { entries, today, items } = data;
  const [pix, include] = useState(false);
  const [price, setPrice] = useState("");
  const [n, count] = useState("12");
  const [rate, interest] = useState("0");
  const [down, entry] = useState("0");
  const [day, change] = useState(today);
  const [cardName, choose] = useState("");
  const [filter, search] = useState("");
  const [release, lower] = useState<Record<string, number>>({});
  const [salary, bySalary] = useState(true);
  const plan = computePlan(data, balance, pix, salary && (tab === "simular" || tab === "futuro"));
  const card = cards.find((c) => c.name === cardName);
  const sim = tab === "simular" ? simulate(+price, +down, +n, +rate, day, card) : null;
  const debts = items.filter((i) => i.kind === "debt");
  const groups = new Map<string, Entry[]>();
  for (const t of entries)
    if (
      t.type === "expense" &&
      t.installment_group_id &&
      (t.installments > 1 || debts.some((d) => d.id === t.installment_group_id))
    ) {
      const key = t.installment_group_id;
      const group = groups.get(key) ?? [];
      group.push(t);
      groups.set(key, group);
    }
  function line(t: Entry) {
    return (
      <div className="pf-row" key={t.id}>
        <span>
          {t.description} · {date(t.date)}
          <small>
            {t.installments > 1 ? t.installment_number + "/" + t.installments + " · " : ""}
            {brl(t.amount)} · {t.is_paid ? "Paga" : "Pendente"}
          </small>
        </span>
        {(!t.is_paid || t.card) && <Payment entry={t} accounts={accounts} run={run} />}
      </div>
    );
  }
  if (tab === "dividas" || tab === "parcelas") {
    const contracts = tab === "dividas";
    const list = contracts
      ? debts.map((d) => [d.id, groups.get(d.id) ?? []] as const)
      : [...groups].filter(([key]) => !debts.some((d) => d.id === key));
    return (
      <>
        {contracts && <AddItem {...common} kinds={["debt"]} />}
        <section className="pf-panel">
          <h2>{contracts ? "Dívidas e financiamentos" : "Compras parceladas"}</h2>
          <p>
            {list.length} grupos ·{" "}
            {brl(list.reduce((v, [, rows]) => v + sum(rows.filter((t) => !t.is_paid)), 0) / 100)} em prestações
            pendentes
          </p>
          {!list.length && (
            <p>
              {contracts
                ? "Cadastre o contrato e a primeira data de vencimento."
                : "As compras cadastradas em parcelas aparecerão aqui."}
            </p>
          )}
          {list.map(([key, rows]) => {
            const contract = debts.find((d) => d.id === key),
              d = contract?.details;
            const pending = rows.filter((t) => !t.is_paid);
            const end = pending.at(-1);
            const total = d?.count ?? rows[0]?.installments ?? 1;
            const paid = (d?.paid ?? 0) + rows.filter((t) => t.is_paid).length;
            return (
              <details className="pf-group" key={key}>
                <summary>
                  {contract?.name ?? rows[0]?.description} · {paid}/{total} pagas · {brl(sum(pending) / 100)} em
                  aberto
                </summary>
                <progress value={paid} max={total} />
                <p>
                  {rows[0]?.card}{" "}
                  {end
                    ? "Último vencimento em " + date(end.due ?? end.date) + " · Libera " + brl(end.amount)
                    : "Sem parcelas abertas"}
                </p>
                {contract && d && (
                  <>
                    <p>
                      Financiado {brl(d.principal ?? 0)} · Entrada {brl(d.down ?? 0)} · Taxa {d.rate ?? "—"}%
                      a.m. · Quitação informada {d.balance == null ? "—" : brl(d.balance)}
                    </p>
                    <p>
                      Pagamentos registrados e iniciais{" "}
                      {brl(
                        (sum(rows.filter((t) => t.is_paid)) +
                          sum(entries.filter((t) => t.payment_group === key && t.is_paid)) +
                          (d.paid ?? 0) * toCents(contract.amount)) /
                          100,
                      )}{" "}
                      · Custo previsto acima do principal {brl(total * contract.amount - (d.principal ?? 0))}
                    </p>
                    {d.balance != null && (
                      <p>
                        Diferença entre prestações pendentes e quitação informada{" "}
                        {brl(sum(pending) / 100 - d.balance)}. Atualize a cotação após amortizar.
                      </p>
                    )}
                    <label>
                      Simular amortização do saldo informado (R$)
                      <input
                        type="number"
                        min={0}
                        step=".01"
                        value={release[key] ?? 0}
                        onChange={(e) => lower({ ...release, [key]: +e.target.value })}
                      />
                    </label>
                    {d.balance != null && (
                      <p>
                        Saldo após abatimento direto {brl(Math.max(0, d.balance - (release[key] ?? 0)))}. Prazos
                        e juros dependem do contrato.
                      </p>
                    )}
                    <Manage item={contract} run={run} today={today} />
                  </>
                )}
                {entries.filter((t) => t.payment_group === key).map(line)}
                {rows.map(line)}
              </details>
            );
          })}
        </section>
        <section className="pf-panel">
          <h2>Parcelas por mês</h2>
          {plan.months.map((m) => (
            <div className="pf-row" key={m.month}>
              <span>{date(m.month).slice(3)}</span>
              <b>
                {brl(
                  list.reduce(
                    (v, [, rows]) =>
                      v +
                      sum(rows.filter((t) => !t.is_paid && (t.due ?? t.date).startsWith(m.month.slice(0, 7)))),
                    0,
                  ) / 100,
                )}
              </b>
            </div>
          ))}
        </section>
      </>
    );
  }
  if (tab === "cartoes") {
    return (
      <>
        <section className="pf-panel">
          <h2>Crédito disponível</h2>
          <p>
            Limite total {brl(cards.reduce((a, c) => a + Number(c.temporary_limit ?? c.credit_limit), 0))} ·
            Utilizado {brl(cards.reduce((a, c) => a + Number(c.used_limit ?? 0), 0))}
          </p>
          <AddItem {...common} kinds={["limit"]} />
          {items
            .filter((i) => i.kind === "limit")
            .map((i) => (
              <div key={i.id}>
                {i.details.card} · {brl(i.amount)} · {date(i.start_date)} a {date(i.details.end!)}
                <Manage item={i} today={today} run={run} />
              </div>
            ))}
          <label>
            Simular data da compra
            <input type="date" value={day} onChange={(e) => change(e.target.value)} />
          </label>
          {cards.map((c) => {
            const due = billForPurchase(c, day);
            const all = entries.filter((t) => t.card === c.name);
            const open = all.filter((t) => !t.is_paid);
            const nextClose =
              day && c.closing_day
                ? new Date(
                    Date.UTC(
                      Number(day.slice(0, 4)),
                      Number(day.slice(5, 7)) - 1 + Number(Number(day.slice(-2)) > c.closing_day),
                      1,
                    ),
                  )
                : null;
            const best =
              nextClose && c.closing_day
                ? new Date(
                    Date.UTC(
                      nextClose.getUTCFullYear(),
                      nextClose.getUTCMonth(),
                      Math.min(
                        new Date(
                          Date.UTC(nextClose.getUTCFullYear(), nextClose.getUTCMonth() + 1, 0),
                        ).getUTCDate(),
                        c.closing_day,
                      ) + 1,
                    ),
                  )
                    .toISOString()
                    .slice(0, 10)
                : null;
            return (
              <details key={c.id} className="pf-group">
                <summary>
                  {c.name} · {brl(c.available_limit ?? c.credit_limit - sum(open) / 100)} livres
                </summary>
                <p>
                  Limite {brl(Number(c.temporary_limit ?? c.credit_limit))} · Usado{" "}
                  {brl(c.used_limit ?? sum(open) / 100)} ·{" "}
                  {due ? "Compra vence em " + date(due) : "Configure o fechamento e vencimento"}
                </p>
                {best && <p>Primeiro dia após o próximo fechamento · {date(best)}.</p>}
                <h3>Faturas em aberto</h3>
                {[...new Set(open.map((t) => t.due ?? t.date))].sort().map((day) => (
                  <details key={day}>
                    <summary>
                      {date(day)} · {brl(sum(open.filter((t) => (t.due ?? t.date) === day)) / 100)}
                    </summary>
                    {open.filter((t) => (t.due ?? t.date) === day).map(line)}
                  </details>
                ))}
                <details>
                  <summary>Histórico de compras pagas e estornos</summary>
                  {all
                    .filter((t) => t.is_paid)
                    .reverse()
                    .map(line)}
                </details>
              </details>
            );
          })}
        </section>
        <section className="pf-panel">
          <h2>Faturas consolidadas</h2>
          {plan.months.map((m) => (
            <div className="pf-row" key={m.month}>
              <span>{date(m.month).slice(3)}</span>
              <b>
                {brl(
                  sum(
                    entries.filter(
                      (t) => t.card && !t.is_paid && (t.due ?? t.date).startsWith(m.month.slice(0, 7)),
                    ),
                  ) / 100,
                )}
              </b>
            </div>
          ))}
        </section>
      </>
    );
  }
  return (
    <>
      {tab === "simular" && (
        <section className="pf-panel">
          <h2>Simular compra</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!sim || !confirm("Registrar a compra no extrato?")) return;
              const f = new FormData(e.currentTarget);
              const ok = await run(() =>
                api.post("/transactions", {
                  description: f.get("description"),
                  type: "expense",
                  category: f.get("category"),
                  amount: sim.total / 100,
                  date: day,
                  card: card?.name ?? null,
                  installments: Number(n),
                  is_paid: false,
                }),
              );
              if (ok) setPrice("");
            }}
          >
            <label>
              Preço à vista (R$)
              <input
                value={price}
                type="number"
                min=".01"
                step=".01"
                required
                onChange={(e) => setPrice(e.target.value)}
              />
            </label>
            <label>
              Data da compra
              <input value={day} type="date" required onChange={(e) => change(e.target.value)} />
            </label>
            <label>
              Entrada à vista (R$)
              <input value={down} min={0} type="number" step=".01" onChange={(e) => entry(e.target.value)} />
            </label>
            <label>
              Parcelas
              <input
                value={n}
                type="number"
                min={1}
                max={60}
                required
                onChange={(e) => count(e.target.value)}
              />
            </label>
            <label>
              Juros mensais (%)
              <input
                value={rate}
                type="number"
                min="0"
                max="100"
                step=".001"
                onChange={(e) => interest(e.target.value)}
              />
            </label>
            <label>
              Cartão
              <select value={cardName} onChange={(e) => choose(e.target.value)}>
                <option value="">Sem cartão</option>
                {cards.map((c) => (
                  <option key={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            {sim ? (
              <>
                <p>
                  {n}× a partir de {brl(sim.parts.at(-1)!.cents / 100)} · Total{" "}
                  {brl(sim.total / 100 + Number(down))} · Juros {brl(sim.interest / 100)} · Primeiro vencimento{" "}
                  {date(sim.parts[0].due)}
                </p>
                {card && (
                  <p>
                    Limite após a compra {brl((card.available_limit ?? card.credit_limit) - sim.total / 100)}
                  </p>
                )}
                <details>
                  <summary>Ver todas as parcelas</summary>
                  {sim.parts.map((part, i) => (
                    <div key={i}>
                      {date(part.due)} · {brl(part.cents / 100)}
                    </div>
                  ))}
                </details>
                <details>
                  <summary>Converter em lançamento</summary>
                  <label>
                    Descrição
                    <input name="description" required minLength={2} maxLength={200} />
                  </label>
                  <label>
                    Categoria
                    <input name="category" required defaultValue="compras" maxLength={80} />
                  </label>
                  <p>Somente a parte financiada será registrada. Lance a entrada à parte.</p>
                  <button type="submit" className="pf-primary">
                    Registrar parcelas
                  </button>
                </details>
              </>
            ) : (
              <p>Informe um preço maior que a entrada e de 1 a 60 parcelas.</p>
            )}
          </form>
        </section>
      )}
      <section className="pf-panel">
        <h2>Compromissos por mês</h2>
        <label className="pf-check">
          <input type="checkbox" checked={salary} onChange={(e) => bySalary(e.target.checked)} /> Agrupar entre
          salários
        </label>
        <p>
          {plan.useSalary
            ? "Cada ciclo começa no salário indicado."
            : salary
              ? "Exibindo meses civis até haver 13 datas de salário a partir do ciclo atual."
              : "Por mês civil."}{" "}
          Faturas pendentes entram pelo vencimento. Atrasos entram no mês atual. As demais despesas usam a data
          do lançamento.
        </p>
        <label className="pf-check">
          <input type="checkbox" checked={pix} onChange={(e) => include(e.target.checked)} /> Incluir PIX
          previsto
        </label>
        <label>
          Filtrar mês
          <input type="month" value={filter} onChange={(e) => search(e.target.value)} />
        </label>
        {plan.months
          .filter((m) => m.month.startsWith(filter))
          .map((m) => {
            const inPeriod = (value: string) => value >= m.month && value < m.end;
            const extra = sim
              ? sim.parts.filter((p) => inPeriod(p.due)).reduce((v, p) => v + p.cents, 0) +
                (inPeriod(day) ? toCents(down) : 0)
              : 0;
            const pct = m.income ? Math.round((100 * (m.spent + extra)) / m.income) : null;
            return (
              <div className="pf-group" key={m.month}>
                <div className="pf-row">
                  <b>
                    {plan.useSalary ? date(m.month) : date(m.month).slice(3)} ·{" "}
                    {pct === null ? "Sem receita" : pct + "%"}
                  </b>
                  <b className={m.left - extra < 0 ? "pf-negative" : ""}>
                    {brl((m.left - extra) / 100)} livres
                  </b>
                </div>
                <progress max="100" value={Math.min(100, pct ?? 0)} />
                <small>
                  Entradas {brl(m.income / 100)} · Compromissos {brl(m.spent / 100)} · Parcelas incluídas{" "}
                  {brl(m.installments / 100)}
                </small>
                {sim && (
                  <small>
                    Antes {brl(m.left / 100)} · Impacto {brl(extra / 100)} · Se pagar à vista{" "}
                    {brl(m.left / 100 - (inPeriod(day) ? +price : 0))}
                  </small>
                )}
              </div>
            );
          })}
        {sim && sim.parts.some((p) => p.due >= plan.months[11].end || p.due < plan.months[0].month) && (
          <p>Há parcelas fora dos 12 meses exibidos.</p>
        )}
      </section>
    </>
  );
}
