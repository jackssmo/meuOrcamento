# Instalação e execução

## Pré-requisitos

- Node.js 24 recomendado. Os testes do frontend importam TypeScript diretamente e a versão de Vite instalada exige Node.js `^20.19.0 || >=22.12.0`.
- npm e Git.
- Um banco PostgreSQL acessível. O serviço local do Docker Compose usa PostgreSQL 16. Docker é opcional quando já existe um banco configurado.

**Para atualizar uma instalação existente**, preserve os arquivos `.env`, atualize as dependências, confira o banco de destino e execute o comando da seção 3. Se a migração 016 já estiver registrada, o comando a ignora.

## 1. Instalar dependências

Execute os comandos na raiz do projeto. Os exemplos usam PowerShell. Se a política local bloquear `npm.ps1`, substitua `npm` por `npm.cmd`. O comando `npm ci` reinstala as dependências conforme os arquivos de lock e substitui o conteúdo de `node_modules`.

```powershell
npm ci
npm --prefix backend ci
npm --prefix frontend ci
```

## 2. Configurar o backend

Se ainda não houver um arquivo local, copie o modelo.

```powershell
if (-not (Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

Em `backend/.env`, defina `JWT_SECRET` com uma chave longa e aleatória e ajuste as credenciais do PostgreSQL. Nunca publique o `.env` nem use a chave JWT de desenvolvimento em produção.

Configure uma das duas formas de acesso ao banco. A variável `DATABASE_URL` tem prioridade sobre `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` e `DB_NAME`. Se usar os campos separados, a porta padrão é 5432.

Exemplo de URL local com credenciais fictícias

```env
DATABASE_URL=postgres://usuario:senha@localhost:5432/meu_orcamento
```

Para a Neon, use `sslmode=require` na `DATABASE_URL` ou `DB_SSL=true` e deixe `DB_SSL_CA` sem definir. O Node.js valida o certificado do servidor com as autoridades de confiança padrão.

Se o provedor exigir uma autoridade certificadora privada, defina `DB_SSL_CA` com o caminho do arquivo PEM fornecido por ele. Caminhos relativos partem de `backend/`. Mantenha esse arquivo fora do controle de versão.

Para usar o PostgreSQL local do projeto, execute `docker compose -f backend/docker-compose.yml up -d db` e configure as credenciais correspondentes no arquivo local. O banco ficará disponível em `localhost:5433`.

## 3. Aplicar as migrações

Confira o banco de destino e faça uma cópia antes de atualizar uma instalação com dados. Execute na raiz do projeto, antes de iniciar a nova versão da API.

```powershell
npm --prefix backend run migrate
```

O comando percorre os arquivos de `backend/migrations/` em ordem, executa cada migração pendente em uma transação e registra o nome em `schema_migrations`. Não é preciso executar arquivos SQL individualmente.

| Migração | Alteração |
| --- | --- |
| 001 a 007 | Estrutura inicial, índices, senha, séries de parcelas, cartões, limites e pagamentos. |
| 008 | Transferências internas e vínculos de contas. |
| 009 | Ciclo do orçamento por usuário, com dia 1 como padrão. |
| 010 | Fechamento e vencimento das faturas. Cartões sem configuração mantêm o mês civil. |
| 011 | Último dia de segunda a sexta como início do ciclo. |
| 012 | Recorrências com frequência, pausa e término. Séries antigas preservam o último lançamento previsto. |
| 013 | Acúmulo de sobras por categoria, inicialmente desligado nos limites existentes. |
| 014 | Histórico das metas, conta vinculada e conclusão. Saldos positivos antigos viram movimentos de abertura sem data. |
| 015 | Importação por lotes, regras, filtros e avisos lidos. |
| 016 | Planejamento pessoal, pontos de recuperação, divisão por categoria, conciliação, pagamentos parciais e novas condições de regras. |

Para conferir a instalação sem alterar os dados, execute no editor SQL do banco selecionado.

```sql
SELECT name, applied_at
FROM schema_migrations
ORDER BY name DESC
LIMIT 3;

SELECT to_regclass('personal_items') AS planejamento,
       to_regclass('financial_snapshots') AS copias;
```

Para esta versão, confira o registro `016_personal_finance.sql` e os dois nomes de tabela. Se uma tabela aparecer como `NULL`, confira o banco e o esquema selecionados antes de iniciar a aplicação.

## 4. Configurar o frontend

O modelo usa `http://localhost:3000/api`. Copie-o na primeira instalação.

```powershell
if (-not (Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

Em produção, defina `VITE_API_URL` antes do build com a URL pública do backend e o sufixo `/api`. No backend, defina `FRONTEND_URL` com a origem exata do site, incluindo a porta quando necessário.

```env
VITE_API_URL=https://api.exemplo.com/api
```

O backend também mantém as rotas sem `/api` por compatibilidade, mas novas
configurações devem usar o prefixo `/api`.

## 5. Iniciar os serviços

Na raiz do projeto, inicie a API e o frontend no mesmo terminal.

```powershell
npm run dev
```

Abra `http://localhost:5173`. A API usa `http://localhost:3000` por padrão.
Use `Ctrl+C` para encerrar os dois serviços.

Para iniciar apenas um serviço, use `npm --prefix backend run dev` ou `npm --prefix frontend run dev`.

## 6. Verificar a instalação

Na raiz, rode os testes automatizados, o lint e a compilação. Os testes de integração do backend usam PostgreSQL em memória via PGlite.

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run build
```

Depois do login, abra **Meu planejamento → Backup** e confira se a lista de cópias carrega. Essa consulta cria a cópia diária quando necessário. Para validar um arquivo, use a prévia e escolha **Cancelar**. A confirmação substitui dados reais.

## Integrações opcionais

### Importação via Pluggy

A instalação básica funciona com cadastro manual e arquivos CSV, OFX, XLS e XLSX. Veja como [revisar uma importação](USER_GUIDE.md#importar-lançamentos). Para buscar uma conta corrente já autorizada, siga o [guia do Pluggy](https://docs.pluggy.ai/en/docs/quickstart). Configure as cinco variáveis exclusivamente no ambiente do backend.

| Variável | Valor esperado |
| --- | --- |
| `PLUGGY_USER_ID` | ID do usuário do Meu Orçamento que poderá consultar a conexão. |
| `PLUGGY_LOCAL_ACCOUNT` | ID numérico positivo da conta local que receberá as linhas. |
| `PLUGGY_ACCOUNT_ID` | Identificador da conta externa já vinculada ao provedor. |
| `PLUGGY_CLIENT_ID` | Identificador da aplicação no provedor. |
| `PLUGGY_CLIENT_SECRET` | Segredo da aplicação, mantido fora do Git e do frontend. |

Reinicie a API e abra **Transações → Importar** com a conta indicada. A consulta traz movimentações efetivadas em reais dos últimos 30 dias. O usuário revisa o lote antes de gravar. Deixe as variáveis ausentes para desativar a integração.

### Rascunhos offline

O serviço que abre a página offline é registrado apenas no build de produção. Para testar localmente, rode o build da seção 6, configure `FRONTEND_URL` com a origem da prévia, por exemplo `http://localhost:4173`, reinicie o backend e rode `npm --prefix frontend run preview`. Em produção, use HTTPS.

Entre com conexão, ative **Meu planejamento → Backup → Permitir registro offline** e escolha **Abrir rascunhos**. Após o registro do serviço, uma navegação sem rede abre a página de rascunhos. O histórico financeiro continua dependendo da API. Ao reconectar, revise os itens em **Transações → Importar**.

## Problemas comuns

### API indisponível

Confirme se o backend está rodando na porta configurada e se `VITE_API_URL` aponta para `/api`.

### Erro de CORS

Em desenvolvimento, use `localhost` ou `127.0.0.1` na porta 5173 e mantenha essa origem em `FRONTEND_URL` quando necessário.

### Banco não atualizado

Confirme se a API e o comando de migração apontam para o mesmo banco. Execute `npm --prefix backend run migrate` na raiz e confira as duas consultas da seção 3. Preserve os registros de `schema_migrations`.

### A cópia diária não apareceu

Verifique o acesso autenticado a `GET /api/financial/tools/snapshots` e a existência de `financial_snapshots`. A geração depende de acesso ao sistema e considera a data em São Paulo. Não há um processo independente executando à meia-noite.

### O arquivo não abre na importação

O extrato usa CSV, OFX ou Excel. Um backup financeiro JSON deve ser aberto em **Meu planejamento → Backup → Validar arquivo local**. Consulte o [guia de recuperação](USER_GUIDE.md#restaurar-uma-cópia) antes de confirmar.
