import { useState } from "react";
import { api } from "../../services/api";
import { formatCurrency as brl, formatDate as date, toCents } from "../../utils/formatters";
import type { Account, CardItem } from "../../types/models";
import type { Entry, Item, Kind, Personal } from "../../utils/personal";
import { useSnapshots } from "../../hooks/usePersonal";

const names: Record<Kind, string> = {
  limit: "Limite temporário",
  salary: "Salário",
  pix: "PIX mensal",
  holiday: "Feriado bancário",
  debt: "Financiamento ou empréstimo",
  asset: "Bem",
  investment: "Investimento",
  reserve: "Meta por saldo",
  envelope: "Envelope",
  check: "Conferência de saldo",
  favorite: "Transferência favorita",
};
export type Run = (action: () => Promise<unknown>, message?: string) => Promise<boolean>;
export type Common = { data: Personal; accounts: Account[]; cards: CardItem[]; run: Run };
export function Accounts({
  accounts,
  required = false,
  initial,
}: {
  accounts: Account[];
  required?: boolean;
  initial?: number | null;
}) {
  return (
    <label>
      Conta
      <select name="account" required={required} defaultValue={initial ?? ""}>
        <option value="">{required ? "Escolha uma conta" : "Sem vínculo"}</option>
        {accounts.map((a) => (
          <option value={a.id} key={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function AddItem({ kinds, data, accounts, cards, run }: Common & { kinds: Kind[] }) {
  const [kind, set] = useState(kinds[0]);
  const debt = kind === "debt";
  const income = kind === "pix" || kind === "salary";
  const usesAccount = income || debt || ["check", "favorite", "reserve"].includes(kind);
  return (
    <details className="pf-panel">
      <summary>+ Cadastrar {names[kind].toLowerCase()}</summary>
      <form
        key={kind}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form),
            val = (key: string) => String(f.get(key) ?? "");
          const details: Record<string, number | string> = {};
          for (const key of ["count", "paid", "principal", "rate", "down", "last", "balance", "destination"])
            if (val(key)) details[key] = Number(val(key));
          if (val("card")) details.card = val("card");
          if (val("end")) details.end = val("end");
          const ok = await run(() =>
            api.post("/financial/personal", {
              kind,
              name: val("name") || names[kind],
              account_id: Number(val("account")) || null,
              amount: Number(val("amount")),
              start_date: val("date") || data.today,
              details,
            }),
          );
          if (ok) {
            form.reset();
            form.closest("details")?.removeAttribute("open");
          }
        }}
      >
        {kinds.length > 1 && (
          <label>
            Tipo
            <select value={kind} onChange={(e) => set(e.target.value as Kind)}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {names[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Nome
          <input required maxLength={120} name="name" defaultValue={income ? names[kind] : ""} />
        </label>
        {kind === "limit" && (
          <>
            <label>
              Cartão
              <select name="card" required>
                {cards.map((c) => (
                  <option key={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
            <label>
              Início
              <input type="date" required defaultValue={data.today} name="date" />
            </label>
            <label>
              Fim do limite temporário
              <input type="date" required name="end" />
            </label>
          </>
        )}
        {(income || debt || kind === "holiday") && (
          <label>
            {debt
              ? "Vencimento da primeira parcela"
              : kind === "pix"
                ? "Início da primeira janela"
                : kind === "salary"
                  ? "Primeiro mês de referência"
                  : "Dia sem expediente"}
            <input
              required
              type="date"
              name="date"
              defaultValue={kind === "pix" ? data.today.slice(0, 8) + "01" : data.today}
            />
          </label>
        )}
        {kind !== "holiday" && (
          <label>
            {debt
              ? "Prestação mensal"
              : kind === "reserve"
                ? "Meta desejada"
                : kind === "check"
                  ? "Saldo do extrato"
                  : kind === "investment" || kind === "asset"
                    ? "Valor atual"
                    : "Valor"}{" "}
            (R$)
            <input required type="number" step=".01" min={kind === "check" ? 0 : 0.01} name="amount" />
          </label>
        )}
        {usesAccount && (
          <Accounts accounts={accounts} required={["favorite", "check", "reserve"].includes(kind)} />
        )}
        {kind === "favorite" && (
          <label>
            Destino
            <select name="destination" required>
              <option value="">Selecionar</option>
              {accounts.map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {kind === "pix" && (
          <label>
            Último dia previsto de cada mês
            <input type="number" name="last" min={1} max={31} required defaultValue={10} />
          </label>
        )}
        {income && (
          <>
            <label>
              Último mês (opcional)
              <input type="date" name="end" />
            </label>
            <p>
              Previsões dependem de confirmação. Confira se já existe uma receita recorrente para evitar
              duplicidade.
            </p>
          </>
        )}
        {kind === "investment" && (
          <label>
            Total investido (R$)
            <input type="number" required min=".01" step=".01" name="principal" />
          </label>
        )}
        {debt && (
          <>
            <label>
              Valor financiado (R$)
              <input type="number" min=".01" step=".01" required name="principal" />
            </label>
            <label>
              Entrada já paga (R$)
              <input type="number" min="0" step=".01" name="down" />
            </label>
            <label>
              Juros mensais (%)
              <input type="number" min="0" max="100" step=".0001" name="rate" />
            </label>
            <label>
              Total de parcelas
              <input type="number" name="count" required min="1" max="600" />
            </label>
            <label>
              Já pagas
              <input type="number" name="paid" required defaultValue="0" min="0" />
            </label>
            <label>
              Saldo para quitação informado pelo banco (R$)
              <input type="number" name="balance" min="0" step=".01" />
            </label>
            <p>
              Serão criadas apenas as prestações restantes, com valor fixo. Não inclua novamente parcelas que já
              estão no extrato.
            </p>
          </>
        )}
        <button className="pf-primary">Salvar</button>
      </form>
    </details>
  );
}

export function Manage({ item, run, today }: { item: Item; run: Run; today: string }) {
  const income = ["salary", "pix"].includes(item.kind);
  const field = income ? "end" : item.kind === "debt" ? "balance" : "amount";
  const path = "/financial/personal/" + item.id;
  return (
    <details>
      <summary>Gerenciar</summary>
      {!["holiday", "favorite", "check", "limit"].includes(item.kind) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("value");
            void run(() => api.patch(path, { [field]: income ? value : Number(value) }));
          }}
        >
          <label>
            {income
              ? "Encerrar após este mês"
              : field === "balance"
                ? "Atualizar saldo para quitação"
                : "Atualizar valor"}
            <input
              name="value"
              required
              type={income ? "date" : "number"}
              min={income ? item.start_date : 0}
              step={income ? 1 : 0.01}
              defaultValue={income ? today : field === "balance" ? item.details.balance : item.amount}
            />
          </label>
          <button>Atualizar</button>
        </form>
      )}
      <button
        onClick={() => {
          if (
            confirm(
              item.kind === "debt"
                ? "Excluir o contrato e as prestações pendentes? As pagas serão preservadas."
                : "Excluir este cadastro?",
            )
          )
            void run(() => api.delete(path), "Cadastro excluído.");
        }}
      >
        Excluir
      </button>
    </details>
  );
}

export function Payment({ entry, run, accounts }: { entry: Entry; run: Run; accounts: Account[] }) {
  if (entry.matched_batch || entry.allocation)
    return <small>Confira o vínculo ou divisão antes de alterar.</small>;
  return (
    <details>
      <summary>{entry.is_paid ? "Estorno" : "Pagar ou antecipar"}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          if (!confirm("Confirmar a alteração desta parcela? O saldo e a previsão serão recalculados.")) return;
          void run(() =>
            api.post("/financial/personal/settle", {
              id: entry.id,
              mode: f.get("mode"),
              amount: Number(f.get("amount")),
              discount: Number(f.get("discount")),
              account: Number(f.get("account")) || null,
            }),
          );
        }}
      >
        <label>
          Operação
          <select name="mode">
            {!entry.is_paid && (
              <>
                <option value="payment">Pagamento parcial ou total</option>
                <option value="advance">Antecipar para hoje</option>
              </>
            )}
            {entry.card && <option value="refund">Abater estorno da compra</option>}
          </select>
        </label>
        <label>
          Valor (R$)
          <input
            name="amount"
            type="number"
            min=".01"
            step=".01"
            required
            max={entry.amount}
            defaultValue={entry.amount}
          />
        </label>
        {!entry.is_paid && (
          <>
            <label>
              Desconto (R$)
              <input name="discount" type="number" min="0" step=".01" defaultValue="0" />
            </label>
            <Accounts accounts={accounts} initial={entry.account_id} />
          </>
        )}
        <p>O estorno reduz o gasto original. Se for integral, a compra sai dos totais.</p>
        <button>Confirmar</button>
      </form>
    </details>
  );
}

export function Split({ data, run }: Common) {
  const [search, filter] = useState("");
  const [id, set] = useState("");
  const entries = data.entries.filter((t) => t.type === "expense").reverse();
  const row = entries.find((t) => String(t.id) === id);
  const [n, count] = useState(2);
  return (
    <section className="pf-panel">
      <h2>Dividir compra entre categorias</h2>
      <p>A compra continua única na fatura. O orçamento e os relatórios recebem os valores de cada parte.</p>
      <label>
        Buscar compra
        <input
          type="search"
          value={search}
          onChange={(e) => {
            filter(e.target.value);
            set("");
          }}
        />
      </label>
      <label>
        Lançamento
        <select
          value={id}
          onChange={(e) => {
            set(e.target.value);
            count(entries.find((t) => String(t.id) === e.target.value)?.allocation?.length ?? 2);
          }}
        >
          <option value="">Selecionar compra</option>
          {entries
            .filter((t) => t.description.toLowerCase().includes(search.toLowerCase()))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {date(t.date)} · {t.description} · {brl(t.amount)}
              </option>
            ))}
        </select>
      </label>
      {row && (
        <form
          key={id}
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const parts = Array.from({ length: n }, (_, i) => ({
              category: form.get("category" + i),
              amount: Number(form.get("amount" + i)),
            }));
            void run(() => api.put("/financial/personal/split/" + row.id, { parts }));
          }}
        >
          {Array.from({ length: n }, (_, i) => (
            <div className="pf-pair" key={i}>
              <label>
                Categoria {i + 1}
                <input
                  name={"category" + i}
                  required
                  maxLength={80}
                  list="cats"
                  defaultValue={row.allocation?.[i]?.category ?? (i ? "" : row.category)}
                />
              </label>
              <label>
                Valor (R$)
                <input
                  name={"amount" + i}
                  type="number"
                  min=".01"
                  required
                  step=".01"
                  defaultValue={row.allocation?.[i]?.amount}
                />
              </label>
            </div>
          ))}
          <datalist id="cats">
            {[...new Set(entries.map((t) => t.category))].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <button type="button" disabled={n >= 50} onClick={() => count(n + 1)}>
            + Parte
          </button>
          {n > 2 && (
            <button type="button" onClick={() => count(n - 1)}>
              − Parte
            </button>
          )}
          <button className="pf-primary">Dividir {brl(toCents(row.amount) / 100)}</button>
          {row.allocation && (
            <button
              type="button"
              onClick={() => void run(() => api.put("/financial/personal/split/" + row.id, { parts: null }))}
            >
              Remover divisão
            </button>
          )}
        </form>
      )}
    </section>
  );
}

export function Recovery({ run }: { run: Run }) {
  const backups = useSnapshots();
  const [preview, set] = useState<{
    token: string;
    count: Record<string, number>;
    current: number;
    source: unknown;
  }>();
  const [typed, type] = useState("");
  async function inspect(source: object) {
    set(undefined);
    type("");
    const { data } = await api.post("/financial/tools/restore", source);
    set({ ...data, source });
  }
  return (
    <section className="pf-panel">
      <h2>Recuperação de dados</h2>
      <p>
        Uma cópia no primeiro acesso do dia. As últimas 30 cópias diárias ficam no mesmo banco. Guarde também
        uma cópia privada fora do sistema.
      </p>
      <button
        onClick={() =>
          void run(async () => {
            const { data } = await api.get("/financial/tools/backup", { responseType: "blob" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(data);
            a.download = "orcamento.json";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          }, "Backup gerado.")
        }
      >
        Baixar JSON sem criptografia
      </button>
      <label>
        Validar arquivo local
        <input
          type="file"
          accept=".json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file)
              void run(async () => inspect({ file: JSON.parse(await file.text()) }), "Prévia validada.");
          }}
        />
      </label>
      {preview && (
        <div className="pf-warning">
          <h3>Substituir os dados desta conta</h3>
          <p>
            De {preview.current} para {preview.count.transactions} lançamentos. O arquivo inclui{" "}
            {preview.count.accounts} contas, {preview.count.goals} metas, {preview.count.personal_items}{" "}
            cadastros pessoais e {preview.count.cards} cartões. Uma cópia de segurança será salva antes da
            troca.
          </p>
          <label>
            Digite RESTAURAR
            <input value={typed} onChange={(e) => type(e.target.value)} />
          </label>
          <button
            disabled={typed !== "RESTAURAR"}
            onClick={() =>
              void run(async () => {
                await api.post("/financial/tools/restore", {
                  ...Object(preview.source),
                  confirm: preview.token,
                });
                window.location.reload();
              })
            }
          >
            Restaurar e substituir
          </button>{" "}
          <button onClick={() => set(undefined)}>Cancelar</button>
        </div>
      )}
      {backups.isError && <p role="alert">Não foi possível consultar as cópias.</p>}
      {backups.data?.map((b) => (
        <div className="pf-row" key={b.id}>
          <span>
            {new Date(b.created_at).toLocaleString("pt-BR")} · {b.daily ? "Diária" : "Antes de restauração"}
          </span>
          <button onClick={() => void run(() => inspect({ id: b.id }), "Prévia validada.")}>Revisar</button>
        </div>
      ))}
    </section>
  );
}
