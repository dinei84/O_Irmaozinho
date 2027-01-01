# PROJECT_STATE — O Irmãozinho

**Versão:** 2.4 (refatoração de backend — TS + Postgres; Fase 1 concluída, Fase 2 com OS emitidas)
**Data:** 2027-01-01
**Mantenedor:** CEO/CTO (Claude LLM)

---

## 0. Sumário Executivo

**O projeto entrou em refatoração de backend.** Decisão do PO em 2026-12-31: sair de
Firebase/Firestore para **TypeScript + Postgres (Supabase) + API própria no Cloud Run**,
com ports/adapters nas bordas e paginação estruturada. Plano completo, diagnóstico medido
e decisões D-01..D-17 em `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`.

**A Fase 0 (governança) está concluída.** `AGENTS.md` foi para a v2.0 e
`PROJECT_CONTEXT.md` para a v2.0 — a v1.3 do `AGENTS.md` proibia explicitamente Postgres e
teria bloqueado qualquer CLI Agent da refatoração.

**A Fase 1 está CONCLUÍDA, aprovada pelo CTO e mergeada em `release`** (merge `--no-ff`,
commit `35b8b05`, 2026-12-31). A OS_REFACTOR_001 foi executada por CLI Agent na branch
`feature/os-refactor-001-esqueleto-api` (17 commits, 66 arquivos novos, só em `api/` e
`.github/`). Entrega o esqueleto `api/` em TypeScript strict com
Fastify + Drizzle + Postgres, autenticação por sessão opaca, **middleware de autorização
que nega por default** (com 3 testes provando), envelope de paginação keyset, `/api/health`
que checa o banco de verdade, Dockerfile multi-stage e workflow de CI.
Relatório: `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_001.md`.

**A revisão do CTO reexecutou as provas em vez de aceitá-las do relatório** (`AGENTS.md`
§9.5): suíte da API 95/95 em duas execuções consecutivas contra Postgres 16 real subido
para a revisão, migration aplicada do zero em banco vazio, SPA 343/343, `typecheck` e
`lint` limpos, diff conferido como restrito a `api/` + `api-ci.yml` + este arquivo + o
relatório, e o middleware de autorização lido linha a linha. **Não foram reverificados:**
o `docker build`/`docker run` (aceitos pela palavra do relatório) e a CI, que não tem run.

**Os 20 itens do DoD estão cumpridos.** O último — **CI verde** — fechou em 2027-01-01,
depois que `release` foi empurrada para o remoto: **API CI verde** (95/95 contra Postgres
16 em service container, imagem Docker buildando e respondendo em `/api/health`, e o guard
de chave do Supabase) e **CI do SPA verde**.

**Mas o primeiro run real custou duas correções** que prova nenhuma local pegaria, ambas
de ambiente e nenhuma de código da OS: o `npm ci` da API quebrava em 26 entradas de
lockfile sem a flag `optional` (DT-16 — e o npm local **aceita** o lockfile que o da CI
recusa), e o `test:rules` do SPA quebrava porque o `firebase-tools` atual exige JDK 21 e o
workflow fixava 17. Lição para as próximas fases: **"testes passando localmente" não é
evidência de pipeline sã** — só o run real é.

Segue valendo que **não há Cloud Run nem Supabase provisionado**, e que **nenhum consumidor
da API existe ainda** (o SPA segue no Firestore).

**Modelo de branches mudou** (decisão do PO, 2026-12-31): `main` é **produção**, `release`
é o candidato onde os testes de tela acontecem, e toda branch de OS nasce de `release`.
`develop` está aposentada. Ver `AGENTS.md` §9.7.

**Estado do código de produção:** inalterado desde 2026-08-19 (commit `8530ede`). Sprint 0
+ R-08 + OS_PAYMENT_001 seguem **prontos e não deployados**, e por D-07 **não serão
deployados** — com um único usuário e a loja desligada, a exposição real das 4 críticas é
próxima de zero, e publicar código que morre na Fase 5 não se paga. Esta decisão reabre
se a loja for reativada ou um segundo usuário for criado.

**Baseline verificada:**

*Frontend (inalterada pela OS_REFACTOR_001 — nenhum teste existente foi tocado):*
- `npx vitest run`: **343 testes, 343 passando** — determinística, confirmada em 24
  execuções consecutivas e reconfirmada ao final da OS_REFACTOR_001
- `npm run test:rules`: **23/23** (morre na Fase 5; não executado na OS_REFACTOR_001, que
  não toca `firestore.rules`)
- `npm run lint`: verde (0 erros, 61 warnings)
- `npx vite build`: limpo (aviso "chunk >500 kB" pré-existente, DT-07)

*API (`api/`, nova — baseline estabelecida pela OS_REFACTOR_001):*
- `npm test` em `api/` (exige `DATABASE_URL` apontando para Postgres real na porta 6543):
  **95 testes, 95 passando**, 12 arquivos — confirmada em 2 execuções consecutivas
- `npm run typecheck` em `api/`: limpo
- `npm run lint` em `api/`: limpo (0 erros, 0 warnings)
- `docker build` + `docker run`: imagem sobe e responde `{"status":"ok","database":"up"}`
  em `/api/health` — **verificado só localmente**

**Branch de trabalho atual:** `feature/os-refactor-001-esqueleto-api` (aguardando revisão
do CTO) | **Commit topo:** ver `git log`

---

## 1. Próximas ações (ordem de prioridade)

A ordem abaixo **substitui** a lista anterior, que era do roadmap pré-refatoração. O
`PLANO_DE_ACAO.md` passa a ser contexto histórico: itens dele que tratavam de App Check,
migração de Functions para v2 e transações de estoque no Firestore ficam **sem efeito**,
porque a camada que eles corrigiam está sendo substituída.

1. **Promover `release` para `main`** — decisão do PO, depois dos testes de tela
   (`AGENTS.md` §9.7). Enquanto não promovida, `main` carrega o `AGENTS.md` v1.3, que
   proíbe a refatoração, e não tem nada da Fase 1. `release` **já está no remoto**
   (`origin/release`, desde 2026-12-31) e com CI verde, então sessões externas de CLI Agent
   já conseguem fazer checkout dela.
2. **OS de provisionamento** — **atenção à ordem:** a OS_REFACTOR_003 faz o SPA chamar
   `/api/content`, que só existe onde a API estiver rodando. A branch dela pode ser mergeada
   em `release`, mas **promover `release` → `main` sem API no ar quebra o site**. Provisionar
   tem que vir antes da promoção — não antes do merge. — Cloud Run, projeto Supabase, Secret Manager. Exige
   credencial e passo humano; não cabe na OS_REFACTOR_001. **Entrada obrigatória:** a
   investigação de D-12 no relatório da OS_REFACTOR_001 — não há conflito de região
   (`southamerica-east1` no rewrite ∩ `sa-east-1` no Supabase), mas o rewrite **exige
   Ingress "All"** no Cloud Run, o que impede restringir o ingresso por rede, e a região do
   Supabase **não pode ser trocada depois**. É também aqui que o CI passa a ter como rodar.
3. **Fase 2 — OS emitidas em 2027-01-01, duas, estritamente sequenciais:**
   - **`docs/os/OS_REFACTOR_002_SPA_TYPESCRIPT.md`** — migra o SPA inteiro para TypeScript
     (decisão do PO, D-16). **Só linguagem**: Firestore intacto, zero mudança de
     comportamento, mesma contagem de 343 testes. Porte G, 87 arquivos, ~18.400 linhas.
   - **`docs/os/OS_REFACTOR_003_CONTENT_PONTA_A_PONTA.md`** — `content` ponta a ponta, já
     sobre o SPA tipado. **Bloqueada pela 002.** Porte G.

   Separadas porque um diff com 87 arquivos trocando de linguagem **e** a fonte de verdade de
   `content` mudando é irrevisável — e a Fase 2 é o molde que as Fases 3 e 4 copiam.

   **Dois achados do levantamento de 2027-01-01, ambos registrados nas OS:**
   (a) o SPA **nunca teve TypeScript** (sem `tsconfig`, sem a dependência, lint só de
   `.js,.jsx`), apesar do `AGENTS.md` §2.1 afirmar o contrário desde a Fase 0;
   (b) **nenhuma das 6 páginas de `content` tem teste** — só `Checkout.integration` e
   `SupplierEditor` existem sob `pages/`. A OS_003 exige teste por página religada.

   **Ler antes:** as duas correções do relatório da OS_REFACTOR_001 — projeção explícita
   obrigatória em toda leitura pública de repositório (`strict: true` não pega campo a mais
   vazando por tipagem estrutural) e cast explícito no keyset.
4. **Fases 3 e 4** (comments/likes ∥ loja) — a partir daqui o paralelismo paga.
5. **Fase 5** — corte: desliga Firestore, remove SDK do cliente, apaga rules.

### Reativação da loja
`/store` e `/checkout` renderizam `src/pages/StoreUnderConstruction.jsx` por decisão do PO.
**Não reativar antes da Fase 4** — reativar antes recoloca em produção exatamente o código
de pedido/pagamento que está sendo substituído, e reabre D-07.

---

## 2. Marcos recentes (histórico, não desta sessão)

| Marco | Descrição | Status |
|---|---|---|
| **Fase 1 do refactor — OS_REFACTOR_001 (2026-12-31)** | Esqueleto `api/` em TS strict: Fastify + Zod + Drizzle + Postgres, ports/adapters, sessão opaca com argon2id, **autorização que nega por default**, envelope de paginação keyset, `/api/health` real, Dockerfile e CI. 95 testes novos contra Postgres real | ✅ Código concluído, **aguardando revisão do CTO** — `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_001.md`, branch `feature/os-refactor-001-esqueleto-api` |
| **Fase 0 do refactor (2026-12-31)** | `AGENTS.md` v2.0 + `PROJECT_CONTEXT.md` v2.0 para a arquitetura alvo; D-08..D-15; modelo de branches `release`/`main` | ✅ Concluída pelo CTO — commits `aa97b8c`, `eb5d66c`, `f829502` |
| **Decisão de refatorar o backend (2026-12-31)** | Sair de Firebase para TS + Postgres + API própria. Diagnóstico medido, 6 fases, D-01..D-17 | ✅ Aprovada pelo PO — `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md` |
| OS_PAYMENT_001 (2026-08-17) | Sela a abstração de gateway (V3/V4/V5): `gateway` do pedido vem da config, roteamento por pedido, secrets centralizados, webhook sem formato do MP | ✅ Código concluído, aguardando revisão do CTO — `docs/execution-reports/EXECUTION_REPORT_OS_PAYMENT_001.md` |
| Loja em construção (2026-08-17) | `/store` e `/checkout` apontam para página temporária enquanto o pagamento é revisto (decisão do PO) | ✅ Em `main` — reativação descrita em §1 item 0 |
| Estudo Asaas (2026-08-17) | Viabilidade de trocar/coexistir o gateway. **Conclusão: não migrar agora** (custo maior no perfil da loja + PCI-DSS no cartão); reabrir se o marketplace com split andar | ✅ `docs/arquitetura/ESTUDO_GATEWAY_ASAAS.md` — decisão do PO |
| OS_HARDENING_001 (2026-08-13) | R-08 (pedido no servidor fecha V-02) + lint + triagem de testes (343/343) + CI/CD | ✅ Código concluído, aguardando revisão do CTO |
| Auditoria de segurança (2026-07-13) | 14 vulnerabilidades encontradas, 4 críticas | ✅ Diagnosticado — `docs/seguranca/AUDITORIA_SEGURANCA.md` |
| Sprint 0 de segurança (2026-07-13) | Fecha as 4 críticas no código + 35 testes novos (19 de rules) | ✅ Código concluído, **aguardando deploy** — `docs/seguranca/RELATORIO_SPRINT_0.md`, commit `d41bf2a` |
| Reorganização de documentação | Docs obsoletos isolados em `garbage/`, `docs/` reorganizado por finalidade | ✅ Concluído — commit `1e30b4d` |
| `PROJECT_SPEC.md` versionado | Especificação de design aprovada pela diretoria | ✅ Concluído — commit `fbd41eb` |

---

## 3. Dívidas Técnicas (DT) — estado atual

### 3.1 Abertas, encontradas/confirmadas nesta sessão

| DT | Severidade | Descrição |
|---|---|---|
| DT-03 | BAIXA | `TextToSpeechPlayer.jsx` (reskin na OS_REDESIGN_005) não tem barra de progresso nem contador de tempo atual/total, presentes no `PROJECT_SPEC.md` §5.6 item 6 e no mockup do deck (slide 05, "1:48 / 6:12"). Implementar exigiria expor progresso/duração em `src/hooks/useTextToSpeech.js` — fora do escopo de um "reskin visual" (a OS explicitamente proibia reescrever lógica). Fica para uma OS futura dedicada. |
| DT-04 | BAIXA/MÉDIA | Leitura offline **plena do texto** dos artigos (PWA, OS_REDESIGN_009). O Workbox cacheia shell + imagens, mas o texto vem do Firestore (gRPC/websocket) e não persiste offline. Exigiria `enableIndexedDbPersistence` do Firestore (lógica de dados, não PWA/visual). OS futura. |
| DT-05 | BAIXA | `theme-color` dinâmico por tela (`PROJECT_SPEC.md` §6.3) não implementado na OS_REDESIGN_009 — entregue estático (`#FBF7EF`). Melhoria futura; o estático satisfaz o mínimo. |
| DT-06 | BAIXA | Splash screen nativa iOS (`apple-touch-startup-image`) não implementada (OS_REDESIGN_009). Navegadores modernos geram splash a partir do manifest; iOS exige imagens dedicadas por resolução. Melhoria futura. |
| DT-07 | **SEM EFEITO** | A Cloud Function `createOrder` (R-08) não tem teste direto com emulador de functions (`firebase-functions-test`). A segurança está provada por (a) teste de rules (`firestore.rules.test.js` — create negado no cliente) e (b) leitura de código, mas falta prova automatizada de que o preço vem de `products` e não do cliente. Registrar e cobrir numa OS futura (PLANO_DE_ACAO.md 5.2). |
| DT-08 | **SEM EFEITO** | `functions/` segue **sem config de ESLint** própria — o `npm run lint` do backend (`functions/package.json`) falha por não existir `.eslintrc`/`eslint.config` ali (só `eslint-config-google` instalado). A OS_HARDENING_001 criou a config do **front** (raiz) e ignorou `functions/`; a do backend fica para uma OS futura. |
| DT-09 | **SEM EFEITO** | `checkPaymentStatus` (`functions/index.js`) declara `secrets` e valida a config de pagamento sem nunca instanciar um gateway — só lê `payment.status` do Firestore. Peso morto herdado; encontrado na OS_PAYMENT_001, que não o removeu por ser mudança de comportamento fora do escopo. Remover junto com DT-07. |
| DT-10 | BAIXA | `npm audit` em `api/` relata **4 moderadas**, todas do caminho `drizzle-kit` → `@esbuild-kit/esm-loader` → `esbuild <= 0.24.2` (GHSA-67mh-4wv8-2f99). `drizzle-kit` é devDependency, usada só para gerar migration, e não entra na imagem. Sem correção disponível que não seja downgrade quebrando para `drizzle-kit@0.18.1`. Reavaliar quando houver versão com esbuild atualizado. Encontrada na OS_REFACTOR_001 |
| DT-11 | BAIXA | `skipLibCheck: true` no `tsconfig.json` da API, necessário porque o `drizzle-orm` publica `.d.ts` de dialetos não usados (`gel`, `mysql2`) que referenciam drivers não instalados. **Não mascara erro nosso**: nenhum arquivo do projeto é `.d.ts` e `src/` segue integralmente checado em `strict`. Motivo registrado no próprio tsconfig. Encontrada na OS_REFACTOR_001 |
| DT-12 | BAIXA | O ferramental de teste da API exige **Node ≥ 22** (`vitest@4`), enquanto o runtime de produção é **Node 20** (`AGENTS.md` §2.1). Nenhuma dependência de *produção* exige > 20 (verificado nos `engines`), e o job `container` do CI prova o runtime 20 — mas desenvolvedor e CI precisam de Node ≥ 22. Encontrada na OS_REFACTOR_001 |
| DT-13 | ~~MÉDIA~~ **RESOLVIDA** | `.github/workflows/ci.yml` (do SPA) disparava em `branches: [develop, main]`, com `develop` aposentada: **a CI do SPA não rodava em `release` nem nas branches de OS**. Corrigida pelo próprio CTO em `e7bd2bd` sob a exceção do `AGENTS.md` §0.1 (uma linha, sem decisão de arquitetura) — passa a disparar em `main`, `release` e `feature/**`. Buraco criado pela própria mudança de modelo de branches da Fase 0, não pelo CLI Agent |
| DT-14 | BAIXA | `PaymentGateway`, `StorageProvider` e `MailProvider` declarados como `export type X = never`, sem contrato: a OS_REFACTOR_001 não tinha o caso de uso na mão e interface adivinhada seria reescrita na Fase 4. Os arquivos existem para marcar o lugar, mas **não são ports utilizáveis ainda** |
| DT-16 | **MÉDIA** | **A correção do `package-lock.json` da API é frágil e tem causa de raiz não tratada.** `npm ci` falhava com `EBADPLATFORM` porque as **26 entradas** `node_modules/vitest/node_modules/@esbuild/*` saíam do lockfile **sem a flag `optional`** — enquanto as 26 equivalentes sob `tsx`, do **mesmo esbuild 0.28.2**, saíam marcadas. Corrigidas à mão em `release`, em dois commits — `bf4d4b5` tratou a primeira entrada e o seguinte as 25 restantes. **Dois riscos:** (1) regenerar o lockfile reproduz o defeito — verificado com `npm install --package-lock-only` a partir só do `package.json` — então **qualquer `npm install` em `api/` quebra a CI de novo, em silêncio**; (2) a divergência só aparece no npm da CI: npm **10.9.9** (bundle do Node 22) recusa, npm **11.13.0** (local) aceita o mesmo lockfile — logo **a prova local não cobre isto**, só a CI ou um container com o npm da CI. Raiz: `tsx` e `vitest` exigem esbuild idêntico e mesmo assim ganharam duas cópias aninhadas, em vez de uma hasteada. Eliminar a duplicação (via `overrides`) resolveria isto **e** DT-10, mas mexe na resolução de `drizzle-kit`/`@esbuild-kit` — é decisão de dependência, **micro-OS própria, não correção de passagem**. Encontrada no primeiro run real de CI, 2026-12-31 |
| DT-15 | BAIXA | *(era um segundo "DT-07" — colisão de numeração corrigida em 2026-12-31)* Aviso de build ">500 kB": mesmo após o code-splitting de rotas (OS_REDESIGN_010, chunk principal 1.014→776 kB), os vendors (Firebase SDK, framer-motion, react) seguem no chunk inicial. Zerar o aviso exige `build.rollupOptions.output.manualChunks` (split de vendor) — mudança de config de build, unidade de trabalho própria. Micro-OS futura; não bloqueante. |

> **Nota (2026-12-31):** as DT marcadas **SEM EFEITO** acima tratavam de Cloud Functions
> (teste com emulador, ESLint em `functions/`, peso morto em `checkPaymentStatus`). Elas
> deixam de ser dívida a pagar porque a camada inteira está sendo removida na Fase 5
> (`AGENTS.md` §2.4). **Não gastar OS com elas** — corrigir código que será apagado é o
> desperdício que `AGENTS.md` §2.0 regra 2 proíbe.

### 3.2 Herdadas do plano de ação (não redigitadas aqui — ver fonte)

O `PLANO_DE_ACAO.md` já documenta, em detalhe e com correção sugerida, as dívidas de segurança e arquitetura conhecidas (idempotency key fixa no gateway de pagamento, ausência de transação atômica real no decremento de estoque, `dist/` versionado no git, ausência de App Check, Functions ainda em API v1, verificação de e-mail não obrigatória, entre outras). Este documento **não duplica** essa lista — consultar `PLANO_DE_ACAO.md` (Fases 0–5) e `docs/seguranca/PLANO_REMEDIACAO.md` como fonte de verdade, para evitar dois documentos divergentes (mesma regra já em vigor em `docs/README.md`).

### 3.3 Resolvidas

| DT | Descrição | Status |
|---|---|---|
| DT-01 | `npm run lint` quebrado (sem config ESLint) | ✅ Resolvido na OS_HARDENING_001 — `.eslintrc.cjs` criado (raiz/front), `npm run lint` verde (0 erros, 61 warnings) |
| DT-02 | 14 testes falhando (baseline pré-existente) + 4 arquivos que crashavam no import | ✅ Resolvido na OS_HARDENING_001 — suíte triada; nova baseline **343/343** |
| V-02/R-08 | Pedido montado no cliente (price tampering via carrinho/localStorage) | ✅ Resolvido na OS_HARDENING_001 — `createOrder` server-side + `orders` create negado nas rules |
| V-01/R-03 | Valor do pagamento definido pelo cliente (price tampering) | ✅ Mitigado no código (Sprint 0) — fechamento definitivo agora completo via R-08, aguarda deploy |
| V-03/R-02 | Firestore Rules permitiam update de `orders` por qualquer usuário autenticado | ✅ Resolvido no código (Sprint 0), aguarda deploy |
| V-04/R-04 | XSS armazenado em artigos + rule temporária liberando criação de conteúdo para qualquer usuário | ✅ Resolvido no código (Sprint 0: DOMPurify + rule restaurada), aguarda deploy |
| V-08/R-05 | Comentários: campos arbitráveis na edição + identidade forjável + janela de 1h desativada/quebrada | ✅ Resolvido no código (Sprint 0), aguarda deploy |
| V-09/R-06 | Ausência de headers de segurança no Hosting (CSP, HSTS, etc.) | ✅ Resolvido no código (Sprint 0), aguarda deploy |

---

## 4. Convenção de atualização deste documento

A partir desta versão, toda OS concluída e validada pelo CTO deve:
1. Mover a entrada correspondente de "Próximas ações" (§1) para "Marcos recentes" (§2) ou "Resolvidas" (§3.3).
2. Registrar qualquer dívida técnica nova encontrada durante a execução em §3.1, com severidade e descrição factual (sem prosa vaga — arquivo, comportamento observado, comando que confirma).
3. Atualizar a contagem de testes em §0 sempre que ela mudar, com o comando exato usado para verificar.

*Fim do PROJECT_STATE.md v2.1.*
