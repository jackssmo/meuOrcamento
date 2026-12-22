# Meu planejamento pessoal

O painel responde a duas perguntas diferentes. **Disponível** mostra quanto ainda pode sair do saldo atual até o próximo salário. **Próximos salários** compara as entradas e os compromissos de cada período, inclusive os previstos.

Abra **Meu planejamento** na visão geral do celular ou na barra lateral do computador. Os atalhos da tabela usam o caminho `/personal?area=` seguido do identificador. As datas de referência seguem o horário de São Paulo.

| Área | Identificador | O que consultar ou fazer |
| --- | --- | --- |
| Visão geral | `visao` | Conferir disponibilidade diária e semanal, economia, crédito em uso e queda nas parcelas. |
| Salário e PIX | `renda` | Cadastrar previsões, descontar feriados e confirmar o recebimento. |
| Contas | `contas` | Escolher contas padrão, registrar transferências favoritas e comparar o extrato com o saldo atual. |
| Cartões | `cartoes` | Consultar o vencimento de uma nova compra e ajustar o limite temporário. |
| Parcelamentos | `parcelas` | Ver o término de cada série e suas parcelas em aberto. |
| Dívidas | `dividas` | Registrar contratos, pagamentos e a cotação de quitação. |
| Simulador | `simular` | Testar uma compra à vista ou parcelada antes de decidir. |
| Próximos salários | `futuro` | Comparar 12 períodos com e sem o PIX esperado. |
| Dividir compra | `dividir` | Distribuir uma despesa entre categorias. |
| Reservas | `reservas` | Acompanhar metas pelo saldo da conta ou separar valores em envelopes. |
| Patrimônio | `bens` | Atualizar bens, aplicações e a estimativa patrimonial. |
| Backup | `backup` | Baixar, revisar e restaurar dados ou ativar rascunhos offline. |

## Quanto posso gastar até o salário?

Imagine um saldo atual de R$ 2.000, uma fatura de R$ 700 que vence antes do salário, uma conta pendente de R$ 200 e R$ 300 em envelopes. Com dez dias até o próximo pagamento, a conta fica assim.

| Indicador | Cálculo | Resultado |
| --- | --- | ---: |
| Disponível | R$ 2.000 − R$ 700 − R$ 200 − R$ 300 | R$ 800 |
| Por dia | R$ 800 ÷ 10 | R$ 80 |
| Próximos sete dias | R$ 800 × 7 ÷ 10 | R$ 560 |

Uma parcela incluída na fatura entra uma vez. O cálculo considera o saldo acumulado, inclusive lançamentos sem conta. Desconta pendências vencidas, pagamentos futuros e demais compromissos com data anterior ao próximo salário previsto. Se o prazo for inferior a sete dias, a cota semanal cobre apenas os dias restantes. Na falta de um salário futuro, o limite é o início do próximo mês. Um resultado negativo indica o valor que falta para cobrir o plano.

Uma previsão de PIX ainda não confirmada fica fora desse cálculo. Em **Próximos salários**, marque **Incluir PIX previsto** para medir quanto esse recebimento mudaria o resultado de cada período. A opção **Agrupar entre salários** exige a data de início do ciclo atual e as 12 datas seguintes. Sem essa sequência, a tela adota meses civis.

## Como os dados se relacionam

- **Ciclo do orçamento** agrupa os lançamentos conforme a preferência do usuário. Um salário previsto pode mudar de dia por causa de um feriado cadastrado sem alterar os limites do ciclo global.
- **Previsão financeira** parte do saldo de hoje e acumula os compromissos ao longo dos dias. **Próximos salários** calcula o resultado de cada período separadamente.
- **Patrimônio financeiro** em Relatórios reconstrói saldos realizados. **Patrimônio** no planejamento acrescenta os bens e investimentos cadastrados e desconta os compromissos de crédito considerados na estimativa.

## Onde os dados ficam salvos

| Local | Conteúdo | Ao trocar de dispositivo |
| --- | --- | --- |
| PostgreSQL | Lançamentos, contratos, regras, filtros do extrato, leitura de avisos, previsões cadastradas e demais dados financeiros | Entre com a mesma conta. |
| Cópias de recuperação no PostgreSQL | Até 30 cópias diárias e as cópias anteriores a restaurações | Acesse **Backup** na mesma instalação. Para proteger os dados contra perda do banco, baixe também o JSON. |
| Navegador | Preferências do painel, compras favoritas, contas padrão, comparações salvas, grupos de avisos e rascunhos offline | Revise os rascunhos antes de limpar o navegador. Essas configurações não acompanham o JSON financeiro. |

## Etapas 11 a 34

| Fase | Escopo |
| --- | --- |
| Dados | 11 Backup e recuperação · 12 Recebimentos e salário · 13 Conciliação de extratos e faturas · 14 Divisão de despesas e transferências |
| Crédito | 15 Cartões · 16 Parcelamentos · 17 Financiamentos e empréstimos · 18 Comprometimento da renda · 19 Simulador |
| Planejamento | 20 Disponível por dia, semana e ciclo · 21 Regras · 22 Metas e reserva · 23 Indicadores · 24 Insights · 25 Envelopes |
| Experiência | 26 Painel personalizável · 27 Celular · 28 Desktop · 29 Relatórios salvos · 30 Notificações |
| Opcionais | 31 Investimentos · 32 Patrimônio · 33 Integração bancária · 34 Acesso offline |

## Operações e limites

Veja também o [guia do usuário](USER_GUIDE.md), a [instalação](SETUP.md), a [referência da API](API.md), a [arquitetura](ARCHITECTURE.md) e a [comparação com Actual Budget e Securo](COMPARACAO_PROJETOS.md).

### 11 a 14 · Dados e recebimentos

- Em **Backup**, valide uma cópia diária ou o JSON da própria conta. A prévia executa a restauração numa transação revertida. A confirmação exige digitar RESTAURAR e cria uma cópia antes da substituição. O arquivo substitui todos os dados financeiros desse usuário, inclusive os cadastros pessoais. O formato antigo não contém esses cadastros. Use na mesma conta e instalação. Não há mesclagem de bancos nem restauração de senha.
- As 30 últimas cópias diárias ficam no próprio PostgreSQL. São geradas no primeiro acesso autenticado do dia ou na atualização com o aplicativo aberto. Cópias anteriores a uma restauração são mantidas separadamente. Para se proteger de perda do banco, guarde o arquivo JSON em outro local privado. Ele não tem criptografia.
- Em **Salário e PIX**, cadastre o primeiro mês do salário e a conta de entrada. O cálculo usa o último dia de segunda a sexta e desconta os feriados cadastrados nessa área. O ciclo global do orçamento continua com a regra de dias de semana. O PIX usa o dia inicial e o último dia da janela. O último dia entra na previsão.
- Confirme o valor e a data real ou vincule uma receita avulsa já lançada. Evite manter outra recorrência automática para a mesma fonte. O sistema não converte receitas antigas automaticamente. Para reajustar o salário, encerre o período anterior e cadastre outro a partir do mês seguinte.
- Em **Contas**, escolha contas padrão locais, registre transferências favoritas e compare o saldo do extrato com o atual. Em **Transações → Importar**, escolha a conta ou a fatura. Novas compras de fatura entram pendentes. Revise créditos, pagamentos de fatura e sinais. A prévia sugere vínculos por valor, tipo, conta ou cartão e até três dias de diferença. Divergências de valor com mesmo nome e data e possíveis transferências ficam desmarcadas. A confirmação do vínculo preserva a categoria e data manuais. Desfazer o lote desfaz a associação e restaura o pagamento anterior. As linhas criadas pelo lote são excluídas.
- **Dividir compra** distribui um lançamento entre 2 e 50 categorias. A soma precisa fechar em centavos. A fatura, o extrato e o ranking preservam a compra original. Os gastos por categoria e o orçamento usam as partes.

### 15 a 20 · Crédito e projeções

- Em **Cartões**, confira datas de fechamento, limite temporário e vencimentos. Abra a fatura e selecione uma compra para pagar parte ou o total. Para uma antecipação com desconto, informe o valor efetivamente pago e o desconto. Em um pagamento parcial, o sistema cria um registro pago e mantém o restante na parcela original. O estorno reduz o gasto original. Um estorno integral oculta a compra dos totais. Não aplique também o crédito do estorno por importação. Compras divididas ou conciliadas exigem revisão do vínculo antes dessas alterações.
- **Parcelamentos** reúne séries de compras. **Dívidas** cria prestações fixas a partir do primeiro vencimento original, omitindo as que você já pagou. Informe somente contratos ainda não lançados em outro lugar. A entrada e parcelas anteriores são dados históricos do contrato. A soma das prestações em aberto pode diferir do valor de quitação informado pelo banco. Atualize a cotação manualmente após amortizar. A simulação de amortização direta não recalcula juros ou cronograma bancário.
- **Próximos salários** usa períodos entre salários quando há datas suficientes para 12 ciclos. Na falta delas, usa meses civis. O PIX previsto é opcional. As compras pendentes entram pelo vencimento da fatura, os demais gastos pela data registrada. Atrasos em aberto entram no primeiro período. O resultado de cada período é receita menos despesas, sem carregar o saldo anterior.
- **Simulador** calcula parcelas fixas com juros mensais e compara a compra à vista. Ajuste data, cartão e prazo para comparar alternativas. Ao converter, a parte financiada vira lançamento pendente. Registre a entrada à parte.
- Consulte o [exemplo de cálculo do disponível](#quanto-posso-gastar-até-o-salário) para entender como o prazo afeta os valores por dia e por semana.

### 21 a 30 · Organização

- Em **Transações → Regras**, combine texto, tipo, intervalo de valor e cartão. A prévia de importação indica a origem da categoria. A regra atua nas sugestões futuras. Repetir o mesmo texto e tipo substitui a regra.
- **Reservas** acompanha o saldo completo de uma conta por meta automática. As metas manuais em Planejar permanecem independentes. Os envelopes reservam valores manualmente. Atualize o valor após gastar a reserva para não descontar duas vezes. A referência para emergência usa seis vezes a média de gastos registrados nos últimos seis meses civis com dados.
- A visão geral pessoal compara o ritmo de gastos, o crédito em uso, despesas fixas e meses com queda nas parcelas. No painel inicial, **Personalizar painel** move e oculta blocos. Há favoritos para repetir compras e uma opção de ocultar valores visualmente.
- Em **Relatórios**, aplique filtros e salve comparações. Em **Notificações**, escolha quais grupos exibir. Essas preferências, a ordem do painel, contas padrão, favoritos e relatórios salvos ficam neste navegador por usuário. Não fazem parte do arquivo financeiro JSON.

### 31 a 34 · Opcionais

- Em **Patrimônio**, atualize manualmente bens e investimentos. A variação compara o valor informado com o aplicado. Evite repetir investimentos já somados ao saldo bancário. O patrimônio estimado desconta as dívidas informadas e os cartões em aberto.
- O conector Pluggy é opcional e consulta uma conta já autorizada quando se abre a importação. Ele traz os últimos 30 dias de lançamentos efetivados em reais para revisão. Não há movimentação bancária nem confirmação automática de lotes. A configuração fica no [guia de instalação](SETUP.md).
- Em **Backup**, ative rascunhos offline apenas em dispositivo pessoal. Na versão de produção com HTTPS ou localhost, abra o aplicativo online antes do primeiro uso sem rede. A página offline permite registrar novas receitas e despesas sem consultar o histórico. Os rascunhos ficam no navegador sem criptografia. Revise os registros em **Transações → Importar** ao reconectar. Não há edição offline de lançamentos existentes.

Antes de trocar de aparelho, consulte [como restaurar uma cópia](USER_GUIDE.md#restaurar-uma-cópia) e confira os rascunhos pendentes.
