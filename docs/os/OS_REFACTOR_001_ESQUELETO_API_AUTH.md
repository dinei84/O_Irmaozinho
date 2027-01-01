# OS_REFACTOR_001 — Esqueleto da API + autenticação

**Status:** ✅ **Concluída e aprovada** — mergeada em `release` (`--no-ff`, `35b8b05`)
em 2026-12-31. **20 de 20 itens do DoD** — o último, "CI verde", fechou em 2027-01-01 com
`release` no remoto (API CI e CI do SPA verdes), ao custo de duas correções de ambiente
registradas em DT-16 e no `ci.yml`.
Relatório: `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_001.md`.
**Branch:** criar `feature/os-refactor-001-esqueleto-api` a partir de `release` — nunca em
`main` nem `release` (`AGENTS.md` §9.7). **Passo zero, antes de qualquer edição**, e sempre
depois de `git pull --ff-only` em `release`.
**Porte:** G
**Fonte:** `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md` — Fase 1. Decisões D-01..D-15.
**Paralelismo:** **proibido.** Esta OS é caminho crítico (`AGENTS.md` §0.2). Um agente só,
até o esqueleto existir.

---

## Contexto e motivação

Esta é a primeira OS de código da refatoração. Ela não entrega nenhuma funcionalidade de
produto — entrega o **chão** sobre o qual as Fases 2 a 4 vão construir. Se o padrão
estabelecido aqui estiver torto, ele será copiado três vezes.

A Fase 0 (governança) já foi concluída pelo CTO: `AGENTS.md` v2.0 e `PROJECT_CONTEXT.md`
v2.0 descrevem a arquitetura alvo, e a proibição de Postgres que existia na v1.3 foi
revogada. **Leia `AGENTS.md` §2.0 antes de qualquer coisa** — as duas stacks coexistem, e
esta OS trabalha inteiramente na nova.

> ⚠️ **O item de maior risco desta OS é o middleware de autorização.** Na arquitetura
> antiga, o perímetro eram 426 linhas de `firestore.rules`. Na nova, ele é código — e uma
> regra esquecida **não falha em teste nenhum, ela simplesmente libera**. Por isso o
> default do middleware é **negar**, e por isso o DoD exige teste de negação. Não é
> formalidade: é o motivo pelo qual esta OS é classificada como G e não M.

---

## Decisões já tomadas (não reabrir — `AGENTS.md` §9.8)

Fechadas pelo CTO ao emitir esta OS e registradas no plano:

| ID | Decisão |
|---|---|
| D-13 | **Fastify + Zod.** Fastify pela maturidade, suporte TS de primeira classe, encapsulamento por plugin e hook único de erro (serve §3.2). Zod para validação no limite (serve §3.1). Não usar Express, Hono, NestJS ou JSON Schema puro |
| D-14 | **Sessão opaca em cookie `httpOnly`**, persistida em tabela `sessions`; hash de senha com **argon2id**. Opaca e não JWT porque dá revogação imediata e dispensa rotação de segredo — a escolha conservadora de `AGENTS.md` §8.1. Ao nosso volume, uma consulta indexada por requisição é irrelevante |
| D-15 | **`users.role` como enum do Postgres**, não tabela separada. Duas roles não justificam junção; é tabela do mesmo jeito, satisfazendo §4.3 sem cerimônia (espírito de D-11) |

---

## Escopo

### 1. Estrutura e configuração base

Criar `api/` exatamente conforme `AGENTS.md` §2.2 — `domain/`, `ports/`, `adapters/`,
`usecases/`, `http/`, `db/`. Pastas vazias nesta OS são aceitáveis e esperadas: a estrutura
é parte da entrega.

- TypeScript em **`strict: true`**, sem `any` implícito, sem `skipLibCheck` mascarando erro
  do nosso próprio código.
- `api/` tem seu próprio `package.json` e `tsconfig.json` — não compartilha com o SPA.
- Lint configurado em `api/`. (Observação: `functions/` nunca teve config de ESLint — DT-08.
  Não herdar esse buraco na pasta nova.)

### 2. Banco: schema inicial e migrations

Drizzle (D-08). **Apenas o que o auth exige** — nenhuma tabela de domínio nesta OS:

- `users` — id, email (único, cidadão de primeira classe), `password_hash`,
  `role` (enum: `admin` | `user`, default `user`), `created_at`, `updated_at`
- `sessions` — id/token, `user_id` (FK com `ON DELETE CASCADE`), `expires_at`,
  `created_at`, e índice em `expires_at` para a limpeza

Obrigatório em toda tabela (`AGENTS.md` §3.3): `NOT NULL` onde aplicável, `CHECK` onde
houver domínio restrito, `FOREIGN KEY`, `UNIQUE`. **Tipos derivados do schema**
(`InferSelectModel`/`InferInsertModel`) — nunca escritos à mão em paralelo ao DDL.

Migration inicial versionada e aplicável do zero num banco vazio.

### 3. Conexão: Supavisor

A API conecta pelo **Supavisor em transaction mode, porta 6543** (`AGENTS.md` §3.5).
**Nunca** 5432.

Consequência que precisa estar respeitada no código, não só documentada: nada de prepared
statements nomeados, `SET` de sessão ou advisory locks de sessão. Configurar o driver
coerentemente com isso (no `postgres-js`, desativar prepared statements).

### 4. HTTP: autenticação e autorização

- `POST /api/auth/login` — valida credenciais, cria sessão, devolve cookie `httpOnly`,
  `Secure`, `SameSite=Lax`
- `POST /api/auth/logout` — invalida a sessão no banco (não só o cookie)
- `GET /api/auth/me` — devolve o usuário da sessão
- Middleware de **autenticação**: resolve a sessão a partir do cookie
- Middleware de **autorização**: **nega por default**. Rota pública declara que é pública
  explicitamente; a ausência de declaração resulta em negação, não em liberação
  (`AGENTS.md` §4.1)
- Handler único de erro traduzindo erro de domínio → status HTTP (`AGENTS.md` §3.2).
  **Nunca** vazar mensagem do banco, stack trace ou nome de tabela para o cliente
- Rate limiting no login (tentativa de força bruta)

### 5. Envelope de paginação

Mesmo sem nenhuma listagem nesta OS, o **helper e o tipo** do envelope
(`{ data, nextCursor }`) ficam prontos e documentados, com keyset pagination
(`AGENTS.md` §3.4). Razão de estar aqui e não na Fase 2: mudar o formato do envelope depois
é breaking change em todo consumidor — ele precisa nascer antes do primeiro endpoint de
listagem, não junto com ele.

### 6. `GET /api/health`

Público (declarado). Deve **verificar a conectividade real com o banco**, não devolver
`200` fixo — um health check que não checa nada é pior que nenhum, porque dá falsa
confiança no deploy.

### 7. Dockerfile

Dockerfile próprio (D-09), multi-stage, imagem final sem devDependencies e **sem rodar como
root**. Precisa buildar e subir localmente com `docker run`, respondendo em `/api/health`.

### 8. CI

Workflow que, em cada push: instala, faz lint, type-check, aplica as migrations num
**Postgres real em service container** e roda os testes de integração. **Nunca mock de
banco** em teste de autorização (`AGENTS.md` §5.3).

### 9. Seed do usuário administrador

Script que cria o usuário admin a partir de **variáveis de ambiente**, nunca de valor
hardcoded. Senha jamais no repositório, no log do CI ou no relatório de execução
(`AGENTS.md` §6.2).

### 10. Investigação de D-12 — pendência herdada

Verificar e **reportar** (não implementar): as regiões suportadas no `rewrite` de Firebase
Hosting → Cloud Run são compatíveis com a co-locação de região exigida por D-05
(Cloud Run na mesma região do projeto Supabase)?

O relatório deve trazer a lista de regiões suportadas, com a fonte, e dizer se há conflito.
**Se houver, não escolher** — é decisão do PO entre same-origin e latência
(`AGENTS.md` §8.2).

---

## Fora de escopo — não fazer

Listado porque a tentação é real numa OS de esqueleto:

- ❌ **Qualquer entidade de domínio**: `content`, `comments`, `likes`, `products`,
  `suppliers`, `orders`. Nem tabela, nem rota, nem tipo. São as Fases 2 a 4
- ❌ **Qualquer alteração em `src/`** (o SPA). O cliente continua falando com o Firestore
  nesta fase; integrá-lo é a Fase 2
- ❌ **Qualquer remoção de código Firebase** — é a Fase 5 (`AGENTS.md` §2.4)
- ❌ **Migração de dado algum**
- ❌ **Provisionar Cloud Run, Supabase ou Secret Manager** — exige credencial e passo
  humano, vai em OS própria. Esta OS entrega imagem que builda e CI verde
- ❌ **"Melhorar de passagem"** qualquer coisa em `functions/`, `src/` ou `firestore.rules`
  (`AGENTS.md` §2.0 regra 2)

---

## Restrições

- Nenhum `import` de `adapters/`, `http/` ou `db/` dentro de `domain/`. A seta aponta
  sempre para dentro (`AGENTS.md` §2.2)
- Nenhum SQL fora de `adapters/postgres/`
- Nenhuma chave de Supabase, credencial de Postgres ou service account commitada
- Nenhuma chave do Supabase em qualquer arquivo sob `src/` (`AGENTS.md` §4.2)
- Baseline do frontend **intocada**: `npx vitest run` continua em 343/343. Esta OS não
  altera nenhum teste existente

---

## Definition of Done

- [ ] `git branch --show-current` = `feature/os-refactor-001-esqueleto-api` antes da 1ª edição,
      criada a partir de `release` atualizado
- [ ] Estrutura `api/` conforme `AGENTS.md` §2.2
- [ ] `tsconfig` em `strict: true`; type-check limpo
- [ ] Migration inicial aplica do zero em banco vazio; `users` e `sessions` com constraints
- [ ] Tipos derivados do schema, não escritos à mão
- [ ] Conexão via Supavisor 6543, prepared statements desativados
- [ ] `login` / `logout` / `me` funcionando, cookie `httpOnly` + `Secure` + `SameSite`
- [ ] **Middleware de autorização nega por default** — com teste provando
- [ ] Handler único de erro; nenhuma mensagem de banco vazando
- [ ] Rate limiting no login
- [ ] Helper e tipo do envelope de paginação prontos e documentados
- [ ] `GET /api/health` verificando o banco de verdade
- [ ] `docker build` + `docker run` respondendo em `/api/health`
- [ ] CI verde com Postgres em container
- [ ] Seed do admin por variável de ambiente, sem segredo no repositório
- [ ] Investigação de D-12 reportada, com fonte
- [ ] `npx vitest run` (frontend) — **343/343**, sem regressão
- [ ] `npx vite build` — limpo
- [ ] `PROJECT_STATE.md` atualizado
- [ ] Commits separados por intenção lógica (`AGENTS.md` §9.4)
- [ ] Relatório em `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_001.md` com a
      **tabela de autorização** de §6.3 preenchida

### Prova exigida no report

Prova **reexecutável**, não afirmação:

- `grep -rn "5432" api/` → só pode aparecer em comentário explicando por que não se usa
- `grep -rn "supabase" src/ --include=*.js --include=*.jsx` → **vazio**
- Teste de negação por default: nome do teste + output literal mostrando-o passando
- Output literal de `docker build` e do `curl` em `/api/health` do container rodando
- Output literal de **2 execuções consecutivas** da suíte da API (`AGENTS.md` §9.2)
- Output literal de `npx vitest run` do frontend (343/343)
- Link/ID da execução do CI

### Limite honesto desta OS

Nada aqui é verificado em produção: não há Cloud Run provisionado, nem projeto Supabase
real. A prova é **local + CI**, e o relatório deve dizer isso com todas as letras — marcar
como verificado em ambiente real o que só rodou em container local é a falta do
`AGENTS.md` §9.5.

Também não há nenhum consumidor desta API ainda: o SPA segue no Firestore. O primeiro
cliente real aparece na Fase 2, e é ela que vai provar se o envelope de paginação e o
formato de erro escolhidos aqui sobrevivem ao contato com a tela.

---

*Emitida pelo CTO em 2026-12-31.*
