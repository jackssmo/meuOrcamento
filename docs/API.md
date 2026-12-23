# Referência da API

Use a base local abaixo. Os caminhos da referência são relativos a ela. A API também aceita as rotas sem o prefixo `/api` por compatibilidade.

[Autenticação](#autenticação) · [Transações](#transações) · [Planejamento pessoal](#planejamento-pessoal) · [Ferramentas do extrato](#ferramentas-do-extrato) · [Backup e restauração](#backup-e-restauração) · [Relatórios avançados](#relatórios-avançados)

```text
http://localhost:3000/api
```

Envie o cabeçalho abaixo nas rotas privadas. Use `Content-Type: application/json` para os corpos dos exemplos.

```http
Authorization: Bearer <token>
```

## Autenticação

### `POST /auth/register`

Cria uma conta sem cartões nem categorias pré-cadastrados.

```json
{
  "name": "Jackson",
  "email": "jackson@example.com",
  "password": "senha-segura"
}
```

### `POST /auth/login`

Autentica o usuário e retorna `token` e `user`.

### `GET /auth/profile` e `GET /auth/me`

Retornam os dados do usuário autenticado sem a senha. O perfil e o usuário retornado no login incluem `cycle_day`.

### `PUT /auth/preferences`

Recebe `{"cycle_day": 25}` e retorna o perfil atualizado do usuário autenticado. Use um inteiro de 1 a 31 para um dia fixo ou `0` para o último dia de segunda a sexta do mês, sem ajuste por feriados. Valores inválidos retornam HTTP 400.

O dia 1 usa o mês do calendário. Com `cycle_day = 0`, despesas pagas e pendentes seguem o mês civil da data de cada lançamento ou parcela. Receitas e transferências a partir do último dia útil entram no ciclo seguinte. Com um dia fixo de 2 a 31, o ciclo identificado por `month` e `year` começa no mês anterior e termina na véspera do início seguinte. Cada início é limitado ao último dia disponível naquele mês. A regra vale para transações, resumos, histórico de transferências e relatórios de orçamento. O saldo acumulado e as faturas continuam independentes da preferência.

### `PUT /auth/profile`

Atualiza nome, e-mail e opcionalmente a senha.

```json
{
  "name": "Jackson",
  "email": "jackson@example.com",
  "currentPassword": "senha-atual",
  "newPassword": "nova-senha"
}
```

## Transações

### `POST /transactions`

Cria uma receita ou despesa.

```json
{
  "description": "Supermercado",
  "amount": 350.50,
  "type": "expense",
  "category": "alimentacao",
  "card": "Nubank",
  "account_id": null,
  "is_paid": false,
  "date": "2026-10-30",
  "is_fixed": false,
  "installments": 1
}
```

`account_id` é opcional e deve identificar uma conta do usuário. O vínculo vale para todas as parcelas ou recorrências criadas.

Para receitas e despesas recorrentes, envie `is_fixed: true`, `installments: 1`, a data de início em `date` e `frequency` igual a `weekly`, `biweekly` (14 dias), `monthly` ou `yearly`. O valor em `amount` se repete por inteiro. A data `recurrence_end_date` é inclusiva e opcional. Omitir ou enviar `null` mantém a série aberta. Para despesas, use `subscription` e `reminder_days` (0 a 30 dias, `null` desliga). Clientes antigos que omitem a frequência mantêm as 12 ocorrências mensais.

```json
{
  "description": "Música",
  "type": "expense",
  "category": "assinaturas",
  "amount": 19.9,
  "date": "2027-01-10",
  "is_fixed": true,
  "frequency": "monthly",
  "recurrence_end_date": null,
  "subscription": true,
  "reminder_days": 3
}
```

Para despesas parceladas, envie o valor total em `amount` e de 2 a 60 parcelas em `installments`. Cada parcela deve ter pelo menos R$ 0,01. Valores monetários aceitam até duas casas decimais e no máximo R$ 9.999.999.999,99.
O booleano `is_paid` indica se a despesa já foi paga. Ao criar uma compra parcelada com esse campo ativo, somente a primeira parcela começa paga.

### `GET /transactions`

| Parâmetro opcional | Efeito |
| --- | --- |
| `month`, `year` | Filtram pelo período do orçamento. |
| `search` | Busca na descrição, categoria ou cartão. |
| `type` e `status` | `income` ou `expense`. Os estados `paid` e `pending` filtram somente despesas. |
| `category`, `card` | Filtram pelos nomes registrados no lançamento. |
| `account_id` | ID da conta ou `none` para lançamentos sem vínculo. O resultado inclui `account_name`. |
| `recurring=true` | Restringe aos lançamentos recorrentes. |
| `onlyFirstInstallment=true` | Mantém a primeira parcela das despesas, as receitas e os itens fixos. |
| `group` | Ordena por `category` ou `card`. |
| `sort` | `date` por padrão. `recent` prioriza data de criação e ID decrescentes. |
| `page`, `pageSize` | Página inicial 1. O tamanho padrão é 20, com máximo de 100. |

Exemplo de uma página vazia

```json
{
  "data": [],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

### `GET /transactions/summary`

Envie `month` e `year` juntos para consultar um mês. Sem os dois parâmetros, o período inclui todo o histórico. Os campos monetários são expressos em reais. As somas usam o tipo decimal do banco. Previsões de salário e PIX sem confirmação ou vínculo ainda não são lançamentos e ficam fora do resumo.

| Campo | Regra |
| --- | --- |
| `totalIncome` e `totalExpense` | Todas as receitas e despesas do período, inclusive futuras. |
| `paidExpense` e `pendingExpense` | Despesas do período separadas pelo estado de pagamento, independentemente da data. |
| `projectedBalance` | Receitas menos despesas de todo o período. O campo `balance` mantém o mesmo valor por compatibilidade. |
| `realizedBalance` | Receitas menos despesas pagas do período com data de lançamento até hoje. |
| `currentBalance` | Saldos iniciais somados ao resultado realizado de todo o histórico até hoje, inclusive lançamentos sem conta. |
| `unassignedBalance` | Resultado realizado até hoje sem vínculo com uma conta do usuário. |

O dia de referência segue `America/Sao_Paulo`. A API aceita datas de lançamento no formato `AAAA-MM-DD`. O sistema registra o estado de pagamento e usa a data do lançamento para determinar o mês. Os filtros `status=paid` e `status=pending` listam somente despesas.

### `PUT /transactions/:id`

Edita descrição, valor, tipo, categoria, data, conta, cartão e status de pagamento (`is_paid`). Omitir `account_id` preserva o vínculo de cada lançamento. Enviar `null` remove o vínculo.

Em recorrências, o PUT sem escopo altera só a ocorrência indicada. Com `?scope=series`, muda a ocorrência, as seguintes e a regra usada para projeções futuras. O tipo permanece o mesmo. O pagamento muda apenas na ocorrência selecionada. Despesas seguintes já quitadas ficam preservadas.

Na edição de uma despesa parcelada, `amount` é o valor individual. Com `?scope=series`, as alterações valem para a parcela selecionada e as seguintes. Se o valor enviado for igual ao da parcela selecionada, cada parcela mantém seu valor original, inclusive os centavos distribuídos na criação. Se for diferente, esse será o novo valor de cada parcela afetada. O pagamento muda apenas na parcela selecionada.

### `PATCH /transactions/:id/payment`

Alterna ou define o status de pagamento de uma despesa. Ao marcar como paga (`is_paid: true`), o limite do cartão associado é liberado automaticamente.

```json
{
  "is_paid": true
}
```

### `DELETE /transactions/:id`

Exclui uma transação. Se for uma recorrência ou parcelamento, pode remover ocorrências da mesma série via `?scope=series`.

A exclusão em série remove todas as parcelas de uma compra ou a ocorrência selecionada e as seguintes. Em recorrências, preserva despesas posteriores já pagas. Sem `installment_group_id`, a edição e a exclusão em lote são recusadas com HTTP 400. Use as operações individuais para esses lançamentos antigos.

## Planejamento pessoal

As rotas em `/financial/personal` usam o usuário do JWT. Um cadastro pessoal tem um UUID. Os lançamentos e as contas usam IDs numéricos. Valores monetários de entrada são números em reais com até duas casas decimais. Use datas `AAAA-MM-DD`.

### `GET /financial/personal`

Retorna `today`, `first`, `last`, `items`, `entries` e `expected`. Os extremos `first` e `last` orientam a busca das receitas previstas, de 12 meses antes a 14 meses depois de hoje. A lista `entries` inclui os lançamentos dos últimos 13 meses em diante e preserva registros anteriores de parcelas, pendências, pagamentos vinculados e recebimentos com `plan_month`. As ocorrências ocultas ficam de fora. Para paginar o histórico completo, use `GET /transactions`.

Cada previsão tem `id`, `month`, `kind`, `description`, `amount`, `account_id`, `earliest` e `date`. A chave da ocorrência é o par `id` e `month`. A previsão pessoal só entra em `transactions` ao criar ou vincular o recebimento. Os valores disponíveis por dia e os cenários de compra são calculados no frontend.

### `POST /financial/personal`

Informe `kind`, `name` de 1 a 120 caracteres, `amount`, `start_date`, `account_id` e o objeto `details`. Para um cadastro sem conta, use `account_id: null`. O servidor devolve HTTP 201 com `{"id":"<uuid>"}`. As datas de cadastro vão de 1900 a 2199.

| `kind` | Significado de `amount` e campos de `details` |
| --- | --- |
| `salary` | Valor mensal previsto no último dia de segunda a sexta, excluídos os feriados registrados. `end` opcional inclui o mês indicado. |
| `pix` | Valor mensal. A janela começa no dia de `start_date` e vai até `last`, de 1 a 31 e igual ou posterior ao dia inicial. `end` é opcional. |
| `holiday` | Informe zero, a data sem expediente em `start_date` e `details: {}`. |
| `debt` | Valor da prestação fixa. `principal` positivo e `count` de 1 a 600 são obrigatórios. `paid` indica quantas já foram pagas e deve ser menor que `count`. São opcionais `down`, `rate` em percentual mensal e `balance` para a cotação de quitação. |
| `limit` | Limite temporário total do cartão `card` até `end`, inclusive. |
| `reserve` | Alvo de uma meta automática. Exige conta vinculada, com uma meta automática por conta. |
| `envelope` | Quantia separada manualmente do disponível. |
| `asset`, `investment` | Valor atual do bem ou aplicação. Em investimentos, `principal` permite calcular a variação. |
| `check` | Saldo informado para comparação com a conta. |
| `favorite` | Valor da transferência favorita. A interface usa `account_id` como origem e `destination` como ID da outra conta. Executar a transferência exige `POST /financial/transfers`. |

Exemplo de PIX previsto entre os dias 2 e 10

```json
{
  "kind": "pix",
  "name": "PIX mensal",
  "amount": 350,
  "start_date": "2026-12-02",
  "account_id": 1,
  "details": { "last": 10 }
}
```

Os períodos não podem se sobrepor para duas previsões do mesmo tipo de receita. Um salário e um PIX podem coexistir. Para dívidas, `start_date` é o primeiro vencimento original. O servidor cria somente as prestações restantes.

### `POST /financial/personal/receive`

Use o UUID do cadastro, o primeiro dia do mês de referência e a data real de recebimento. O exemplo usa identificadores fictícios.

```json
{
  "id": "f77c168b-9060-4209-94b5-953211851c9a",
  "month": "2026-12-01",
  "date": "2026-12-08",
  "amount": 350
}
```

Para aproveitar uma receita já registrada, acrescente `existing` com o ID numérico do lançamento. Os campos `date` e `amount` continuam obrigatórios na requisição, mas o vínculo preserva os valores do extrato. A receita precisa ser avulsa, sem grupo, com data até hoje e a menos de 45 dias do início do mês indicado. Sucesso retorna HTTP 204. Recebimento repetido ou indisponível gera conflito.

### `POST /financial/personal/settle`

```json
{ "id": 42, "mode": "payment", "amount": 75, "discount": 0, "account": 1 }
```

O campo `account` é obrigatório e aceita `null` para preservar a conta. O desconto é opcional e começa em zero. A operação devolve HTTP 204.

- `payment` desconta o pagamento e o desconto do valor em aberto. Se sobrar saldo, preserva a parcela pendente e cria uma linha paga. Na quitação total, marca a parcela como paga e limita a data a hoje.
- `advance` na quitação total usa a data de hoje e limpa a referência do dia original de cobrança. Pagamentos parciais seguem a mesma regra de `payment`.
- `refund` exige uma compra com cartão e desconto zero. Reduz a despesa ou a oculta dos totais quando o estorno é integral.

O servidor recusa valores acima do lançamento, despesas divididas ou vinculadas por conciliação e novos pagamentos sobre itens pagos. O estorno pode incidir sobre compra paga.

### `PUT /financial/personal/split/:id`

O ID é o da despesa. Para distribuir uma compra de R$ 250, envie de 2 a 50 partes com soma exata.

```json
{
  "parts": [
    { "category": "alimentacao", "amount": 190 },
    { "category": "higiene", "amount": 60 }
  ]
}
```

Envie `{"parts":null}` para remover a divisão. Sucesso retorna HTTP 204. Uma soma divergente ou uma despesa indisponível retorna HTTP 409. A distribuição aparece em `allocation` no extrato e afeta os totais por categoria.

### `PATCH /financial/personal/:id` e `DELETE /financial/personal/:id`

Use o UUID do cadastro. O PATCH aceita uma alteração por chamada. Envie `end` para salário ou PIX, `balance` para a cotação de uma dívida ou `amount` para bem, investimento, envelope ou meta automática.

Ao excluir uma dívida, o DELETE também remove prestações pendentes sem vínculo de conciliação. As pagas e as conciliadas permanecem. As duas rotas retornam HTTP 204 em caso de sucesso e 404 quando nenhum cadastro corresponde à operação.

## Recorrências

`GET /financial/recurrences` retorna as séries do usuário em `schedules`, os lembretes de despesas pendentes em `reminders` e padrões de possíveis assinaturas em `suggestions`. Cada série inclui a próxima ocorrência disponível em `upcoming`. O campo `days_left` é negativo em caso de atraso.

`PATCH /financial/recurrences/:id` recebe `{"paused":true}` ou `{"paused":false}`. O ID corresponde a `installment_group_id`. A operação retorna 204 ou 404 quando a série não pertence ao usuário.

## Relatórios

### `GET /financial/reports/monthly?year=2026`

Retorna totais por ciclo do ano selecionado. Com início no dia 25, janeiro inclui os lançamentos a partir de 25 de dezembro do ano anterior.

### `GET /financial/reports/monthly?month=10&year=2026`

Retorna `byCategory` e `daily` para o ciclo selecionado. As datas diárias usam `YYYY-MM-DD`. O campo `byCard` usa o mês de vencimento de cada cartão configurado e o mês do lançamento para os demais.

## Recursos financeiros auxiliares

Substitua `:resource` por `cards`, `accounts`, `categories`, `budgets` ou `goals` nas rotas autenticadas abaixo.

```text
GET    /financial/:resource
POST   /financial/:resource
PATCH  /financial/:resource/:id
DELETE /financial/:resource/:id
```

### Categorias

`GET /financial/categories` lista os cadastros editáveis do usuário autenticado. Com `?options=1`, retorna `name`, `type` e `historical` para os seletores. Inclui nomes usados nos lançamentos do próprio usuário que ainda não têm cadastro, marcados com `historical: true`. Quando os nomes coincidem, prevalece o cadastro. Os tipos são `income`, `expense` e `both`.

### Orçamentos por categoria

`POST /financial/budgets` cria um limite. A categoria segue a chave usada nos lançamentos. O valor é o limite base do mês, sem a sobra anterior. A opção `rollover` é falsa por padrão.

```json
{ "month": 1, "year": 2027, "category": "alimentacao", "amount": 800, "rollover": true }
```

`PATCH /financial/budgets/:id` altera o limite ou a opção de acumular. Uma categoria repetida para o mesmo usuário e período retorna 409. `DELETE /financial/budgets/:id` exclui somente o limite.

| Rota | Operação |
| --- | --- |
| `GET /financial/budgets/overview?month=1&year=2027` | Devolve limites em `budgets`, com `spent_amount`, `carried_amount` e `remaining_amount`. Também inclui despesas sem limite em `unplanned`, sobras positivas em `previous`, sugestões em `suggestions` e a quantidade de ciclos usada na média em `history_months`. |
| `POST /financial/budgets/copy` | Recebe `{"month":1,"year":2027}` para o período de destino. Copia os limites ausentes do mês anterior. Retorna `copied`. |
| `POST /financial/budgets/transfer` | Recebe `{"month":1,"year":2027,"source_id":1,"destination_id":2,"amount":50}`. Os IDs são de limites do usuário no mesmo período. Retorna 204 no sucesso, 400 para entrada inválida, 404 para limites ausentes e 409 para saldo insuficiente ou excesso no destino. |

### Contas e transferências

`GET /financial/accounts` retorna os saldos `initial_balance` e `current_balance` em reais. O saldo inicial pode ser negativo. O saldo atual inclui receitas e despesas pagas vinculadas à conta, mais transferências recebidas e menos as enviadas, até hoje. O limite de crédito fica separado. A exclusão de uma conta com histórico ou vínculos ativos em lançamentos, transferências, recorrências, metas ou cadastros pessoais retorna HTTP 409.

| Método e rota | Operação |
| --- | --- |
| `GET /financial/transfers?month=2&year=2026` | Lista os registros do mês, com os nomes das contas em `source_name` e `destination_name`. |
| `POST /financial/transfers` | Cria um registro e retorna HTTP 201. |
| `PUT /financial/transfers/:id` | Substitui os dados e recalcula o efeito nas duas contas. |
| `DELETE /financial/transfers/:id` | Remove o registro e retorna HTTP 204. |

O corpo de criação e edição usa o mesmo formato.

```json
{
  "source_account_id": 1,
  "destination_account_id": 2,
  "amount": 125.90,
  "date": "2026-02-15",
  "description": "Reserva do mês"
}
```

As duas contas devem ser distintas e pertencer ao usuário autenticado. A descrição é opcional e aceita até 160 caracteres. O valor deve ser positivo com até duas casas decimais. Entradas inválidas retornam HTTP 400. A edição e a exclusão de uma transferência inexistente ou de outro usuário retornam HTTP 404. Uma transferência futura aparece no histórico do mês informado e afeta os saldos na data cadastrada.

### Cartões de crédito (`cards`)

- `GET /financial/cards` retorna nome, `closing_day`, `due_day`, `credit_limit`, `temporary_limit`, `used_limit` e `available_limit`. Durante a vigência, o limite temporário substitui o limite cadastrado no cálculo do disponível.
- `POST /financial/cards` cria o cartão com `name`, limite opcional e ciclo opcional. Exemplo de corpo válido `{"name":"Inter","credit_limit":1500,"closing_day":25,"due_day":5}`.
- `PATCH /financial/cards/:id` aceita alterações de nome, limite e ciclo. Passe os dois dias juntos, como inteiros de 1 a 31. Envie ambos como `null` para remover o ciclo ou omita ambos para preservá-lo.
- `GET /financial/cards/:id/bill?month=1&year=2027` lista as despesas da fatura em ordem de data. Cada item tem `id`, `description`, `date`, `amount` e `is_paid`. Uma fatura vazia retorna `[]`.

O fechamento inclui as compras do próprio dia. Se o dia de fechamento for maior ou igual ao de vencimento, o vencimento ocorre no mês seguinte. Dias inexistentes são ajustados ao último dia do mês. Ao alterar o ciclo, o sistema reagrupa o histórico e mantém o estado de pagamento de cada lançamento.

### Pagamento de fatura

`POST /financial/cards/:id/pay` recebe `{"month": 2, "year": 2026}`. O campo opcional `account_id` atribui as despesas pendentes à conta de pagamento escolhida. Omitir o campo mantém os vínculos existentes. Os parâmetros identificam a mesma fatura da rota de consulta. O pagamento marca somente os itens pendentes. O limite utilizado inclui todas as parcelas pendentes em qualquer mês. Despesas recorrentes comprometem o limite somente a partir da data prevista. O limite disponível pode ser negativo.

A resposta traz `message`, `updated` e `totalAmount`. A contagem e a soma consideram só as despesas que passaram de pendentes a pagas nessa operação. Repetir o pagamento sem novas pendências retorna zero nos dois campos numéricos.

### Ferramentas do extrato

As rotas sob `/financial/tools` exigem autenticação e usam o usuário do token. O navegador envia JSON após interpretar o arquivo. A prévia e a confirmação aceitam até 8 MB de JSON e 5.000 itens por requisição.

| Método e caminho relativo | Função |
| --- | --- |
| `GET /` | Regras, filtros, histórico de lotes e chaves de avisos lidos. |
| `POST /preview` | Recebe `rows` e devolve UUID do lote e linhas com categoria, origem e marca de duplicidade. |
| `POST /imports` | Recebe `id`, `filename` e `rows` selecionadas. Confirma todas as linhas ou nenhuma. |
| `DELETE /imports/:id` | Reverte o lote do usuário e devolve a quantidade removida. |
| `POST /suggest` | Recebe `description` e `type`, com `amount` e `card` opcionais. Retorna categoria e origem. |
| `POST /rules`, `DELETE /rules/:id` | Salva a categoria por `pattern` e `kind` (`income`, `expense` ou `both`), com `min`, `max` e `card` opcionais. O DELETE remove por ID. |
| `POST /filters`, `DELETE /filters/:id` | Salva por `name` com objeto `filters` ou remove por ID. |
| `PATCH /batch` | Recebe até 100 `ids` distintos e ao menos um de `category`, `account_id` ou `is_paid`. |
| `POST /read` | Recebe uma lista de chaves de avisos lidos. |
| `GET /bank` | Devolve `{"enabled":false}` sem integração ativa ou `enabled: true` com `rows` para revisão. Falhas na consulta externa geram HTTP 502. |
| `GET /backup` | Baixa um JSON financeiro da versão 2. |
| `GET /snapshots` | Garante a cópia diária e lista os pontos de recuperação. |
| `POST /restore` | Valida ou confirma a restauração de um arquivo ou cópia armazenada. |

Cada linha de importação contém `description`, `date` em AAAA-MM-DD, `type` (income ou expense), `amount` positivo em reais, `is_paid`, `account_id`, `card` e `reference`. Os três últimos aceitam nulo. Na prévia, a categoria é opcional. Sem sugestão, a API devolve `category: ""` e `source: "fallback"`. Para confirmar, informe uma categoria nas linhas sem sugestão que não serão vinculadas a um lançamento existente. Em caso de semelhança confirmada pelo usuário, envie `allowSimilar: true` na linha. IDs bancários repetidos permanecem bloqueados. Conflitos de duplicidade ou repetição do UUID devolvem HTTP 409. Um lote indisponível ou já revertido devolve HTTP 404.

### Conciliação de uma linha

A prévia pode incluir `candidates`, `transfer` e `difference`. Os candidatos são lançamentos manuais do mesmo tipo e valor, na mesma conta ou cartão, com até três dias de diferença. `transfer` sinaliza uma possível transferência própria. `difference` indica outro valor encontrado na mesma data para uma descrição equivalente.

Para vincular uma compra, envie o `id` do candidato em `match` na linha de `POST /financial/tools/imports`. Preserve o UUID da prévia. O exemplo abaixo depende de um candidato real de ID 42.

```json
{
  "id": "a86eb062-b319-4416-b1db-089dd522897b",
  "filename": "extrato.ofx",
  "rows": [{
    "date": "2026-12-11",
    "description": "PAGTO TELECOM",
    "type": "expense",
    "amount": 120,
    "category": "moradia",
    "is_paid": true,
    "account_id": 1,
    "card": null,
    "reference": "exemplo-120",
    "match": 42
  }]
}
```

A confirmação confere os candidatos novamente. Uma linha vinculada mantém a descrição, a data e a categoria originais. Uma linha paga pode marcar a despesa como paga. `imported` inclui vínculos e novas linhas. Ao desfazer o lote, `removed` conta apenas as linhas excluídas. Os vínculos são desfeitos e o pagamento anterior é restaurado.

### Backup e restauração

1. `GET /financial/tools/backup` baixa os dados financeiros do usuário, sem credenciais ou cópias anteriores. `GET /financial/tools/snapshots` cria a cópia diária quando faltar e devolve uma lista com `id` em texto, `created_at` e `daily`. Uma data diária nula identifica uma cópia anterior à restauração.
2. Para a prévia, envie `{"id":"12"}` a `POST /financial/tools/restore` ou passe o JSON completo como objeto em `file`. Use somente uma dessas fontes. O limite do corpo é 32 MB. A validação aceita versões 1 e 2. A versão 1 deixa `personal_items` vazio.
3. Confira `current`, a quantidade atual de transações, e `count`, as quantidades por tabela na cópia. A prévia devolve `restored: false` e um `token` de 64 caracteres. A transação de teste é revertida.
4. **Somente para substituir os dados**, repita a mesma fonte e acrescente `confirm` com o valor do `token`. O servidor salva uma cópia anterior à troca e devolve `restored: true` em caso de sucesso. O token da prévia é diferente do JWT de autenticação.

Validações de formato podem gerar HTTP 400. Conflitos de proprietário, conteúdo alterado e vínculos inválidos podem gerar HTTP 409. Um corpo acima do limite retorna HTTP 413.

### Relatórios avançados

`GET /financial/reports/advanced?start=2026-01-01&end=2026-12-31&compareStart=2025-01-01&compareEnd=2025-12-31` requer autenticação e quatro datas no formato AAAA-MM-DD. Os dois intervalos são inclusivos, independentes e podem se sobrepor. A interface converte os meses e anos do orçamento em datas antes da consulta.

O parâmetro opcional `basis` aceita `date` (padrão, datas reais) ou `budget`. Com `basis=budget` e `cycle_day=0`, informe os limites do mês ou ano civil. Em `flows`, as receitas a partir do último dia útil são agrupadas no dia 1º do mês seguinte. As despesas, o saldo inicial e a evolução patrimonial mantêm as datas reais. Períodos personalizados usam `date`.

| Filtro opcional | Resultado |
| --- | --- |
| `scope=realized` | Padrão. Receitas e despesas pagas até hoje. |
| `scope=all` | Inclui pendências e lançamentos futuros. |
| `account` | ID de conta do usuário ou `none` para lançamentos sem conta. Omitir inclui todas as contas e lançamentos avulsos. |
| `card` | Nome do cartão. Enviar vazio seleciona lançamentos sem cartão. Omitir inclui todos os lançamentos. |

A resposta traz `today`, os saldos de abertura em `opening`, variações patrimoniais diárias em `changes`, lançamentos agrupados em `flows`, as dez maiores despesas do período principal em `largest` e os nomes de cartões disponíveis em `cards`. Os identificadores dos períodos são `primary` e `comparison`. Valores monetários usam reais. Os fluxos e variações vêm em ordem de data. O patrimônio acompanha a conta e considera apenas valores realizados, independentemente de `scope` e `card`. A API devolve HTTP 400 para parâmetros inválidos e 404 para conta indisponível.

### Calendário e previsão

`GET /financial/timeline?month=2&year=2028` retorna o mês civil, incluindo compras anteriores cuja fatura vence nele. Mês e ano são obrigatórios em conjunto. Use mês de 1 a 12 e ano de 1 a 9999. Parâmetros inválidos retornam HTTP 400.

`GET /financial/timeline` sem parâmetros retorna o saldo acumulado e as movimentações para projetar os próximos 12 meses. Inclui despesas pendentes anteriores ao dia atual. O cliente agrupa as compras pendentes por cartão e vencimento e recorta o intervalo desejado.

Ambas as consultas exigem autenticação. A resposta contém `today` no fuso de São Paulo, `until` exclusivo, `currentBalance` (nulo no calendário) e `entries`. Cada item traz `id` em texto, `date`, `description`, `amount`, `type`, `paid`, `recurring`, `card` e `due`. A data de vencimento é nula sem ciclo de cartão configurado. Previsões pessoais de salário e PIX trazem `expected: true` e ID composto pelo UUID e mês. Para confirmar uma delas, use o par devolvido em `GET /financial/personal`.

### Metas financeiras

`POST /financial/goals` recebe `name` e `target_amount` positivo. Os campos opcionais são `current_amount` (saldo inicial), `deadline` (AAAA-MM-DD), `account_id`, `color` (#RRGGBB) e `icon` (`piggy`, `target`, `shield`, `wallet`, `bank` ou `growth`). O PATCH aceita os mesmos campos exceto `current_amount`. Envie `null` para remover a conta ou o prazo. A API calcula `completed_at` e recusa com HTTP 409 uma conta inválida ou de outro usuário.

| Método e rota | Resultado |
| --- | --- |
| `GET /financial/goals/:id/movements` | Histórico do mais recente ao mais antigo, com `id`, `kind` (opening, contribution ou withdrawal), `amount`, `balance_after`, `note` e `created_at`. O saldo anterior à migração tem data nula. |
| `POST /financial/goals/:id/contributions` | Soma o aporte ao saldo. |
| `POST /financial/goals/:id/withdrawals` | Subtrai a retirada do saldo. |

Ambos os POST de movimentação recebem `{"amount": 0.29, "note": "Reserva"}` e devolvem `id`, `current_amount` e `completed_at`. A nota é opcional e aceita até 160 caracteres. Cada chamada válida registra uma operação independente. Excluir a meta exclui também o seu histórico.

A API devolve HTTP 400 para valor não positivo, mais de duas casas decimais, retirada acima do saldo ou saldo acima de R$ 9.999.999.999,99. Meta inexistente ou pertencente a outro usuário retorna HTTP 404.
