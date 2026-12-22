# Documentação do Meu Orçamento

O **Meu Orçamento** é um sistema pessoal de controle financeiro. Ele permite registrar receitas e despesas, acompanhar o saldo mensal, visualizar a evolução anual e analisar os gastos por categoria.

> O projeto foi pensado para uso individual. O banco possui `user_id` em todos os dados financeiros para manter a separação e a segurança dos lançamentos.

## Desenvolvimento local

Após a [configuração inicial](./docs/SETUP.md), execute `npm run dev` na raiz para iniciar o backend e o frontend juntos. Use `Ctrl+C` para encerrar os dois.

## Documentação

- [Instalação e execução](./docs/SETUP.md)
- [Guia de uso](./docs/USER_GUIDE.md)
- [Arquitetura](./docs/ARCHITECTURE.md)
- [Referência da API](./docs/API.md)

## Funcionalidades

- Cadastro, login com JWT e edição do perfil.
- Receitas, despesas, categorias personalizadas e controle de pagamento.
- Parcelamento com distribuição dos centavos.
- Receitas e despesas recorrentes com quatro frequências, pausa e retomada.
- Assinaturas com estimativas mensais e anuais, alertas de duplicidade e lembretes no painel.
- Busca e filtros por período, tipo, categoria, cartão e situação de pagamento.
- Cartões com limites, fechamento e vencimento por cartão, consulta de lançamentos e quitação de faturas.
- Contas com saldo inicial e atual, filtro de lançamentos e histórico de transferências internas.
- Orçamentos por categoria com alertas, sugestões, transferência de limites e acúmulo de sobras.
- [Planejamento pessoal](docs/PLANO_PESSOAL.md) com salário e PIX previstos, cartões, dívidas, simulador, reservas, backups e rascunhos offline.
- Importação de CSV, OFX, XLS e XLSX com prévia, detecção de duplicidades e reversão por lote. Exportação CSV e backup financeiro JSON.
- Ferramentas do extrato com regras de categorização, sugestões, filtros salvos, edição em lote e central de notificações.
- Relatórios com comparação de períodos, evolução patrimonial, economia, maiores despesas e exportação em PDF.
- Calendário mensal com lançamentos por dia, recorrências, vencimentos de fatura e cadastro direto.
- Previsão diária de saldo para 30, 60 e 90 dias ou 12 meses, com alerta de saldo negativo.
- Metas com conta vinculada, cores, ícones, histórico de aportes e retiradas, valor mensal sugerido e data de conclusão.
- Resumo mensal, evolução anual e gastos por categoria.
- Painel para desktop com comparação diária entre meses e interface adaptada para celular.

## Verificação

Execute os comandos na raiz do projeto. Os testes de integração usam PostgreSQL em memória.

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

## Estrutura do repositório

```text
backend/
  migrations/       Scripts versionados do PostgreSQL
  src/
    config/          Ambiente e conexão com banco
    controllers/     Entrada HTTP
    middleware/      Autenticação, erros e 404
    models/          Tipos de domínio
    repositories/    Persistência no PostgreSQL
    routes/          Rotas Express
    scripts/         Comandos administrativos
    services/        Regras de negócio
    utils/           Funções reutilizáveis e testes
    validators/      Schemas Zod
frontend/
  public/            Arquivos públicos e favicon
  src/
    components/      Componentes reutilizáveis
    pages/           Login, cadastro, painel, transações, planejamento e ajustes
    hooks/           Consultas, mutações e estado da interface
    services/        Cliente HTTP e cache de dados financeiros
    types/           Tipos TypeScript
    utils/           Formatadores e totais de cartões
  tests/             Testes de cálculos, datas e cache
docs/                Documentação do projeto
```
