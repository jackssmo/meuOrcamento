# Arquitetura

## Visão geral

O [frontend](../frontend/src/App.tsx) consome uma [API Express](../backend/src/server.ts) autenticada. O PostgreSQL concentra os dados financeiros. O navegador calcula cenários e guarda preferências de visualização. Consulte também [instalação](SETUP.md), [referência HTTP](API.md) e [planejamento pessoal](PLANO_PESSOAL.md).

```text
React + Vite + Tailwind
          |
  TanStack Query + Axios
          |
Express + TypeScript
          |
      PostgreSQL
```

## Frontend

O frontend em `frontend/` usa React, TypeScript, React Router, Axios, Tailwind CSS e Vite.

As páginas protegidas são renderizadas dentro de `ProtectedRoute`. O token JWT é armazenado no `localStorage` e enviado pelo interceptor do Axios.

O `FinancialContext` compartilha o período selecionado e controla o formulário `GlobalTransactionModal`. O `AppLayout` escolhe a navegação conforme a largura da tela. A partir de 1024 px, o `Dashboard` usa o `DesktopDashboard` para mostrar a comparação mensal e as metas.

A rota `/personal` carrega [Personal.tsx](../frontend/src/pages/Personal.tsx) sob demanda. O parâmetro `area` seleciona a seção. [PersonalPanels](../frontend/src/components/dashboard/PersonalPanels.tsx) controla a posição e a visibilidade dos blocos por usuário e tipo de tela. [PersonalForms](../frontend/src/components/planning/PersonalForms.tsx) concentra cadastros, pagamentos, divisões e recuperação. [CreditPlan](../frontend/src/components/planning/CreditPlan.tsx) reúne cartões, contratos e simulações.

### Consultas financeiras

Cada sessão autenticada recebe um `QueryClient` em memória. A aplicação cria um novo cliente ao entrar em outra conta. Se o token mudar em outra aba, a página recarrega para validar a sessão. O `FinancialContext` guarda o período e o estado do formulário. Os dados da API ficam no TanStack Query.

- `hooks/useFinancialQueries.ts` passa o sinal de cancelamento ao Axios. As chaves das consultas distinguem o período, os filtros e a página. O painel e Planejamento compartilham a mesma consulta mensal.
- `services/financialCache.ts` considera as consultas atualizadas por 30 segundos. Após cinco minutos sem uso, o cache pode descartá-las. Esses prazos não provocam consultas periódicas.
- `hooks/useFinancialMutations.ts` atualiza os dados relacionados após a confirmação da API. A aplicação cancela leituras anteriores, descarta resultados inativos afetados e consulta de novo os dados em uso. As operações de escrita não têm repetição automática.

A consulta `["personal"]` é invalidada em todas as operações que passam por `refreshAfterChange`. Em `/personal`, a função `run` invalida as consultas após uma operação bem-sucedida. O calendário usa atualização periódica de cinco minutos. O `AppLayout` solicita as cópias pelo gancho `useSnapshots`, que também prevê nova consulta a cada hora enquanto ativo.

| Operação confirmada | Dados atualizados |
| --- | --- |
| Lançamento, parcela, alteração de pagamento ou quitação da fatura | Extratos, resumos de todos os meses, relatórios, cartões, contas, orçamentos, calendário e previsão |
| Cadastro, edição ou exclusão de cartão | Cartões, extratos, relatórios, calendário e previsão |
| Limite por categoria, cópia ou transferência de orçamento | Orçamentos de todos os meses, inclusive os saldos acumulados |
| Alteração de meta, aporte ou retirada | Metas e histórico |
| Alteração de categoria | Categorias |
| Alteração de conta | Contas, resumos, extratos, histórico de transferências, calendário, previsão e relatórios avançados |
| Transferência interna | Contas, histórico de transferências e relatórios avançados |

O painel destaca o saldo do mês selecionado (`projectedBalance`) e mostra o saldo realizado (`realizedBalance`) no mesmo período. O resumo da API também inclui o saldo acumulado (`currentBalance`), que pode mudar com alterações em outros meses. As consultas de relatório anual só começam quando o usuário abre a visualização **Ano**.

## Backend

Em `backend/src`, o fluxo de transações passa pelas seguintes camadas.

```text
Route -> Controller -> Service -> Repository -> PostgreSQL
```

As rotas aplicam os middlewares. Os controladores interpretam a requisição e montam a resposta. Os serviços cuidam das regras de negócio e os repositórios executam consultas parametrizadas. A validação usa Zod.

Os roteadores de [ferramentas](../backend/src/routes/dataTools.routes.ts) e [planejamento pessoal](../backend/src/routes/personal.routes.ts) são montados em `financial.routes.ts` depois de `authMiddleware`. Neles, parte da validação e das respostas HTTP fica diretamente nas rotas.

## Autenticação

1. O usuário cria uma conta.
2. A senha é armazenada com hash bcrypt.
3. O login gera um JWT com validade de sete dias.
4. O frontend envia `Authorization: Bearer <token>`.
5. O middleware valida o token e coloca o identificador em `req.user.id`.
6. As consultas financeiras filtram pelo usuário autenticado.

## Recorrência e parcelamento

Parcelamentos dividem o valor em centavos antes da persistência, evitando perda por ponto flutuante.

A migração 012 cria `recurrences` para regras de receitas e despesas. O par usuário e identificador da série vincula a regra às ocorrências em `transactions`. As séries antigas permanecem finitas. Para novos cadastros, `recurrence_on` calcula cada data a partir da data de referência, sem acumular deslocamentos de meses curtos.

A gravação inicial da série e a projeção usam a mesma transação. `extendSchedules` projeta até 13 meses à frente ou o fim do ano consultado, respeitando o encerramento. A leitura da regra com `FOR UPDATE` e o avanço de `next_number` na mesma instrução evitam gerar novamente lançamentos excluídos. O middleware executa a atualização nas consultas financeiras pertinentes. A pausa oculta previsões usando `recurrence_hidden`. A retomada ignora datas perdidas e conserva exceções individuais.

Clientes anteriores sem frequência explícita continuam gerando 12 ocorrências. O cálculo mensal em `recurrenceDate.ts` considera o último dia de segunda a sexta para receitas elegíveis e limita os demais dias ao final de cada mês. As previsões pessoais de salário e PIX seguem outro fluxo, descrito abaixo.

## Ciclo financeiro

A migração 009 define `users.cycle_day` e a função PostgreSQL `budget_period(owner_id, period_month, period_year)`. O intervalo inclui a data inicial e exclui o início do próximo ciclo. O relatório anual agrega os doze intervalos pelo ano de referência. As faturas são independentes desse período.

### Ciclo dos cartões

A migração 010 acrescenta o par opcional `cards.closing_day` e `cards.due_day`. O relatório, a consulta detalhada e a quitação usam a mesma função SQL `card_invoice_month`. Sem o par, a função retorna o mês do lançamento. As configurações de `accounts` são independentes.

Em compras parceladas, `transactions.billing_day` guarda o dia original para preservar a sequência mesmo quando a data da parcela muda em meses curtos. A migração recupera esse dia de séries com primeira parcela identificável e meses correspondentes. Alterar a data de uma parcela isolada faz essa parcela seguir sua nova data. Alterar a data de uma série redefine o dia de referência das parcelas afetadas.

A migração 016 permite definir um limite temporário em `personal_items`. Ao consultar os cartões, `readCards` procura o limite vigente pelo usuário e nome do cartão e dá preferência ao início mais recente. O valor original continua em `credit_limit`. Durante a vigência, `temporary_limit` substitui o limite original no cálculo de `available_limit`.

### Limites do ciclo do orçamento

A migração 011 acrescenta `cycle_day = 0`. Nesse modo, `budget_boundary` recua até sexta quando o mês termina no fim de semana, seguindo a regra de recorrência de receitas. Cada limite é calculado de forma independente.

Em `cycle_day = 0`, `repositories/budgetPeriod.ts` usa o mês civil para as despesas e calcula uma data de referência para as receitas a partir do último dia útil. Elas entram no primeiro dia do mês seguinte apenas para o agrupamento orçamentário. O extrato e o gráfico diário do painel exibem as datas originais. Transferências continuam seguindo `budget_period`. O saldo em conta, o patrimônio, as faturas e as consultas por datas personalizadas preservam as datas reais.

No frontend, `financialCycle.ts` aplica as mesmas regras ao seletor, à prévia e ao eixo diário. Ao salvar a preferência, o React recria a sessão financeira com a nova combinação de usuário e dia de início. Assim o painel abre no ciclo atual e as consultas usam um cache novo.

## Orçamentos por categoria

A tabela `budgets` contém um limite por usuário, categoria, mês e ano. A migração 013 acrescenta `rollover`. A leitura em `BudgetRepository` agrupa despesas por mês civil no modo de último dia útil e pela função `budget_period` nos demais modos, excluindo as previsões ocultas. Percorre os limites em ordem cronológica e soma somente a sobra positiva do período imediatamente anterior quando a opção está ativa. O cálculo em centavos dispensa gravar saldos derivados e reflete correções no histórico.

A cópia preserva cada limite existente. A redistribuição bloqueia as duas linhas em ordem de ID com `FOR UPDATE`, confere o disponível e atualiza os dois valores na mesma transação. Os movimentos de limite não geram registros em `account_transfers` nem em `transactions`.

A migração 016 acrescenta `transactions.allocation`. A função SQL `valid_allocation` confere a quantidade de partes, a precisão dos valores e a soma. `BudgetRepository`, `ReportRepository` e a consulta mensal por categoria expandem as partes com `jsonb_to_recordset`. Se não houver divisão, usam a categoria e o valor da própria transação. Os totais de conta, a fatura e o ranking preservam a linha original.

## Saldos e transferências

O banco guarda o saldo inicial. O `AccountRepository` calcula o saldo atual a partir dos lançamentos e das transferências até o dia corrente em São Paulo. Cada linha de `account_transfers` origina um débito e um crédito de mesmo valor na consulta. As duas chaves estrangeiras compostas garantem que origem e destino pertençam ao usuário. Relatórios de receitas e despesas consultam apenas `transactions`.

Em **Contas**, o total é a soma em centavos de `current_balance` das contas cadastradas. Os lançamentos sem conta entram no resumo mensal e no saldo acumulado da API, mas ficam fora desse total. A migração 008 verifica o proprietário em novos vínculos sem reescrever o histórico.

## Planejamento pessoal

A [migração 016](../backend/migrations/016_personal_finance.sql) cria `personal_items`, com UUID, proprietário, tipo, data inicial, valor, nome, conta opcional e atributos em `details`. A chave composta de usuário e conta valida a propriedade do vínculo. O [repositório](../backend/src/repositories/PersonalRepository.ts) trata cada tipo de acordo com o efeito financeiro.

| Tipo | Persistência e efeito |
| --- | --- |
| `salary`, `pix`, `holiday` | A consulta `plannedIncome` gera previsões de recebimento. O salário exclui fins de semana e feriados registrados. O PIX utiliza o fim da janela, limitado ao último dia do mês. |
| `debt` | A criação grava o contrato e as prestações faltantes em uma transação. `installment_group_id` recebe o UUID do contrato. Entrada e prestações já pagas ficam nos detalhes. |
| `favorite`, `check` | Guardam parâmetros de transferência e valores de conferência. Só a execução da transferência altera as contas. |
| `limit` | Muda o limite disponível durante o período configurado. |
| `reserve`, `envelope` | A reserva acompanha o saldo da conta. O envelope reduz o disponível calculado na interface. Nenhum gera movimentações. |
| `asset`, `investment` | Compõem a estimativa patrimonial com valores atualizados pelo usuário. |

### Confirmação de renda

`confirmIncome` insere uma receita ou associa uma receita avulsa compatível. O UUID do plano fica em `installment_group_id` e o primeiro dia do mês de referência em `plan_month`. Um índice único parcial impede duas confirmações do mesmo plano e mês por usuário. A próxima execução de `plannedIncome` exclui a ocorrência vinculada. Receitas recorrentes antigas continuam no fluxo de `recurrences`, sem conversão automática.

### Pagamentos e estornos

`settle` bloqueia a despesa com `FOR UPDATE` e calcula em centavos o restante após pagamento e desconto. Uma quitação parcial reduz o valor da linha original e cria outra já paga. `payment_group` guarda a referência da série nessa nova linha. Uma antecipação integral passa a data para hoje e limpa `billing_day`. Um estorno parcial reduz o valor do gasto. Um estorno integral usa `recurrence_hidden` para retirá-lo dos totais. A operação bloqueia despesas com divisão ou vínculo de conciliação ativo.

### Cálculos no navegador

[personal.ts](../frontend/src/utils/personal.ts) calcula o disponível a partir de `currentBalance`, das despesas em aberto ou futuras anteriores ao próximo salário e dos envelopes. A data de caixa de uma compra pendente com vencimento é `due`. Os demais itens usam `date`. A cota semanal cobre no máximo sete dias. A análise mensal usa 12 períodos, com opção de agrupar entre salários quando há 13 datas consecutivas a partir do início do ciclo atual.

`simulate` usa o valor financiado após a entrada. Com taxa mensal positiva, calcula prestações fixas arredondadas em centavos. Sem juros, distribui os centavos excedentes nas primeiras parcelas. A data de vencimento segue `billForPurchase`. A simulação é local até que o usuário decida registrar a compra.

## Banco e migrações

As migrações SQL ficam em `backend/migrations/`. Na raiz, o comando `npm --prefix backend run migrate` cria a tabela `schema_migrations`, executa arquivos em ordem alfabética e registra os arquivos aplicados.

Não remova registros de `schema_migrations` em um banco com dados reais sem um plano de migração e backup.

## Importações e automações

O frontend interpreta arquivos em `utils/bankFiles.ts` com Papa Parse para CSV, SheetJS para Excel e leitura dos registros STMTTRN para OFX. O arquivo original permanece no dispositivo. A API recebe lançamentos normalizados e faz a validação de propriedade, categorização e verificação de duplicidades.

[ImportRepository](../backend/src/repositories/ImportRepository.ts) compara referências bancárias e, quando necessário, data, descrição normalizada, valor, tipo e conta ou cartão. Também busca candidatos manuais de mesmo valor e tipo com até três dias de diferença. O cliente deixa sugestões, divergências e possíveis transferências fora da seleção automática.

A confirmação bloqueia a linha do usuário e repete a conferência. O lote, os vínculos e as novas linhas são gravados na mesma transação. `import_batch` identifica registros criados no lote. `matched_batch` e `matched_before` identificam os vínculos e preservam o estado anterior do pagamento. A reversão exclui as linhas criadas, desfaz os vínculos e marca o lote como desfeito.

A categoria explícita prevalece. Caso contrário, as regras consideram descrição, tipo, valor e cartão, priorizando o texto mais longo. Em seguida entram o histórico do usuário e as sugestões por palavras-chave limitadas às categorias cadastradas para aquele tipo. Na falta de correspondência, a prévia solicita uma categoria antes de importar. Os avisos combinam previsão, recebimentos, metas e histórico de lotes. O banco guarda o estado de leitura por usuário.

[BankFeed](../backend/src/services/BankFeed.ts) consulta o Pluggy apenas para o usuário configurado. A integração busca até dez páginas de 500 itens nos últimos 30 dias. Filtra lançamentos efetivados em reais e envia linhas normalizadas para o mesmo fluxo de revisão da importação. As credenciais ficam no backend.

## Backup e recuperação

[DataToolsRepository](../backend/src/repositories/DataToolsRepository.ts) gera o JSON financeiro em uma consulta com lista explícita de tabelas. O formato 2 inclui o proprietário e `personal_items`. As credenciais, as cópias anteriores e os dados exclusivos do navegador ficam fora do arquivo.

[RecoveryRepository](../backend/src/repositories/RecoveryRepository.ts) mantém em `financial_snapshots` as 30 cópias diárias mais recentes por usuário. O par `user_id` e `daily` impede cópias diárias repetidas. Os registros anteriores à restauração usam `daily = NULL` e ficam fora da rotação.

1. A prévia abre uma transação com isolamento `SERIALIZABLE`, bloqueia a linha do usuário e valida versão, proprietário, cadastros e referências das metas.
2. O serviço remove e reinsere, dentro da transação, as linhas financeiras do proprietário conforme a ordem das dependências. A prévia termina com `ROLLBACK` e devolve as contagens e um identificador do conteúdo.
3. A confirmação repete a validação e confere o identificador. Antes de substituir os dados, salva uma cópia de segurança na mesma transação. Só então conclui com `COMMIT`. Uma falha reverte a operação.

O identificador vincula a confirmação ao conteúdo da cópia selecionada. A restauração mantém IDs originais e foi projetada para a mesma conta e instalação.

## Dados locais e uso offline

O frontend registra [sw.js](../frontend/public/sw.js) apenas em produção. Se a navegação na mesma origem falhar por falta de rede, o serviço oferece [offline.html](../frontend/public/offline.html). O serviço não armazena respostas financeiras da API. Rascunhos habilitados pelo usuário ficam no `localStorage`, separados por usuário e sem criptografia. Ao reconectar, o fluxo de importação remove da fila os rascunhos confirmados. Preferências de apresentação e relatórios salvos também ficam no navegador.

## Relatórios avançados

A tela `/reports` solicita os dois intervalos em uma leitura autenticada. `ReportRepository` calcula a abertura de cada período, as variações diárias realizadas e os gastos classificados pela data do lançamento. As transferências internas afetam apenas a evolução patrimonial da conta selecionada. O filtro de cartão se aplica aos fluxos e ao ranking. Metas e limites de orçamento não são ativos adicionais.

`utils/advancedReport.ts` usa centavos para montar as séries e os totais. Os anos seguem os ciclos mensais da conta do usuário. A comparação de meses detalha cada dia. Intervalos personalizados são divididos por mês civil, preservando as datas extremas. A página e o exportador compartilham o mesmo resultado. O navegador carrega `pdf-lib` apenas ao exportar e cria o documento localmente.

## Calendário e previsão

`TimelineRepository` lê o saldo e os lançamentos em uma consulta após a extensão das recorrências. Em seguida, acrescenta as previsões de `plannedIncome` com `expected: true`. O calendário recupera até dois meses anteriores para calcular vencimentos com `card_invoice_month`. Cada lançamento aparece uma vez na resposta, mesmo quando a compra e o vencimento caem no mesmo mês.

`utils/timeline.ts` separa os lançamentos dos avisos de vencimento e calcula as projeções em centavos. A previsão considera hoje como o primeiro dia. A leitura cobre 12 meses e os intervalos menores são calculados localmente. Transferências entre contas não alteram o saldo global.

## Metas financeiras

A migração 014 cria `goal_movements`. Cada alteração de saldo em `GoalRepository` usa um único comando SQL para atualizar a meta e inserir a movimentação. O limite inferior e o superior são verificados no próprio UPDATE. O histórico segue a ordem decrescente do identificador da movimentação. A chave composta de usuário e conta impede vínculos entre usuários. A conta vinculada é uma referência e mantém seu saldo independente.

O servidor usa a data de São Paulo para registrar quando o saldo alcança o alvo, inclusive após editar o alvo. Uma meta reaberta perde a data de conclusão atual. As metas anteriores à migração permanecem sem data de conclusão até que seja possível registrar uma nova conclusão. A tela calcula o prazo e o aporte sugerido em centavos com `goalPlan`.

## Segurança

As senhas usam bcrypt e as rotas privadas exigem JWT. A aplicação usa filtros por proprietário, consultas parametrizadas e validação de entrada. O Express verifica a origem com CORS e aplica um limite global de 1.500 requisições por janela de 15 minutos. A prévia e a confirmação de importações aceitam até 8 MB de JSON. A rota de restauração aceita até 32 MB.

Para ver os contratos de autenticação, validação e recuperação, consulte a [referência da API](API.md).

