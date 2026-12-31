# API — O Irmãozinho

API TypeScript do projeto, em migração a partir de Firebase/Firestore
(`docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`). Fastify + Drizzle + Postgres
(Supabase), containerizada para Google Cloud Run.

Leia `AGENTS.md` na raiz do repositório antes de alterar qualquer coisa aqui.

## Estrutura

```
src/
├── domain/      entidades e regras puras — SEM import de infra, SEM SQL, SEM HTTP
├── ports/       interfaces (repositories, AuthProvider, PaymentGateway, ...)
├── adapters/    implementações dos ports (postgres/, crypto/, payment/)
├── usecases/    orquestração: 1 caso de uso = 1 intenção de negócio
├── http/        rotas, middlewares (authn/authz), paginação, handler de erro
└── db/          schema Drizzle + migrations + seed
```

A seta aponta sempre para dentro: `domain/` não importa de `adapters/`, `http/`
nem `db/` (checado pelo ESLint). SQL vive só em `adapters/postgres/`.

## Banco de dados local

A API só conecta pela **porta do Supavisor em transaction mode (6543)** — a regra
é validada no arranque (`src/config.ts`) e vale em **todo** ambiente, inclusive
nos testes. Por isso o Postgres local também escuta nessa porta, via `PGPORT`:

```bash
docker run --rm -d --name oi-api-test-db \
  -e POSTGRES_PASSWORD=postgres -e PGPORT=6543 -p 6543:6543 postgres:16-alpine
```

```bash
export DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:6543/postgres'
```

## Comandos

| Comando | O que faz |
|---|---|
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint com regras type-aware |
| `npm test` | Suíte completa, **contra Postgres real** |
| `npm run db:generate` | Gera migration a partir do schema Drizzle |
| `npm run db:migrate` | Aplica as migrations |
| `npm run seed:admin` | Cria/atualiza o admin a partir de `ADMIN_EMAIL`/`ADMIN_PASSWORD` |
| `npm run dev` | Sobe com watch |
| `npm run build` | Compila para `dist/` |

Os testes de integração **nunca** usam mock de banco (`AGENTS.md` §5.3).

## Contrato de paginação

Toda rota de listagem devolve envelope explícito, nunca array cru:

```
GET /api/<recurso>?limit=20&cursor=<opaco>

200 { "data": [ ... ], "nextCursor": "<opaco>" | null }
```

- Keyset pagination: `WHERE (created_at, id) < ($cursor)`, ordem decrescente.
- `cursor` é **opaco** — o cliente devolve o que recebeu, sem interpretar.
- `nextCursor: null` significa fim. Não há `total` nem `page`.
- `limit` inválido ou acima do teto (100) é **rejeitado com 400**, nunca corrigido
  em silêncio.

Ver `src/http/pagination.ts`.

## Autorização

**O default é NEGAR.** Toda rota declara `config.authorize`; a ausência da
declaração resulta em 403 e num `error` no log do servidor — nunca em liberação
(`AGENTS.md` §4.1).

```ts
app.get('/api/content', { config: { authorize: PUBLICO } }, handler);
app.post('/api/content', { config: { authorize: SOMENTE_ADMIN } }, handler);
app.get('/api/auth/me', { config: { authorize: AUTENTICADO } }, handler);
```

Ver `src/http/plugins/authorization.ts` e os testes em
`src/http/__tests__/authorization.test.ts`.

## Container

```bash
docker build -t oirmaozinho-api:dev .
docker run --rm -p 8080:8080 \
  -e DATABASE_URL="postgresql://postgres:postgres@HOST:6543/postgres" \
  oirmaozinho-api:dev
curl -s localhost:8080/api/health
```

A imagem final não roda como root e não carrega devDependencies.

## Segredos

Nada de credencial no repositório (`AGENTS.md` §6.2). Em produção, tudo vem do
**GCP Secret Manager**, montado no Cloud Run. Localmente, de um `.env` que está
no `.gitignore` — use `.env.example` como molde.

A role Postgres usada pela API é **dedicada e de menor privilégio** — nunca
`postgres`, nunca `service_role` (`AGENTS.md` §4.2).
