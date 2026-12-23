import {
  LayoutDashboard, Banknote, Landmark, CreditCard, Calendar, ReceiptText, Calculator, TrendingUp,
  Split as SplitIcon, PiggyBank, PieChart, Database, ListChecks, Wallet, Repeat2,
} from "lucide-react";
import { MetricStrip } from "../components/ui/FinanceSection";
import { useAuth } from "../contexts/AuthContext";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { api } from "../services/api";
import { usePersonal } from "../hooks/usePersonal";
import { useAccounts, useCards, useSummary } from "../hooks/useFinancialQueries";
import { useFinancial } from "../hooks/useFinancial";
import { formatCurrency as brl, formatDate as date } from "../utils/formatters";
import { computePlan, sum, type Item } from "../utils/personal";
import { AddItem, Manage, Recovery, Split, type Run } from "../components/planning/PersonalForms";
import { CreditPlan } from "../components/planning/CreditPlan";
import "./personal.css";

const tabs = {
  visao: "Visão geral",
  renda: "Salário e PIX",
  contas: "Contas",
  cartoes: "Cartões",
  parcelas: "Parcelamentos",
  dividas: "Dívidas",
  simular: "Simulador",
  futuro: "Próximos salários",
  dividir: "Dividir compra",
  reservas: "Reservas",
  bens: "Patrimônio",
  backup: "Backup",
};
const tabIcons = {
  visao: LayoutDashboard, renda: Banknote, contas: Landmark, cartoes: CreditCard, parcelas: Calendar,
  dividas: ReceiptText, simular: Calculator, futuro: TrendingUp, dividir: SplitIcon, reservas: PiggyBank,
  bens: PieChart, backup: Database,
};
export default function Personal() {
  const { user } = useAuth();
  const [offline, toggleOffline] = useState(localStorage.getItem("offline-owner") === String(user?.id));
  const [params, setParams] = useSearchParams();
  const tab = params.get("area") ?? "visao";
  const { selectedMonth, selectedYear } = useFinancial();
  const personal = usePersonal(),
    accounts = useAccounts(),
    cards = useCards(),
    summary = useSummary(selectedMonth, selectedYear);
  const client = useQueryClient();
  const [busy, wait] = useState(false);
  const run: Run = async (action, message = "Alteração salva.") => {
    if (busy) return false;
    wait(true);
    try {
      await action();
      await client.invalidateQueries();
      toast.success(message);
      return true;
    } catch (e) {
      toast.error(
        (isAxiosError(e) && e.response?.data?.error) ||
          "Não foi possível concluir. Confira os dados e a conexão.",
      );
      return false;
    } finally {
      wait(false);
    }
  };
  const data = personal.data;
  if (!data || !accounts.data || !cards.data || !summary.data)
    return (
      <div className="pf-panel">
        <Link to="/dashboard">Voltar</Link>
        <p>
          {[personal, accounts, cards, summary].some((q) => q.isError)
            ? "Falha ao carregar. Confira a conexão e as migrações até 016."
            : "Carregando planejamento…"}
        </p>
      </div>
    );
  const common = { data, accounts: accounts.data, cards: cards.data, run };
  const { items, today, expected, entries } = data;
  const balance = summary.data.currentBalance;
  const plan = computePlan(data, balance, false);
  const now = plan.months[0];
  const monthsOverIncome = plan.months.filter((m) => m.left < 0).length;
  const recent = plan.history.filter((m) => m.spent || m.income);
  const average = recent.length ? recent.reduce((a, m) => a + m.spent, 0) / recent.length / 100 : 0;
  const byAccount = (id?: number | null) => common.accounts.find((a) => Number(a.id) === Number(id));
  const contracts = items.filter((i) => i.kind === "debt");
  const assets = sum(items.filter((i) => ["asset", "investment"].includes(i.kind))) / 100;
  const liabilities = contracts.reduce(
    (v, i) =>
      v +
      (i.details.balance ?? sum(entries.filter((t) => t.installment_group_id === i.id && !t.is_paid)) / 100),
    0,
  );
  const bills = sum(entries.filter((t) => t.card && !t.is_paid && (!t.is_fixed || t.date <= today))) / 100;
  const recurringSpend =
    sum(entries.filter((t) => t.type === "expense" && t.is_fixed && t.date.startsWith(today.slice(0, 7)))) /
    100;
  const cardLimit = common.cards.reduce((v, c) => v + Number(c.temporary_limit ?? c.credit_limit), 0);
  const cardUsage = common.cards.reduce((v, c) => v + Number(c.used_limit ?? 0), 0);
  const manage = (i: Item) => <Manage item={i} today={today} run={run} />;
  return (
    <div className="personal">
      <div className="pf-title">
        <Link to="/dashboard">← Visão geral</Link>
        <Link to="/transactions?tools=import"><ListChecks size={16} /> Conferir extrato</Link>
      </div>
      <nav aria-label="Planejamento pessoal">
        {Object.entries(tabs).map(([key, title]) => {
          const Icon = tabIcons[key as keyof typeof tabIcons];
          return <button key={key} aria-pressed={tab === key} onClick={() => setParams({ area: key })}>
            <Icon size={16} />{title}
          </button>;
        })}
      </nav>
      <fieldset className="pf-grid" key={tab} disabled={busy}>
        {tab === "visao" && (
          <>
            <div className="pf-wide">
              <MetricStrip items={[
                { label: "Entradas e salário previsto", value: brl(now.income / 100), icon: Banknote, tone: "positive" },
                { label: "Compromissos do mês civil", value: brl(now.spent / 100), icon: Wallet },
                { label: "Parcelas do mês", value: brl(now.installments / 100), icon: Repeat2 },
              ]} />
            </div>
            <section className="pf-panel">
              <h2>Saúde financeira</h2>
              <dl className="health-stats">
                <div><dt>Renda comprometida</dt><dd className={now.spent > now.income ? "negative" : ""}>{now.income ? Math.round(100 * now.spent / now.income) + "%" : "—"}</dd></div>
                <div><dt>Crédito utilizado</dt><dd className={cardUsage > cardLimit ? "negative" : ""}>{cardLimit ? Math.round(100 * cardUsage / cardLimit) + "%" : "—"}</dd></div>
                <div><dt>Despesas fixas</dt><dd>{brl(recurringSpend)}</dd></div>
                <div><dt>Média mensal · últimos 6 meses</dt><dd>{recent.length ? brl(average) : "—"}</dd></div>
              </dl>
              {recent.map((m) => (
                <div className="pf-row" key={m.month}>
                  <span>
                    {date(m.month).slice(3)} · gasto {brl(m.spent / 100)}
                  </span>
                  <b className={m.saving !== null && m.saving < 0 ? "negative" : ""}>{m.saving == null ? "Sem receita" : "Economia " + (100 * m.saving).toLocaleString("pt-BR", {maximumFractionDigits: 1}) + "%"}</b>
                </div>
              ))}
            </section>
            <section className="pf-panel pf-insights">
              <h2>Gastos e compromissos</h2>
              {average > 0 && (
                <p>
                  Os gastos cadastrados deste mês estão{" "}
                  {Math.abs((now.spent / 100 / average - 1) * 100).toFixed(1)}%{" "}
                  {now.spent / 100 > average ? "acima" : "abaixo"} da média.
                </p>
              )}
              {plan.months
                .slice(1)
                .filter((m, i) => m.installments < plan.months[i].installments)
                .slice(0, 4)
                .map((m) => (
                  <p key={m.month}>
                    Em {date(m.month).slice(3)}, as parcelas caem{" "}
                    {brl((plan.months[plan.months.indexOf(m) - 1].installments - m.installments) / 100)}.
                  </p>
                ))}
              <p>
                {monthsOverIncome === 0
                  ? "Os compromissos ficam dentro da renda cadastrada nos próximos 12 meses."
                  : `Os compromissos superam a renda cadastrada em ${monthsOverIncome} dos próximos 12 meses.`}
              </p>
              <Link to="?area=futuro">Ver projeção →</Link>
            </section>
            <section className="pf-panel pf-shortcuts">
              <h2>Acesso rápido</h2>
              <div className="pf-links">
                <Link to="?area=simular">Simular compra</Link>
                <Link to="?area=cartoes">Revisar cartões</Link>
                <Link to="/transactions?tools=rules">Criar regras</Link>
                <Link to="/transactions?tools=notices">Configurar alertas</Link>
                <Link to="/reports">Meus relatórios</Link>
                <Link to="/planning?tab=calendar">Calendário</Link>
              </div>
            </section>
          </>
        )}
        {tab === "renda" && (
          <>
            <div>
              <AddItem {...common} kinds={["salary", "pix", "holiday"]} />
              <section className="pf-panel">
                <h2>Calendário de recebimentos</h2>
                <p>
                  O salário é previsto no último dia de segunda a sexta, descontando os feriados que você
                  cadastrar. O PIX entra na previsão no fim da janela.
                </p>
                {items
                  .filter((i) => ["salary", "pix", "holiday"].includes(i.kind))
                  .map((i) => (
                    <div className="pf-group" key={i.id}>
                      <b>
                        {i.name} · {date(i.start_date)} {i.details.end && " até " + date(i.details.end)}
                      </b>
                      <p>
                        {i.kind !== "holiday" && brl(i.amount)} {byAccount(i.account_id)?.name}
                      </p>
                      {manage(i)}
                    </div>
                  ))}
              </section>
            </div>
            <section className="pf-panel">
              <h2>Confirmar recebimentos</h2>
              <p>Confirme apenas os valores que ainda não foram registrados no extrato.</p>
              {!expected.length && <p>Cadastre o salário ou PIX para iniciar.</p>}
              {expected.map((t) => (
                <details className="pf-group" key={t.id + t.month}>
                  <summary>
                    {t.description} · {t.kind === "pix" ? date(t.earliest) + " a " : ""}
                    {date(t.date)} · {brl(t.amount)} {t.date < today ? "· Verificar atraso" : ""}
                  </summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(
                        () =>
                          api.post("/financial/personal/receive", {
                            id: t.id,
                            month: t.month,
                            existing: Number(f.get("existing")) || null,
                            date: f.get("date"),
                            amount: Number(f.get("amount")),
                          }),
                        "Receita recebida.",
                      );
                    }}
                  >
                    <label>
                      Vincular receita do extrato
                      <select name="existing">
                        <option value="">Criar novo recebimento com os campos abaixo</option>
                        {entries
                          .filter(
                            (e) =>
                              e.type === "income" &&
                              !e.installment_group_id &&
                              !e.is_fixed &&
                              e.date <= today &&
                              Math.abs(Date.parse(e.date) - Date.parse(t.month)) < 45 * 86400000,
                          )
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.description} · {date(e.date)} · {brl(e.amount)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Data recebida
                      <input
                        type="date"
                        required
                        name="date"
                        max={today}
                        defaultValue={t.date > today ? today : t.date}
                      />
                    </label>
                    <label>
                      Valor recebido
                      <input
                        type="number"
                        required
                        name="amount"
                        step=".01"
                        min=".01"
                        defaultValue={t.amount}
                      />
                    </label>
                    <button>Confirmar recebimento</button>
                  </form>
                </details>
              ))}
              <h3>Histórico confirmado</h3>
              {entries
                .filter((t) => t.plan_month)
                .reverse()
                .map((t) => (
                  <p key={t.id}>
                    {date(t.date)} · {t.description} · {brl(t.amount)}
                  </p>
                ))}
            </section>
          </>
        )}
        {tab === "contas" && (
          <>
            <div>
              <section className="pf-panel">
                <h2>Contas padrão neste dispositivo</h2>
                {["expense", "income"].map((kind) => {
                  const key = "default-account-" + user?.id + "-" + kind;
                  return (
                    <label key={kind}>
                      {kind === "income" ? "Recebimentos" : "Pagamentos"}
                      <select
                        defaultValue={localStorage.getItem(key) ?? ""}
                        onChange={(e) => localStorage.setItem(key, e.target.value)}
                      >
                        <option value="">Sem conta padrão</option>
                        {common.accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
                <p>As contas serão sugeridas em novos lançamentos manuais.</p>
              </section>
              <AddItem {...common} kinds={["favorite", "check"]} />
            </div>
            <section className="pf-panel">
              <h2>Transferências e saldos</h2>
              {entries.some((t) => t.plan_month && t.date === today) && (
                <p>Recebimento confirmado hoje. Confira o saldo para transferir à conta de pagamentos.</p>
              )}
              <Link to="/settings?tab=accounts">Abrir contas e transferências</Link>
              {items
                .filter((i) => i.kind === "favorite" || i.kind === "check")
                .map((i) => {
                  const origin = byAccount(i.account_id),
                    target = byAccount(i.details.destination);
                  return (
                    <div className="pf-group" key={i.id}>
                      <h3>
                        {i.name} · {origin?.name}
                      </h3>
                      {i.kind === "check" ? (
                        <p>
                          Extrato em {date(i.start_date)} · {brl(i.amount)} · Diferença para o saldo atual{" "}
                          {brl((origin?.current_balance ?? 0) - i.amount)}
                        </p>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const amount = Number(new FormData(e.currentTarget).get("amount"));
                            if (confirm("Transferir " + brl(amount) + " para " + target?.name + " no sistema?"))
                              void run(() =>
                                api.post("/financial/transfers", {
                                  source_account_id: Number(i.account_id),
                                  destination_account_id: i.details.destination,
                                  amount,
                                  date: today,
                                  description: i.name,
                                }),
                              );
                          }}
                        >
                          <label>
                            Para {target?.name ?? "conta ausente"}
                            <input
                              type="number"
                              required
                              min=".01"
                              step=".01"
                              name="amount"
                              defaultValue={i.amount}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={(e) => {
                              const input = e.currentTarget.form?.querySelector("input");
                              if (input) input.value = String(Math.max(0, origin?.current_balance ?? 0));
                            }}
                          >
                            Usar saldo total
                          </button>
                          <button disabled={!target}>Registrar transferência</button>
                        </form>
                      )}
                      {manage(i)}
                    </div>
                  );
                })}
            </section>
          </>
        )}
        {["dividas", "futuro", "simular", "parcelas", "cartoes"].includes(tab) && (
          <CreditPlan tab={tab} common={common} balance={balance} />
        )}
        {tab === "dividir" && <Split {...common} />}
        {tab === "reservas" && (
          <>
            <div>
              <AddItem {...common} kinds={["reserve", "envelope"]} />
              <section className="pf-panel">
                <h2>Reserva de emergência</h2>
                <p>
                  Seis meses de gastos médios registrados equivalem a {brl(average * 6)}. Ajuste sua meta às
                  despesas essenciais.
                </p>
                <p>As metas acompanham o saldo integral da conta escolhida e não aumentam o patrimônio.</p>
              </section>
            </div>
            <section className="pf-panel">
              <h2>Metas automáticas e envelopes</h2>
              <p>
                {brl(plan.held / 100)} reservados · {brl(balance - plan.held / 100)} fora dos envelopes, antes
                dos compromissos. Os envelopes separam valores manualmente, sem movimentar contas.
              </p>
              {items
                .filter((i) => i.kind === "reserve" || i.kind === "envelope")
                .map((i) => {
                  const a = byAccount(i.account_id);
                  return (
                    <div className="pf-group" key={i.id}>
                      <b>
                        {i.name} · {brl(i.amount)}
                      </b>
                      {a && (
                        <>
                          <progress value={Math.max(0, a.current_balance)} max={i.amount || 1} />
                          <p>
                            {a.name} · {brl(a.current_balance)} · Faltam{" "}
                            {brl(Math.max(0, i.amount - a.current_balance))}
                          </p>
                          {average > 0 && (
                            <p>Cobre {(a.current_balance / average).toFixed(1)} mês(es) de gastos médios</p>
                          )}
                        </>
                      )}
                      {manage(i)}
                    </div>
                  );
                })}
            </section>
          </>
        )}
        {tab === "bens" && (
          <>
            <div>
              <AddItem {...common} kinds={["asset", "investment"]} />
              <section className="pf-panel">
                <h2>Patrimônio estimado</h2>
                <strong>{brl(balance + assets - liabilities - bills)}</strong>
                <p>
                  Saldo {brl(balance)} + bens e investimentos {brl(assets)} − dívidas {brl(liabilities)} −
                  cartões {brl(bills)}.
                </p>
                <p>
                  Não repita valores já incluídos em contas. Sem cotação de quitação usamos a soma das
                  prestações em aberto.
                </p>
              </section>
            </div>
            <section className="pf-panel">
              <h2>Bens e investimentos</h2>
              {items
                .filter((i) => i.kind === "asset" || i.kind === "investment")
                .map((i) => (
                  <div className="pf-group" key={i.id}>
                    <b>
                      {i.name} · {brl(i.amount)}
                    </b>
                    {!!i.details.principal && (
                      <p>
                        Aplicado {brl(i.details.principal)} · Variação {brl(i.amount - i.details.principal)} (
                        {((i.amount / i.details.principal - 1) * 100).toFixed(2)}%)
                      </p>
                    )}
                    {manage(i)}
                  </div>
                ))}
            </section>
          </>
        )}
        {tab === "backup" && (
          <>
            <Recovery run={run} />
            <section className="pf-panel">
              <h2>Rascunhos offline</h2>
              <p>
                No aplicativo de produção, abra a página mesmo sem rede. Os rascunhos ficam sem criptografia
                neste navegador. Revise no extrato ao voltar. Ative apenas em dispositivo pessoal.
              </p>
              <label className="pf-check">
                <input
                  type="checkbox"
                  checked={offline}
                  onChange={(e) => {
                    toggleOffline(e.target.checked);
                    if (e.target.checked) localStorage.setItem("offline-owner", String(user?.id));
                    else localStorage.removeItem("offline-owner");
                  }}
                />
                Permitir registro offline
              </label>
              {offline && <a href="/offline.html">Abrir rascunhos</a>}
            </section>
          </>
        )}
      </fieldset>
    </div>
  );
}
