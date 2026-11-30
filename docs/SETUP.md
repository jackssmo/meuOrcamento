# Instalação e execução

## Pré-requisitos

- Node.js compatível com o projeto;
- npm;
- PostgreSQL 14 ou compatível;
- Git.

## 1. Instalar dependências

Na raiz do projeto:

```powershell
cd backend
npm install

cd ..\frontend
npm install
```

## 2. Configurar o backend

Crie `backend/.env`:

```env
PORT=3000
FRONTEND_URL=http://localhost:5173
DB_HOST=localhost
DB_PORT=5433
DB_USER=postgres
DB_PASSWORD=sua_senha
DB_NAME=meu_orcamento
JWT_SECRET=uma_chave_longa_e_secreta
```

Nunca publique o `.env` nem use a chave JWT de desenvolvimento em produção.

Também é possível configurar a conexão com uma URL:

```env
DATABASE_URL=postgres://usuario:senha@host:5432/meu_orcamento
```

Para conexões TLS que validam o certificado (como no Aiven), configure
`DB_SSL_CA` com o caminho local para o certificado CA (`ca.pem`). Se usar
`DATABASE_URL`, adicione `?sslmode=require`; a aplicação exige o certificado CA
quando SSL está habilitado e valida o servidor (`rejectUnauthorized: true`).
Mantenha esse arquivo fora do controle de versão.

Para executar um PostgreSQL local com Docker Compose, use `docker compose up -d db`;
ele ficará disponível em `localhost:5433`.

Execute as migrations:

```powershell
cd backend
npm run migrate
```

## 3. Configurar o frontend

Crie `frontend/.env`:

```env
VITE_API_URL=http://localhost:3000/api
```

Em produção, configure essa variável no serviço do frontend para a URL pública
do backend com o sufixo `/api`, por exemplo:

```env
VITE_API_URL=https://meu-orcamento.onrender.com/api
```

O backend também mantém as rotas sem `/api` por compatibilidade, mas novas
configurações devem usar o prefixo `/api`.

## 4. Iniciar os serviços

Use dois terminais.

Backend:

```powershell
cd backend
npm run dev
```

Frontend:

```powershell
cd frontend
npm run dev
```

Abra `http://localhost:5173`.

## Problemas comuns

### API indisponível

Confirme se o backend está rodando na porta configurada e se `VITE_API_URL` aponta para `/api`.

### Erro de CORS

Em desenvolvimento, use `localhost` ou `127.0.0.1` na porta 5173 e mantenha essa origem em `FRONTEND_URL` quando necessário.

### Banco não atualizado

Execute `npm run migrate` dentro de `backend`.
