# OS_REFACTOR_003 — `content` ponta a ponta

**Status:** 🔲 Não iniciada — **DESBLOQUEADA** em 2027-01-01 (a OS_REFACTOR_002 foi concluída e mergeada em `release`). Pronta para execução
**Branch:** criar `feature/os-refactor-003-content` a partir de `release` — nunca em `main`
nem `release` (`AGENTS.md` §9.7). **Passo zero, antes de qualquer edição**, e sempre depois de
`git pull --ff-only` em `release`.
**Porte:** G
**Fonte:** `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md` — **Fase 2**. Decisões D-01..D-17 (D-16 e D-17 nasceram com esta fase).
**Paralelismo:** **proibido.** É o molde que as Fases 3 e 4 copiam (`AGENTS.md` §0.2).

---

## Contexto e motivação

Esta é a Fase 2 do plano e **a OS mais importante da refatoração**: ela prova a cadeia
inteira — DDL → repository → use-case → controller → cliente HTTP → página — e o padrão que
sair daqui será replicado duas vezes. Se sair torto, sai torto em triplicado.

`content` foi escolhido como molde por ser o caso mais seguro: leitura pública,
read-heavy, sem dinheiro envolvido, sem concorrência relevante.

### O que existe hoje

**Autorização** (`firestore.rules` linhas 133-156) — é isto que precisa ser traduzido sem
perder nada:

| Operação | Regra atual |
|---|---|
| read | `if true` — pública, inclusive para não autenticado |
| create | `isAdmin()` + `isValidArticle()` + `createdAt == request.time` + `updatedAt == request.time` |
| update | (`isAdmin()` + `isValidArticle()` + `updatedAt == request.time`) **ou** (`isAuthenticated()` + contador de like/comentário) |
| delete | `isAdmin()` |

**Schema**, derivado de `isValidArticle()` — o DDL novo tem que cobrir cada cláusula:

| Campo | Regra hoje |
|---|---|
| `title` | string, obrigatório, `> 0` e `<= 200` chars |
| `body` | string, obrigatório, `> 0` e `<= 50000` chars |
| `category` | string, obrigatório, **só** `'Artigos'` ou `'Crônicas'` |
| `imageUrl` | opcional; se presente, ou `null`, ou `""`, ou string `<= 1000` casando `^https?://` |

**Consumidores** — nenhum passa por um service; as 6 páginas falam com o Firestore direto
(o "puxadinho" que motivou esta refatoração). **Não existe `contentService`:**

| Arquivo | O que faz hoje |
|---|---|
| `src/pages/Home.jsx` | 7 mais recentes, `orderBy('createdAt','desc')` |
| `src/pages/Articles.jsx` | **todos** de `category == 'Artigos'`, **sem limite** |
| `src/pages/Chronicles.jsx` | **todos** de `category == 'Crônicas'`, **sem limite** |
| `src/pages/ArticleDetail.jsx` | 1 por id + 4 relacionados da mesma categoria |
| `src/pages/admin/ArticleEditor.jsx` | `getDoc`, `addDoc`, `updateDoc` |
| `src/pages/admin/Dashboard.jsx` | **a coleção inteira**, sem filtro nem limite; `deleteDoc` |

As três listagens sem limite são exatamente o que o `AGENTS.md` §3.4 proíbe.

---

## O problema dos contadores — leia antes de qualquer código

`likesCount` e `commentsCount` vivem hoje **no documento de `content`**, mantidos por
`increment()` manual a partir de dois serviços que esta OS **não** migra:

- `src/services/likeService.js` — `toggleLike()` abre transação e faz
  `transaction.update(contentRef, { likesCount: increment(±1) })`; `getLikesCount()` lê
  `content/{id}.likesCount`.
- `src/services/commentService.js` — escreve `commentsCount: increment(±1)` no doc de
  `content` em criação e remoção.

Se `content` sair do Firestore sem mais nada, **likes e comentários quebram**: transacionam
contra um documento que não existe mais.

### Decisão (CTO, 2027-01-01) — não reabrir

**A tabela `content` no Postgres nasce SEM coluna de contador.** Nem `likes_count`, nem
`comments_count`.

Razões, nesta ordem:

1. `AGENTS.md` §3.4 **proíbe** contador de agregado mantido à mão por código de aplicação —
   "foi ele que produziu a classe de bug de contador fora de sincronia". Recriar a coluna em
   Postgres e continuar incrementando do cliente seria portar justamente o defeito.
2. `AGENTS.md` §2.0 regra 3: uma tabela tem **uma** fonte de verdade por vez. Contador escrito
   pelo Firestore numa linha que vive no Postgres são duas.
3. A Fase 3 resolve os contadores para valer (`COUNT(*)` com índice, ou coluna mantida por
   trigger). Qualquer coluna criada agora seria apagada lá.

**Consequência obrigatória, dentro do escopo desta OS:**

- `commentsCount` **some sem substituto**: verificado em 2027-01-01 que **nenhum `.jsx` exibe
  esse número** — ele é escrito e nunca lido pela UI. `commentService` para de escrevê-lo.
  Não criar endpoint, não criar coluna, não "preservar por segurança".
- `likesCount` **é exibido** (`Home`, `Articles`, `Chronicles`, `ArticleDetail`). Durante a
  janela entre esta OS e a Fase 3, a contagem passa a ser derivada da **própria coleção
  `likes` do Firestore**, que continua sendo a fonte de verdade dos likes: `getLikesCount()`
  passa a contar `likes` com `where('contentId','==',id)` usando **`getCountFromServer`**
  (agregação — não baixa documento), em vez de ler o doc de `content`.
- `toggleLike()` **para de escrever contador** em `content`. Continua criando/removendo o
  documento de like, em transação, como hoje.
- A prop `initialLikesCount` deixa de existir: a API não devolve contador. O `LikeButton` já
  busca a contagem por conta própria (`getLikesCount`) — essa passa a ser a única via.

Efeito colateral positivo: isto **elimina o padrão `increment()` manual antes da Fase 3**, e a
contagem fica sempre correta em vez de congelada.

**Limite:** hoje o `LikeButton` só busca contagem quando há usuário logado (`checkInitialState`
retorna cedo sem `currentUser`). Com a prop indo embora, visitante deslogado passaria a ver
zero. **Corrigir:** buscar a contagem independentemente de login; só a checagem de
"este usuário curtiu" depende de sessão.

---

## Decisões já tomadas (não reabrir — `AGENTS.md` §9.8)

1. Tabela `content` **sem contador** (acima).
2. **Sanitização continua no cliente, em `src/lib/sanitize.js`**, no ponto de renderização.
   A API **não** sanitiza HTML na escrita: `content` só é criado por admin, e remover markup
   do autor na gravação é perda de dado silenciosa. `AGENTS.md` §4.6 exige sanitizar antes de
   `dangerouslySetInnerHTML`, e é exatamente onde ela está.
3. **Paginação keyset** com o envelope já pronto em `api/src/domain/pagination.ts` e
   `api/src/http/pagination.ts`. **Não criar outro formato**, não devolver array cru.
4. `category` é **enum do Postgres**, mesmo espírito de D-15 (`userRoleEnum`).
5. **Listagem e leitura públicas; escrita só admin** — tradução literal das rules atuais.
6. A rota de listagem do admin (`Dashboard`) **não é** uma rota nova: é a mesma
   `GET /api/content` com paginação. Não existe "listar tudo".

---

## Escopo

### 1. Banco

- Tabela `content` em `api/src/db/schema.ts`, com os tipos derivados (`$inferSelect` /
  `$inferInsert`), nunca escritos à mão.
- Migration gerada por `npm run db:generate`, versionada.
- Constraints no banco, **todas** (`AGENTS.md` §3.3 — as três camadas não se substituem):
  - `title`: `NOT NULL`, `CHECK length between 1 and 200`
  - `body`: `NOT NULL`, `CHECK length between 1 and 50000`
  - `category`: enum `content_category` (`'Artigos'`, `'Crônicas'`), `NOT NULL`
  - `image_url`: nullable, `CHECK` — nulo, ou `length <= 1000` **e** casa `^https?://`
  - `created_at` / `updated_at`: `NOT NULL DEFAULT now()`, com timezone
- Índice que serve o keyset: `(created_at DESC, id DESC)`.
- Índice que serve o filtro por categoria: `(category, created_at DESC, id DESC)`.

### 2. Domínio e port

- `api/src/domain/content/` — entidade e regras puras. **Sem** import de infra, SQL ou HTTP.
- `api/src/ports/repositories/ContentRepository.ts` — interface, nenhuma implementação.
  Diferente de DT-14, **aqui o contrato é escrito de verdade**: o caso de uso existe.

### 3. Adapter

- `api/src/adapters/postgres/ContentRepositoryPg.ts`, em Drizzle.
- **Projeção explícita obrigatória** em toda leitura, mesmo sem campo sensível em `content`.
  É a lição registrada na OS_REFACTOR_001: `strict: true` **não** pega campo a mais vazando
  por tipagem estrutural — foi assim que `passwordHash` foi parar em `GET /api/auth/me`.
- Keyset com os **casts explícitos** (`::timestamptz`, `::uuid`) que a OS_REFACTOR_001 já
  precisou usar — ver `api/src/adapters/postgres/__tests__/keysetPagination.test.ts`.
- **Proibido N+1** (§3.4): os "4 relacionados" do `ArticleDetail` são uma query, não quatro.

### 4. Use-cases

`api/src/usecases/content/` — um arquivo por intenção: listar (com filtro opcional de
categoria), obter por id, criar, atualizar, remover. Sem SQL, sem HTTP.

### 5. Rotas

Toda rota declara `config.authorize` explicitamente — o default do middleware é **negar**
(`api/src/http/plugins/authorization.ts`).

| Rota | Política | Observação |
|---|---|---|
| `GET /api/content` | `PUBLICO` | Paginada. `?category=` opcional, validado contra o enum. `?limit=` e `?cursor=` pelo schema compartilhado |
| `GET /api/content/:id` | `PUBLICO` | 404 quando não existe, sem vazar nome de tabela (§3.2) |
| `POST /api/content` | `SOMENTE_ADMIN` | `createdAt`/`updatedAt` definidos **pelo servidor**, nunca pelo corpo |
| `PUT /api/content/:id` | `SOMENTE_ADMIN` | `updatedAt` pelo servidor |
| `DELETE /api/content/:id` | `SOMENTE_ADMIN` | |

Validação de entrada com Zod em `api/src/http/schemas/content.ts`, no limite (§3.1). O
use-case pode assumir dado válido.

### 6. Cliente HTTP no SPA

- `src/services/contentService.ts` — **a única** camada que fala com `/api/content`. Tipado
  (a OS_REFACTOR_002 já entregou TypeScript no SPA).
- **Nenhum `fetch` novo espalhado em página ou componente** (`AGENTS.md` §2.2).
- O cliente trata o envelope `{ data, nextCursor }`, não presume array.

### 7. Religar as 6 páginas

Remover o import de `firebase/firestore` das 6 e passar por `contentService`:

- `Home.tsx` — 7 mais recentes → `limit=7`.
- `Articles.tsx` / `Chronicles.tsx` — **ganham paginação de verdade**. Eram listagens sem
  limite; passam a usar `limit` + `nextCursor`. Como carregar a próxima página (botão, scroll)
  é decisão de UI: **usar o padrão mais simples que funcione — um botão "carregar mais"** —
  e registrar no relatório, para o PO validar na tela.
- `ArticleDetail.tsx` — artigo + relacionados.
- `admin/ArticleEditor.tsx` — criar e atualizar via API.
- `admin/Dashboard.tsx` — listagem **paginada** e remoção via API.

### 8. Migração dos dados

- Script em `api/src/db/` que importa os artigos do Firestore para o Postgres, idempotente
  (rodar duas vezes não duplica).
- **Rodar o script contra dado real é passo humano**, fora desta OS: exige credencial do
  Firebase e do Postgres de produção, e **não há Supabase provisionado** (ver Limite, abaixo).
- O script precisa de teste contra Postgres real com dado de exemplo — a prova de que ele
  funciona não pode depender de rodar em produção.

### 9. Testes

`AGENTS.md` §5.2 e §5.3 — por rota, no mínimo:

- happy path;
- **não autenticado** rejeitado (nas rotas de escrita);
- **role errada** rejeitada (`user` tentando ação de `admin`);
- dado inválido rejeitado pela validação (título vazio, título > 200, body > 50000,
  `category` fora do enum, `imageUrl` sem `http(s)`, `imageUrl` > 1000);
- violação de constraint do banco rejeitada com erro legível;
- paginação: primeira página, página seguinte via cursor, fim (`nextCursor: null`), `limit`
  inválido rejeitado com 400, cursor forjado rejeitado;
- filtro por categoria;
- **recusa de `createdAt`/`updatedAt` vindos do corpo** — o servidor é quem carimba.

Tudo contra **Postgres real** (§5.3), nunca mock de banco.

No SPA: teste para `contentService.ts` e, **no mínimo**, um teste por página religada
cobrindo "renderiza a lista que o service devolveu" e "lida com erro da API". Hoje nenhuma
das 6 páginas tem teste — esta OS não pode deixá-las assim depois de reescrever como elas
buscam dado.

---

## Fora de escopo — não fazer

- `comments`, `likes`, `products`, `suppliers`, `orders` — Fases 3 e 4. A **única** exceção é
  a mudança cirúrgica em `likeService` e `commentService` descrita em "O problema dos
  contadores", que é pré-requisito para `content` sair do Firestore.
- Apagar as rules de `content` do `firestore.rules`, ou qualquer parte do arquivo. O corte é a
  Fase 5. Enquanto `likes`/`comments` estiverem no Firestore, as rules continuam valendo.
- Remover o SDK do Firebase do cliente. Fase 5.
- Provisionar Cloud Run, Supabase ou Secret Manager. É OS própria.
- Mudar layout, paleta, tipografia ou texto. A única mudança visual permitida é o controle de
  "carregar mais" (item 7) e o sumiço da contagem pré-carregada de likes.
- Resolver DT-16, DT-10, DT-11, DT-12, DT-14.
- Migrar `inventoryService.js` — **código órfão**, zero consumidores (verificado). Morre na
  Fase 4 ou 5; não tipar, não migrar, não "aproveitar".

---

## Restrições

- **`AGENTS.md` §9.1:** pré-flight. Baseline a comparar é a **deixada pela OS_REFACTOR_002**,
  não a de hoje — ler `PROJECT_STATE.md` antes de começar.
- **`AGENTS.md` §9.2:** duas execuções consecutivas de cada suíte (API e SPA), output literal.
- **`AGENTS.md` §9.4:** um commit por intenção lógica. Sugestão: schema+migration / domínio+port
  / adapter / use-cases / rotas+validação / testes de autorização / cliente HTTP / cada página
  religada / script de migração. Consolidar invalida a OS (§9.5).
- **`AGENTS.md` §4.1:** nenhuma rota sem `config.authorize`. Declarar "público" é uma decisão,
  não a ausência dela.
- **`AGENTS.md` §3.2:** erro de domínio tipado, traduzido para HTTP num handler só. Nunca
  vazar mensagem do banco, stack trace ou nome de tabela.
- Dúvida sobre qual metade da arquitetura vale: **parar e registrar como bloqueio** (§8.3).

---

## Definition of Done

Cada item precisa de prova literal no relatório (§9.5).

1. [ ] Branch `feature/os-refactor-003-content` criada de `release` atualizado.
2. [ ] Tabela `content` com **todas** as constraints do item 1, com teste provando que cada
       uma rejeita.
3. [ ] Migration versionada, aplicando em banco vazio do zero.
4. [ ] Índices de keyset e de categoria criados.
5. [ ] `ContentRepository` (port) com contrato real, e adapter Drizzle implementando.
6. [ ] Nenhum SQL fora de `adapters/postgres/` — provar com grep.
7. [ ] `domain/content/` sem nenhum import de `adapters/`, `http/` ou `db/` — provar com grep.
8. [ ] As 5 rotas da tabela acima, **cada uma** com `config.authorize` explícito.
9. [ ] **Tabela de autorização** no relatório (§6.3), com coluna de teste de negação por rota.
10. [ ] Teste de **não autenticado** e de **role errada** em cada rota de escrita.
11. [ ] Teste provando que `createdAt`/`updatedAt` enviados pelo cliente são ignorados.
12. [ ] Testes de paginação: primeira página, cursor, fim, `limit` inválido, cursor forjado.
13. [ ] `src/services/contentService.ts` é o único ponto que chama `/api/content` — provar com
        `grep -rn "api/content" src/`.
14. [ ] Nenhuma das 6 páginas importa `firebase/firestore` para ler ou escrever `content` —
        provar com grep por arquivo.
15. [ ] `Articles` e `Chronicles` não fazem mais listagem sem limite.
16. [ ] Tabela `content` **sem** coluna de contador — provar com o DDL.
17. [ ] `likeService` não escreve mais contador em `content`; `getLikesCount` conta a coleção
        `likes` por agregação; visitante deslogado vê a contagem correta.
18. [ ] `commentService` não escreve mais `commentsCount`.
19. [ ] Script de migração de dados, idempotente, com teste contra Postgres real.
20. [ ] Teste para `contentService` e ao menos um por página religada.
21. [ ] Suíte da API e do SPA verdes, duas execuções cada, sem regressão na baseline.
22. [ ] `npm run typecheck` e `npm run lint` limpos, na raiz **e** em `api/`.
23. [ ] `npx vite build` e build da imagem da API passam.
24. [ ] CI verde nos dois workflows.
25. [ ] Relatório em `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_003.md` (§6.3), com
        a tabela de autorização e a tabela de testes (§9.3).

### Limite honesto desta OS

**Nada disto roda em produção ao fim desta OS.** Não há Cloud Run nem Supabase provisionado:
toda a prova é local e de CI, contra Postgres em container. O SPA passa a chamar
`/api/content`, que **só existe onde a API está rodando**.

Consequência direta, que o relatório precisa declarar e o CTO precisa respeitar:

> A branch desta OS pode ser mergeada em `release`, mas a promoção `release` → `main`
> **quebra o site** enquanto não houver API no ar. A OS de provisionamento tem que vir antes
> da promoção — não antes do merge.

O agente **não deve** marcar nenhuma verificação de navegador, checkout ou ambiente real como
feita (§9.5). A validação de tela é do PO, depois do provisionamento.
