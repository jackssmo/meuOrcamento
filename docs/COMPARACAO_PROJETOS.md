# Meu Orçamento, Actual Budget e Securo

Revisão de 22/12/2026. A comparação considera o Meu Orçamento com a migração 016 e as cópias locais em `referencias/actual` e `referencias/securo`. O foco é o uso individual, com salário mensal, PIX de data variável, várias faturas e contratos em aberto. Os recursos experimentais estão identificados. Esta análise descreve funcionalidades e não mede desempenho.

## Onde cada projeto se destaca

| Projeto | Pergunta que orienta o uso | Consequência para quem usa |
| --- | --- | --- |
| **Meu Orçamento** | Quanto posso gastar até o próximo salário e quando vencem minhas contas? | O ciclo salarial, as parcelas, as faturas e o calendário organizam a rotina em reais. |
| **Actual Budget** | Quanto do dinheiro que tenho já está reservado para cada finalidade? | O orçamento por envelopes distribui recursos existentes. A conciliação ajuda a manter a base desse cálculo confiável. |
| **Securo** | Como estão minhas contas, investimentos, dívidas e objetivos em conjunto? | Integrações bancárias, ativos, moedas e espaços compartilhados ampliam o alcance do acompanhamento. |

O Meu Orçamento adotou a conferência do extrato, a divisão de compras e a organização do painel. O [planejamento pessoal](PLANO_PESSOAL.md) reúne essas funções com o calendário salarial e o simulador. As diferenças mais relevantes hoje são o grau de automação das reservas, a profundidade da conciliação e o que funciona sem rede.

## Comparação funcional

| Área | Meu Orçamento | Actual Budget | Securo |
| --- | --- | --- | --- |
| Orçamento | Limites por categoria, alertas em 80% e 100%, sobras e redistribuição. Envelopes manuais reduzem o disponível. | Envelopes com saldo a distribuir e opção de orçamento tradicional por acompanhamento. | Limites mensais ou recorrentes por categoria, com moeda e espaço de trabalho. |
| Datas | Ciclo configurável, salário com feriados cadastrados e PIX por intervalo. Calendário civil e faturas têm datas próprias. | Organização por mês, recursos disponíveis, agendamentos e saldos carregados entre meses. | Permite separar a data bancária da data usada em relatórios e alternar a visão no calendário. |
| Cartões | Fechamento, limite temporário, parcelas, pagamento parcial, antecipação, estorno e simulação da compra. | Cartão como conta de crédito. Pagamento por transferência e tratamento específico para dívida carregada. | Controle de faturas, créditos, estornos e previsão da saída de caixa. |
| Recorrências e previsão | Séries, pausas, detecção de assinaturas e projeções até 12 meses. Comparação de períodos entre salários, com PIX opcional. | Agendamentos e relatório experimental de previsão que pode utilizar histórico, agendamentos ou planos do orçamento tradicional. | Detecção de padrões por intervalo, acompanhamento de mudanças de preço e projeção diária de 7 a 365 dias. |
| Metas | Aportes e retiradas manuais em Metas. Em Reservas, o saldo de uma conta pode acompanhar o objetivo. | Planejamento de reservas por categoria. Modelos e automações de orçamento aparecem como experimentais na cópia analisada. | Progresso manual ou acompanhado por conta, ativo, grupo de ativos ou patrimônio. |
| Importação | CSV, OFX, XLS e XLSX, prévia de extrato ou fatura, sugestões de vínculo e reversão de lote. | CSV, OFX, QFX, QIF e CAMT, com tentativa de associar lançamentos já existentes. | CSV, OFX, QIF e CAMT documentados, além de sincronização via provedores. |
| Conferência bancária | Vínculos por valor e proximidade de data, avisos de divergências e comparação de saldo informada pelo usuário. | Distingue lançamentos compensados e pendentes de conferência, compara o saldo com o banco e registra a conciliação. | Regras de correspondência, sugestões para revisão e histórico de decisões, inclusive para pares de transferências. |
| Divisão de compras | Uma despesa pode ter de 2 a 50 partes por categoria. A fatura mantém a linha original. | Uma transação pode ser dividida em várias partes categorizadas. | Linhas por categoria com soma exata e mecanismo separado de divisão entre pessoas. |
| Automações | Regras por texto, tipo, valor e cartão, histórico, sugestões, edição em lote, filtros e avisos configuráveis. | Condições e ações sobre favorecido, categoria, notas e transferências, com criação de regras pelo uso. | Condições e ações combináveis, prévia da regra sem gravação e preferências de notificação por pessoa. |
| Relatórios | Comparações por período, conta e cartão, ranking, economia, PDF e comparações salvas no navegador. | Relatórios personalizados e salvos em painel, com diferentes gráficos e tabelas. | Relatórios de fluxo, patrimônio e desempenho de investimentos comparado a índices. |
| Patrimônio | Saldo realizado nos relatórios. Estimativa com bens, investimentos e dívidas manuais no planejamento. | Contas fora do orçamento permitem acompanhar, por exemplo, investimentos e financiamentos sem aumentar o valor a distribuir. | Ativos, passivos, valorização, carteira e conversão de moedas. |
| Recuperação | Backup financeiro por usuário, cópias diárias, prévia e restauração na mesma instalação. | Backup do orçamento e restauração por importação do arquivo. | Configuração e execução de backups, prévia e restauração de arquivo enviado ou armazenado. |

## Diferenças que afetam o uso diário

### Conferir um pagamento previsto

Uma conta de internet de R$ 120 vence no dia 10 e o banco identifica o débito como “PAGTO TELECOM” no dia 11. No Meu Orçamento, a prévia pode sugerir o vínculo mesmo com a descrição diferente. Ao aceitar, a compra conserva a data e a categoria. Desfazer a importação preserva o lançamento manual.

O Actual também permite conferir o saldo compensado e fechar a conciliação da conta. O Securo mantém uma fila de sugestões e um histórico de decisões. No Meu Orçamento, a conferência de saldo compara o valor informado com o saldo atual. Não há fechamento de período que impeça edições posteriores.

### Dividir uma compra parcelada

Se uma parcela de R$ 250 reúne R$ 190 de alimentos e R$ 60 de higiene, o Meu Orçamento distribui os valores entre categorias sem duplicar a saída na fatura. Assim como o Actual e o Securo, preserva a transação de origem. A divisão vale para a parcela selecionada. A repartição entre várias pessoas do Securo fica fora do escopo individual.

### Reservar dinheiro

Com R$ 2.000 disponíveis e R$ 2.500 em limites por categoria, o plano pode depender de R$ 500 de receita futura. O Actual evidencia a cobertura durante a distribuição do saldo. No Meu Orçamento, os limites controlam gastos e os envelopes reduzem o disponível separadamente. Depois de usar o dinheiro reservado, é preciso atualizar o envelope para evitar um desconto em duplicidade.

### Acompanhar uma meta

Uma reserva em conta dedicada passa de R$ 3.000 para R$ 3.200 após um depósito de R$ 200. Em **Reservas**, o novo saldo aparece na meta automática. Em **Metas**, o usuário controla os aportes e retiradas. O Securo também permite acompanhar ativos, grupos de ativos e o patrimônio como fontes de progresso.

## Interface e arquitetura

| Aspecto | Meu Orçamento | Actual Budget | Securo |
| --- | --- | --- | --- |
| Interface | Painel com blocos configuráveis por dispositivo, menu lateral no desktop e abas inferiores no celular. | Foco na grade de orçamento, extrato por conta e relatórios configuráveis. | Painel de blocos reorganizáveis, com conteúdo conforme o espaço e os módulos disponíveis. |
| Dados e acesso | React, Vite e TanStack Query, API Express em TypeScript e PostgreSQL. Dados financeiros separados por usuário. | Dados locais com sincronização entre dispositivos, servidor de sincronização e cliente desktop. | React e Vite, API Python com FastAPI, SQLAlchemy e PostgreSQL. Espaços com membros e papéis. |
| Integrações | Revisão de arquivos ou consulta opcional via Pluggy a uma conta autorizada. Rascunhos locais para uso offline. | Sincronização bancária opcional, incluindo Pluggy, e API para automações. | Provedores como Pluggy, Enable Banking e SimpleFIN, além de extensões. |

## Limites atuais e possíveis evoluções

| Necessidade | Comportamento atual | Possível evolução |
| --- | --- | --- |
| Recuperar o histórico se o servidor falhar | As cópias diárias ficam no banco principal. O JSON pode ser baixado para outro local. | Automatizar uma cópia externa e testar a recuperação em instalação isolada. |
| Evitar duplicidade na fatura | A prévia sugere candidatos. A revisão de pagamentos da própria fatura e estornos cabe ao usuário. | Associar explicitamente o débito bancário à quitação da fatura. |
| Acompanhar financiamentos | O contrato gera prestações fixas. A cotação de quitação é manual. | Recalcular prazos e juros com base em regras específicas de cada contrato. |
| Acompanhar investimentos | O usuário informa o valor aplicado e o valor atual. | Registrar histórico de cotações e aportes para medir a rentabilidade ao longo do tempo. |
| Trabalhar sem conexão | O navegador guarda rascunhos para revisão posterior. | Disponibilizar histórico local e resolver conflitos de edição entre dispositivos. |

Esses itens são possibilidades de evolução. As instruções de uso estão no [guia do usuário](USER_GUIDE.md). A [arquitetura](ARCHITECTURE.md) detalha o que é calculado pelo banco e pelo navegador.

## Evidências para revisão

- **Meu Orçamento** — [Guia de uso](USER_GUIDE.md), [arquitetura](ARCHITECTURE.md), [importação e duplicidades](../backend/src/repositories/ImportRepository.ts), [ferramentas e backup](../backend/src/repositories/DataToolsRepository.ts), [orçamento](../backend/src/repositories/BudgetRepository.ts), [metas](../backend/src/repositories/GoalRepository.ts), [previsão](../backend/src/repositories/TimelineRepository.ts), [relatórios](../backend/src/repositories/ReportRepository.ts) e [navegação](../frontend/src/components/layout/AppLayout.tsx).
- **Planejamento pessoal** — [cadastros e recebimentos](../backend/src/repositories/PersonalRepository.ts), [recuperação](../backend/src/repositories/RecoveryRepository.ts), [projeções e simulador](../frontend/src/utils/personal.ts) e [conector bancário](../backend/src/services/BankFeed.ts).
- **Actual Budget** — em `referencias/actual/packages/docs/docs/`, consultar `budgeting/index.md`, `getting-started/tracking-budget.md`, `accounts/reconciliation.md`, `transactions/importing.md`, `transactions/split-transactions.md`, `budgeting/rules/index.md`, `reports/custom-reports.md`, `experimental/balance-forecast-report.md` e `backup-restore/restore.md`.
- **Securo** — em `referencias/securo/`, consultar `README.md` e `frontend/src/pages/dashboard.tsx`. Em `backend/app/`, consultar `api/reconciliation.py`, `api/backups.py`, `api/forecast.py`, `services/category_line_service.py`, `services/goal_service.py`, `services/rule_service.py` e `models/budget.py`.

Os caminhos das referências são locais. A pasta `referencias` é ignorada pelo Git.
