# Execution Report — OS_REFACTOR_001 (Esqueleto da API + autenticação)

**Branch:** `feature/os-refactor-001-esqueleto-api` (criada a partir de `release`, commit `2f6456d`)
**Porte:** G | **Data:** 2026-12-31
**Commits:** 16 (`7afceca` … `efcd0b2`) — nenhum merge feito pelo agente
**Arquivos:** 66 novos, 10.030 inserções. Diff restrito a `api/` e `.github/workflows/api-ci.yml`

> ### ⚠️ Limite honesto desta OS — leia antes dos resultados
>
> **Nada aqui foi verificado em ambiente real.** Não há Cloud Run provisionado nem
> projeto Supabase: isso é explicitamente fora de escopo. Toda a prova é **local**,
> contra um container Postgres na máquina de desenvolvimento.
>
> **O CI nunca executou.** `release` não tem remoto e a OS proíbe `push`, então
> **não existe run de CI para citar** — o item "Link/ID da execução do CI" da seção
> "Prova exigida" **não foi cumprido**, e não há como cumpri-lo nesta OS. O
> workflow foi escrito e teve o YAML validado, e os mesmos comandos que ele executa
> foram rodados localmente, um a um. Isso não é a mesma coisa que CI verde.
>
> **Não há nenhum consumidor desta API.** O SPA segue inteiramente no Firestore. O
> envelope de paginação e o formato de erro escolhidos aqui ainda não encostaram
> numa tela.
>
> Nenhuma verificação manual em navegador foi feita, porque não há nada para abrir.

---

## Escopo implementado

- [x] Esqueleto `api/` em TypeScript `strict`, com ferramental próprio — `7afceca`
- [x] Entidades de domínio de auth, erros tipados, tipos de paginação — `8b25ffc`
- [x] Ports (repositories, AuthProvider, PaymentGateway, Storage, Mail) — `3d6ab9b`
- [x] Conexão pelo Supavisor em transaction mode, prepared statements off — `c824514`
- [x] Schema `users`/`sessions` + migration inicial, com constraints — `1777fbc`
- [x] argon2id + gerador de token opaco de sessão — `7313441`
- [x] Repositórios Postgres de `users` e `sessions` — `b014171`
- [x] Use-cases de login, logout e sessão corrente — `5694d00`
- [x] Handler único de erro — `8cff067`
- [x] **Middleware de autorização que nega por default** — `1777770`
- [x] Helper e contrato do envelope de paginação keyset — `25dfd67`
- [x] Rotas `/api/health` e `/api/auth/*`, composição e entrypoint — `f154a85`
- [x] Suíte de integração contra Postgres real — `7e18a2f`
- [x] Seed do admin por variável de ambiente — `d14ee0a`
- [x] Dockerfile multi-stage, sem devDependencies, sem root — `7e5f89c`
- [x] Workflow de CI com Postgres em service container — `efcd0b2` *(nunca executado)*

---

## Rotas / Migrations / Ports criados ou alterados

| Tipo | Nome | Status |
|---|---|---|
| Rota (GET) | `/api/health` | ✅ Criada |
| Rota (POST) | `/api/auth/login` | ✅ Criada |
| Rota (POST) | `/api/auth/logout` | ✅ Criada |
| Rota (GET) | `/api/auth/me` | ✅ Criada |
| Migration | `0000_inicial_users_sessions.sql` | ✅ Criada |
| Tabela | `users` (+ enum `user_role`) | ✅ Criada |
| Tabela | `sessions` | ✅ Criada |
| Port | `repositories/UserRepository` | ✅ Criado |
| Port | `repositories/SessionRepository` | ✅ Criado |
| Port | `AuthProvider` (PasswordHasher, SessionTokenGenerator) | ✅ Criado |
| Port | `PaymentGateway`, `StorageProvider`, `MailProvider` | ✅ Declarados sem contrato (ver Observações) |
| Adapter | `postgres/{connection,UserRepositoryPg,SessionRepositoryPg}` | ✅ Criado |
| Adapter | `crypto/{Argon2PasswordHasher,OpaqueSessionTokenGenerator}` | ✅ Criado |
| Use-case | `LoginUser`, `LogoutUser`, `GetCurrentUser` | ✅ Criados |
| Middleware | autenticação + autorização (deny-by-default) | ✅ Criado |
| Middleware | handler único de erro | ✅ Criado |
| CI | `.github/workflows/api-ci.yml` | ✅ Criado (não executado) |

**Nenhuma entidade de domínio foi criada.** `content`, `comments`, `likes`,
`products`, `suppliers` e `orders` não têm tabela, rota nem tipo — as pastas
`domain/{content,comments,catalog,orders}` existem vazias, com `.gitkeep`.

---

## Autorização

**Toda rota declara sua política.** A ausência de declaração resulta em **403**, não
em liberação.

| Rota | Público? | Role exigida | Teste de negação |
|---|---|---|---|
| `GET /api/health` | **sim** (declarado `PUBLICO`) | — | n/a — mas há teste de que continua aberta sem sessão |
| `POST /api/auth/login` | **sim** (declarado `PUBLICO`) | — | ✅ 401 com credencial errada; ✅ 429 após o limite |
| `POST /api/auth/logout` | não | `admin` ou `user` (`AUTENTICADO`) | ✅ 401 sem cookie |
| `GET /api/auth/me` | não | `admin` ou `user` (`AUTENTICADO`) | ✅ 401 sem cookie, com cookie inexistente, com sessão expirada e com sessão revogada |
| *(rota de teste)* `GET/POST /api/_teste/sem-declaracao` | **não declarado** | — | ✅ **403** anônimo, ✅ **403** em POST, ✅ **403 mesmo com sessão de admin válida** |
| *(rota de teste)* `GET /api/_teste/autenticado` | não | `admin` ou `user` | ✅ 401 sem cookie |
| *(rota de teste)* `GET /api/_teste/admin` | não | `admin` (`SOMENTE_ADMIN`) | ✅ 403 com role `user` |
| Qualquer URL sem rota casada | — | — | ✅ 404 (não 403: não há handler para autorizar) |

As três rotas `/api/_teste/*` existem **apenas dentro da suíte de testes**
(registradas pelo harness antes do `ready()`), não no `app.ts` de produção. Elas
cobrem o caso que, por construção, não pode existir em produção: uma rota sem
declaração de autorização.

### Prova do default-negar

**Nome dos testes:** `middleware de autorizacao — default NEGAR > nega rota
registrada SEM config.authorize, mesmo anonima (GET)`, `… tambem para POST`, e
`… mesmo com sessao de ADMIN valida`.

```
 ✓ src/http/__tests__/authorization.test.ts > middleware de autorizacao — default NEGAR > nega rota registrada SEM config.authorize, mesmo anonima (GET)
 ✓ src/http/__tests__/authorization.test.ts > middleware de autorizacao — default NEGAR > nega rota SEM config.authorize tambem para POST
 ✓ src/http/__tests__/authorization.test.ts > middleware de autorizacao — default NEGAR > nega rota SEM config.authorize mesmo com sessao de ADMIN valida
```

Além do 403, a rota sem declaração registra `error` no log do servidor, com URL e
método: esquecer a declaração produz uma rota **quebrada e barulhenta**, que é
detectável, em vez de uma rota **aberta e silenciosa**, que não é.

---

## Testes

- **API:** 95 testes, **95 passando**, 0 falhando — 12 arquivos
- **Frontend:** 343 testes, **343 passando** — baseline de `PROJECT_STATE.md`
  **inalterada**, nenhum teste existente tocado
- `npm run test:rules` **não foi executado**: esta OS não toca `firestore.rules`
  (§9.1 só o exige quando toca), e a camada morre na Fase 5

### Duas execuções consecutivas (AGENTS.md §9.2)

```
########## EXECUCAO 1 ##########

 RUN  v4.1.12 /home/dinei/DEV/O_Irmaozinho/api


 Test Files  12 passed (12)
      Tests  95 passed (95)
   Start at  12:15:19
   Duration  7.57s (transform 121ms, setup 45ms, import 3.79s, tests 2.07s, environment 1ms)
```

```
########## EXECUCAO 2 ##########

 RUN  v4.1.12 /home/dinei/DEV/O_Irmaozinho/api


 Test Files  12 passed (12)
      Tests  95 passed (95)
   Start at  12:15:31
   Duration  7.59s (transform 121ms, setup 45ms, import 3.82s, tests 2.06s, environment 1ms)
```

### Frontend — baseline intacta

```
 ✓ src/pages/admin/__tests__/SupplierEditor.test.jsx  (13 tests) 4513ms

 Test Files  21 passed (21)
      Tests  343 passed (343)
   Start at  12:15:54
   Duration  6.66s (transform 1.81s, setup 7.11s, collect 5.65s, tests 15.96s, environment 12.50s, prepare 2.75s)
```

```
✓ built in 3.08s

PWA v1.3.0
mode      generateSW
precache  117 entries (5263.62 KiB)
files generated
  dist/sw.js
  dist/workbox-dc521307.js
```

O aviso de chunk > 500 kB continua presente e é pré-existente (DT-07).

### Lint e type-check

```
$ npx tsc --noEmit
TYPECHECK OK

$ npx eslint .
LINT_EXIT=0
```

### Tabela explícita de testes (AGENTS.md §9.3)

Todos os 95 são **NOVOS**. Nenhum teste pré-existente do repositório foi alterado,
refatorado ou removido — confirmado por
`git diff --name-only release...HEAD`, que lista apenas `api/` e `.github/`.

| Arquivo | Casos | Status |
|---|---|---|
| `api/src/http/__tests__/authorization.test.ts` | 14 | NOVO |
| `api/src/http/__tests__/authRoutes.test.ts` | 12 | NOVO |
| `api/src/http/__tests__/loginRateLimit.test.ts` | 2 | NOVO |
| `api/src/http/__tests__/health.test.ts` | 3 | NOVO |
| `api/src/http/__tests__/errorHandler.test.ts` | 3 | NOVO |
| `api/src/db/__tests__/constraints.test.ts` | 9 | NOVO |
| `api/src/db/__tests__/seedAdmin.test.ts` | 6 | NOVO |
| `api/src/adapters/postgres/__tests__/keysetPagination.test.ts` | 7 | NOVO |
| `api/src/adapters/crypto/__tests__/Argon2PasswordHasher.test.ts` | 9 | NOVO |
| `api/src/domain/__tests__/pagination.test.ts` | 12 | NOVO |
| `api/src/domain/__tests__/auth.test.ts` | 9 | NOVO |
| `api/src/__tests__/config.test.ts` | 9 | NOVO |

Lista nominal completa dos 95 casos: `npx vitest run --reporter=verbose` em `api/`.

---

## Prova reexecutável exigida pela OS

### `grep -rn "5432" api/`

```
api/src/__tests__/config.test.ts:24:      assertPooledConnection('postgresql://api:senha@db.exemplo:5432/postgres');
api/src/__tests__/config.test.ts:44:      loadConfig({ DATABASE_URL: 'postgresql://api:senha@db.exemplo:5432/postgres' }),
api/src/config.ts:15: * Por que nao a porta de conexao direta do Postgres (5432): o Cloud Run escala
```

*(executado com `--exclude-dir=node_modules`)*

**Leitura honesta deste resultado:** a OS admite a ocorrência "em comentário
explicando por que não se usa". **Uma** das três é exatamente isso (`config.ts:15`).
As outras **duas não são comentários** — são os testes que provam que a porta é
**rejeitada** (`REJEITA a porta de conexao direta do Postgres` e `falha quando
DATABASE_URL nao usa a porta do pooler`). Não há caminho de código que *use* a
porta direta: a validação é pela porta do pooler (`parsed.port !== '6543'`), e o
número só aparece como entrada de teste negativo. Fica registrado para o CTO julgar
em vez de ser apresentado como conformidade literal.

### `grep -rn "supabase" src/ --include=*.js --include=*.jsx`

```
(vazio — exit code 1)
```

Guard equivalente rodando no CI (`grep -rniE 'supabase|service_role' src/`), executado agora:

```
OK: nenhuma referencia a Supabase em src/.
```

### `docker build`

```
#13 DONE 2.4s

#14 [runtime 3/6] COPY --from=build /app/dist ./dist
#14 DONE 0.0s

#15 [runtime 4/6] COPY --from=build /app/src/db/migrations ./dist/db/migrations
#15 DONE 0.0s

#16 [runtime 5/6] COPY --from=deps /app/node_modules ./node_modules
#16 DONE 0.8s

#17 [runtime 6/6] COPY package.json ./
#17 DONE 0.1s

#18 exporting to image
#18 exporting layers
#18 exporting layers 0.9s done
#18 exporting manifest sha256:fdc06f8c5cb29d6bc885c113bccdf7fee5d8fd15c8078b8f7a211820e0f275c3 done
#18 exporting config sha256:9104f1c91a9d127c8e7e53e6354d23940c1fd5d01888ca6509859664c6afa435 done
#18 exporting attestation manifest sha256:5eb59d24b68545c053d37b9cdbcbe5f7e37294e00896fe56dd84717ad5bff472 done
#18 exporting manifest list sha256:f39bec739e2d2f230822add11e5862b7b035dee94a295360e259e3ef3044a889 done
#18 naming to docker.io/library/oirmaozinho-api:os-refactor-001 done
#18 unpacking to docker.io/library/oirmaozinho-api:os-refactor-001
#18 unpacking to docker.io/library/oirmaozinho-api:os-refactor-001 0.8s done
#18 DONE 1.8s
```

Imagem: 346 MB. Não roda como root:

```
$ docker exec oi-api-run whoami
node
$ docker exec oi-api-run id
uid=1000(node) gid=1000(node) groups=1000(node)
```

Sem devDependencies na imagem final:

```
vitest: ausente
typescript: ausente
drizzle-kit: ausente
tsx: ausente
eslint: ausente
```

### `curl` no container rodando

```
$ curl -sS -i http://localhost:8080/api/health
HTTP/1.1 200 OK
content-type: application/json; charset=utf-8
content-length: 31
Date: Thu, 31 Dec 2026 15:13:13 GMT
Connection: keep-alive
Keep-Alive: timeout=72

{"status":"ok","database":"up"}
```

```
=== GET /api/health ===
{"status":"ok","database":"up"}
HTTP 200
=== GET /api/auth/me (sem cookie) ===
{"error":{"code":"UNAUTHENTICATED","message":"Autenticacao necessaria"}}
HTTP 401
=== GET /api/nao-existe ===
{"error":{"code":"NOT_FOUND","message":"Recurso nao encontrado"}}
HTTP 404
=== POST /api/auth/login (credencial errada) ===
{"error":{"code":"CREDENCIAIS_INVALIDAS","message":"E-mail ou senha invalidos"}}
HTTP 401
```

### CI

**NÃO CUMPRIDO — não há execução para citar.** Ver o aviso no topo deste relatório.

---

## Definition of Done

| Item | Status |
|---|---|
| Branch `feature/os-refactor-001-esqueleto-api` antes da 1ª edição | ✅ `git branch --show-current` conferido antes do primeiro `Write` |
| Estrutura `api/` conforme AGENTS.md §2.2 | ✅ |
| `tsconfig` em `strict: true`; type-check limpo | ✅ com ressalva de `skipLibCheck` (ver Observações) |
| Migration aplica do zero em banco vazio; constraints | ✅ 9 testes de constraint |
| Tipos derivados do schema | ✅ `$inferSelect`/`$inferInsert` |
| Conexão via Supavisor 6543, prepared statements off | ✅ validado no arranque + `prepare: false` |
| `login`/`logout`/`me`, cookie httpOnly + Secure + SameSite | ✅ |
| **Middleware de autorização nega por default — com teste** | ✅ 3 testes de negação |
| Handler único de erro; nada do banco vazando | ✅ |
| Rate limiting no login | ✅ |
| Envelope de paginação pronto e documentado | ✅ |
| `GET /api/health` checando o banco de verdade | ✅ 200/503 provados |
| `docker build` + `docker run` respondendo em `/api/health` | ✅ **só localmente** |
| **CI verde com Postgres em container** | ❌ **NÃO CUMPRIDO** — workflow escrito, nunca executado |
| Seed do admin por env, sem segredo no repositório | ✅ |
| Investigação de D-12 reportada, com fonte | ✅ abaixo |
| `npx vitest run` (frontend) — 343/343 | ✅ |
| `npx vite build` — limpo | ✅ |
| `PROJECT_STATE.md` atualizado | ✅ |
| Commits separados por intenção lógica | ✅ 16 commits |
| Relatório com tabela de autorização | ✅ este arquivo |

**19 de 20 itens cumpridos. 1 não cumprido (CI), por impossibilidade de ambiente,
não por omissão.**

---

## Investigação de D-12 — regiões do rewrite Hosting → Cloud Run

**Pergunta:** as regiões suportadas no `rewrite` do Firebase Hosting para Cloud Run
são compatíveis com a co-locação de região exigida por D-05?

**Resposta: NÃO HÁ CONFLITO.** A decisão não precisa voltar ao PO.

**Fontes:**
- Regiões do rewrite: <https://firebase.google.com/docs/hosting/cloud-run>
- Regiões do Supabase: <https://supabase.com/docs/guides/platform/regions>

**Regiões suportadas pelo rewrite Hosting → Cloud Run** (39, lista da fonte acima):

```
asia-east1, asia-east2, asia-northeast1, asia-northeast2, asia-northeast3,
asia-south1, asia-south2, asia-southeast1, asia-southeast2, asia-southeast3,
australia-southeast1, australia-southeast2, europe-central2, europe-north1,
europe-southwest1, europe-west1, europe-west12, europe-west2, europe-west3,
europe-west4, europe-west6, europe-west8, europe-west9, me-central1,
me-central2, me-west1, northamerica-northeast1, northamerica-northeast2,
southamerica-east1, southamerica-west1, us-central1, us-east1, us-east4,
us-east5, us-south1, us-west1, us-west2, us-west3, us-west4
```

**Por que não conflita:** `southamerica-east1` (São Paulo) está na lista, e o
Supabase oferece `sa-east-1` — "South America (São Paulo)". Para um blog com
público brasileiro dá para ter **as duas pontas em São Paulo** sem abrir mão de
same-origin. Se o PO preferir, `us-east1` ∩ `us-east-1` (Virgínia) também fecha.

**Três ressalvas que o CTO precisa ver antes de provisionar:**

1. **"Mesma região" aqui é mesma cidade, não mesma rede.** O Supabase roda em
   **AWS** e o Cloud Run em **GCP**: mesmo com as duas pontas em São Paulo, cada
   query atravessa a fronteira entre as duas nuvens pela internet pública. A
   co-locação elimina a latência transcontinental (~150–200 ms por ida e volta até
   os EUA), não o salto entre nuvens. É o melhor alcançável nesta arquitetura, mas
   não é o que "mesma região" sugere intuitivamente.
2. **O rewrite exige Ingress = "All" no serviço Cloud Run.** A fonte adverte que
   serviços em "Internal" ou "Internal and Cloud Load Balancing" falham com **403
   Forbidden**. Consequência prática: a URL `*.run.app` da API fica publicamente
   alcançável, e **não dá para restringir o ingresso por rede** — o perímetro
   continua sendo só o middleware de autorização desta OS (AGENTS.md §4.1), que
   passa a ser ainda mais o único ponto de defesa. Isso **não bloqueia** D-12, mas
   restringe o endurecimento de rede antevisto em D-04 e, na minha leitura, merece
   uma linha explícita no plano.
3. **A região do Supabase não pode ser trocada depois** — mudar exige migrar para
   um projeto novo. A escolha da região é uma decisão de ida só, e por isso deveria
   acontecer **na OS de provisionamento**, não por default.

**Nenhuma escolha foi feita por este agente.** A região concreta é decisão do
PO/CTO na OS de provisionamento.

---

## Dívidas Técnicas Identificadas

| DT | Severidade | Descrição |
|---|---|---|
| **DT-10** | BAIXA | `npm audit` em `api/` relata **4 moderadas**, todas do mesmo caminho: `drizzle-kit` → `@esbuild-kit/esm-loader` → `esbuild <= 0.24.2` (GHSA-67mh-4wv8-2f99, dev server do esbuild). `drizzle-kit` é **devDependency**, usado só para *gerar* migration, e não vai para a imagem. Não há correção sem downgrade quebrando para `drizzle-kit@0.18.1`. Reavaliar quando o drizzle-kit soltar versão com esbuild atualizado. |
| **DT-11** | BAIXA | `skipLibCheck: true` no `tsconfig.json` da API. Necessário porque o `drizzle-orm` publica os `.d.ts` de dialetos não usados (`gel`, `mysql2`), que referenciam drivers não instalados (~200 erros TS2307/TS2420 dentro de `node_modules`). **Não mascara erro nosso** — nenhum arquivo do projeto é `.d.ts`, e `src/` continua integralmente checado em `strict` com `noUncheckedIndexedAccess` e `exactOptionalPropertyTypes`. Some se o drizzle-orm passar a publicar os dialetos em entrypoints separados. |
| **DT-12** | BAIXA | O ferramental de teste da API exige **Node ≥ 22** (`vitest@4` declara esse `engines`), enquanto o runtime de produção é **Node 20** (AGENTS.md §2.1). Nenhuma dependência de *produção* exige > 20 — verificado nos `engines` de cada uma — e o job `container` do CI prova o runtime 20. Mas desenvolvedor e CI precisam de Node ≥ 22. Alinhar quando a stack subir de Node 20. |
| **DT-13** | **MÉDIA** | `.github/workflows/ci.yml` (do SPA) ainda dispara em `branches: [develop, main]`. `develop` está **aposentada** e `release` é a branch de integração (AGENTS.md §9.7), então **a CI do SPA não roda em `release` nem nas branches de OS**. Encontrado ao escrever o workflow da API; **não corrigido de passagem**, por ser arquivo fora do escopo desta OS. Precisa de micro-OS. |
| **DT-14** | BAIXA | `PaymentGateway`, `StorageProvider` e `MailProvider` foram declarados como `export type X = never`, sem contrato. Decisão conservadora: esta OS não tem o caso de uso na mão, e interface adivinhada agora seria reescrita na Fase 4. Os arquivos existem para que a fase certa saiba onde escrever, mas **não são ports utilizáveis ainda**. |

---

## Observações para o CTO

### Dois bugs reais encontrados por teste que falhou, não por leitura de código

1. **Vazamento do hash da senha em `GET /api/auth/me`.** `UserRepositoryPg.findById`
   devolvia o objeto com `passwordHash` através de uma assinatura tipada como
   `User`. TypeScript é estrutural: propriedade a mais atravessa a assinatura sem
   reclamar, e o objeto inteiro foi para o `JSON.stringify` da resposta. **O
   `strict: true` não pega isso.** Corrigido na origem com projeção explícita
   (`toPublicDomain`), não só na rota onde apareceu. O teste `nao vaza o hash da
   senha` é o que fecha a classe inteira do bug.
   É a mesma forma do V-08 histórico (identidade/campos vazando por falta de
   projeção explícita) e vale como aviso para as Fases 2–4: **toda** leitura
   pública precisa de projeção explícita no repositório, não de confiança no tipo
   de retorno.
2. **Bind de `Date` na comparação de tupla do keyset.** O driver não infere tipo
   dentro de uma tupla; sem `::timestamptz`/`::uuid` explícito o bind falha. Vale
   para toda listagem das Fases 2–4 — está comentado no adapter.

E uma **constraint fazendo o trabalho dela**: `sessions_expira_depois_de_criada`
rejeitou meu primeiro teste de sessão expirada, que envelhecia a sessão por
`UPDATE`. A constraint está certa; o teste passou a **inserir** a sessão já
expirada, como o banco realmente a teria.

### Decisões conservadoras tomadas (AGENTS.md §8.1)

1. **Versões das dependências pelo `npm audit`, não pela memória.** As versões que
   eu pinaria por default (`fastify@4`, `drizzle-orm@0.33`, `vitest@4.1.11`)
   carregam advisories **HIGH** — entre elas um **bypass de autenticação do Fastify
   via not-found handler encapsulado**, que é exatamente a superfície do middleware
   desta OS. Subi para `fastify@5.12.10`, `drizzle-orm@0.45.4`, `vitest@4.1.12`.
   Restam só as 4 moderadas de DT-10.
2. **`@node-rs/argon2` em vez de `argon2`**, e base Docker `slim` (glibc) em vez de
   `alpine`: binário pré-compilado para `linux-x64-gnu`; com musl a instalação
   cairia em compilação a partir do fonte, mais lenta e mais frágil, por nenhum
   ganho.
3. **`npm install -g npm@11` nos estágios de instalação do Dockerfile.** O npm 10 da
   `node:20-slim` lê o lockfile escrito pelo npm 11 sem as marcas `optional`/`dev`
   das dependências de plataforma e tenta instalar binário de outra arquitetura
   (`EBADPLATFORM` em `@esbuild/aix-ppc64`). Alinhar o npm ao lockfile resolve na
   origem, em vez de desligar dependência opcional no escuro.
4. **Postgres local e de CI escutando na 6543 (via `PGPORT`)**, em vez de abrir
   exceção na validação de porta para desenvolvimento/teste. Assim a regra de
   AGENTS.md §3.5 vale em **todo** ambiente e não existe "exceção local" que depois
   vaze para produção. Efeito colateral bom: `5432` não precisa existir no código.
5. **Rota sem declaração devolve 403 + `error` no log**, em vez de falhar no
   arranque. Falhar no `ready()` seria mais agressivo, mas derrubaria a aplicação
   inteira por causa de uma rota — e rotas internas do próprio Fastify não declaram
   `config`. 403 + log de erro nega o acesso e deixa o descuido **detectável**.
6. **Rota inexistente devolve 404, não 403.** Não há handler para autorizar; negar
   ali transformaria todo 404 em 403 sem proteger nada. Coberto por teste.
7. **`npm run test:rules` não executado**, por esta OS não tocar `firestore.rules`.

### Um item além do DoD literal, para o CTO aceitar ou remover

O job **`secrets-guard`** no workflow (falha se `supabase`/`service_role` aparecer
em `src/`) **não está no escopo §8 da OS**. Eu o incluí porque é a mitigação
textualmente registrada em `PLANO_REFATORACAO_BACKEND.md` §7 para o risco "Chave do
Supabase vazar para o bundle" (MÉDIA), custa três linhas e não altera nenhum
arquivo existente. Hoje passa (saída colada acima). Se o CTO considerar escopo
indevido, é remover o job — nada depende dele.

### Decisões que NÃO foram reabertas

D-01 a D-15 seguem como estão. Onde discordei, implementei o que está decidido:
registro apenas que `PaymentGateway`/`StorageProvider`/`MailProvider` como ports
sem contrato (DT-14) é o ponto onde D-11 encostou no limite do útil nesta fase.

### Ambiente de verificação

- Docker 29.10.1, Postgres `16-alpine` em container, `PGPORT=6543`
- Node v24.16.0 (host) / Node 20 (imagem), npm 11.13.0
- Container de teste: `docker run --rm -d --name oi-api-test-db -e POSTGRES_PASSWORD=postgres -e PGPORT=6543 -p 6543:6543 postgres:16-alpine`

### Nenhum segredo commitado

`.env` está no `.gitignore` de `api/` (confirmado com `git check-ignore -v`);
`.env.example` não tem nenhum valor real. As ocorrências de `service_role` em
`api/.env.example` e `api/README.md` são **proibições** ("nunca `service_role`"),
não credenciais. Varredura por `service_role|serviceAccount|BEGIN (RSA|PRIVATE)|eyJhbGciOi`
nos arquivos staged não encontrou segredo.

---

## Branch pronta para revisão

Nenhum merge para `release` ou `main`, e nenhum `push` (não há remoto para
`release`). A branch `feature/os-refactor-001-esqueleto-api` está pronta para o CTO
revisar.
