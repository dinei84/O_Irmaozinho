# Execution Report — OS_REFACTOR_002 (Migração do SPA para TypeScript)

**Branch:** `feature/os-refactor-002-spa-typescript` (a partir de `release` @ `8f9dbb5`)
**Agente:** CLI Agent (Claude Code)
**Data:** 2027-01-01
**Merge:** NÃO realizado — a branch fica pronta para revisão do CTO (AGENTS.md §9.7)

---

## Escopo implementado

- [x] Ferramental de TypeScript no SPA (tsconfig próprio, deps, lint, vitest) — commit `21ef14a`
- [x] `src/lib/` convertido (6 módulos + `errors.ts` novo) — commit `61fb71f`
- [x] `src/services/` convertido (8 módulos) — commit `a0d9d47`
- [x] `src/contexts/` + `src/hooks/` convertidos (4 módulos) — commit `82ac257`
- [x] `src/components/` convertido (25 componentes) — commit `ab6cd81`
- [x] `src/pages/` + `App` + `main` convertidos (22 arquivos) — commit `22161ec`
- [x] 21 arquivos de teste convertidos — commit `ebcb6f3`
- [x] Entry point do `index.html` corrigido para `main.tsx` — commit `dfd0cda`
- [x] Andaime `allowJs` removido + passo `typecheck` na CI — commit `07ab54a`

**Nenhum `firebase/*` foi removido. Nenhuma chamada ao Firestore mudou.** Sair do
Firestore é a Fase 3+.

---

## Commits (9, um por camada — AGENTS.md §9.4)

```
21ef14a chore(ts): introduz o ferramental de TypeScript no SPA
61fb71f refactor(ts): converte src/lib para TypeScript
a0d9d47 refactor(ts): converte src/services para TypeScript
82ac257 refactor(ts): converte src/contexts e src/hooks para TypeScript
ab6cd81 refactor(ts): converte src/components para TypeScript
22161ec refactor(ts): converte src/pages, App e main para TypeScript
ebcb6f3 refactor(ts): converte os arquivos de teste para TypeScript
dfd0cda fix(ts): aponta o entry point do index.html para main.tsx
07ab54a chore(ts): remove o andaime allowJs e adiciona typecheck na CI
```

Cada mensagem de commit lista, em corpo, as mudanças de forma com o argumento de
equivalência, e cola a prova daquela camada.

---

## Autorização

Esta OS **não cria nem altera rota** — o SPA continua falando com Firestore e com as
Cloud Functions exatamente como antes. A tabela de autorização de §6.3 não se aplica:
nenhuma decisão de autorização foi criada, movida, afrouxada ou removida. As
`firestore.rules` não foram tocadas (prova no `git diff --name-only`, abaixo).

---

## Arquivos novos criados

| Arquivo | Por quê |
|---|---|
| `tsconfig.json` | Config do SPA, separada de `api/tsconfig.json` |
| `src/vite-env.d.ts` | `/// <reference types="vite/client" />` (1 linha) |
| `src/types/index.ts` | Tipos compartilhados, **descartáveis**: OS 003+ os substitui por tipos derivados do schema Drizzle (AGENTS.md §3.3). O cabeçalho do arquivo diz isso |
| `src/lib/errors.ts` | `errorCode`/`errorMessage`: estreitam a variável de `catch`, que em `strict` é `unknown` |
| `src/test/asMock.ts` | Cast `unknown -> Mock` do vitest, para os dublês parciais dos testes |

---

## Testes — tabela por arquivo (AGENTS.md §9.3)

Todos os 21 arquivos foram **renomeados e convertidos**, nenhum teve assertion alterada.
Status `REFATORADO` aqui significa **só mudança sintática** (tipos, casts, `asMock`), nunca
mudança no que o teste prova.

| Arquivo | Testes | Status | O que mudou sintaticamente |
|---|---:|---|---|
| `src/components/checkout/__tests__/BoletoPaymentForm.test.tsx` | 11 | REFATORADO | `asMock(...)` no setup; `fireEvent.click(copyButton!)`; `vencimentoDiv!.textContent`; alias local do componente para a prop `onPaymentApproved` (ver dívida DT-19) |
| `src/components/checkout/__tests__/CardPaymentForm.test.tsx` | 14 | REFATORADO | `asMock(...)`; `installmentsSelect!` |
| `src/components/features/comments/__tests__/CommentForm.test.tsx` | 13 | REFATORADO | `asMock(...)`; `let resolveSubmit!: (value?: unknown) => void` |
| `src/components/features/comments/__tests__/CommentItem.test.tsx` | 12 | REFATORADO | `asMock(...)`; `.mockResolvedValue(undefined)` |
| `src/components/features/comments/__tests__/CommentsSection.test.tsx` | 12 | REFATORADO | `asMock(...)`; props do `MockAuthProvider` tipadas; `articleId={null as unknown as string}` (teste negativo) |
| `src/components/features/textToSpeech/__tests__/TextToSpeechPlayer.test.tsx` | 17 | REFATORADO | `asMock(...)` |
| `src/contexts/__tests__/AuthContext.test.tsx` | 10 | REFATORADO | `asMock(...)`; `let mockUnsubscribe: Mock`; callback de `onAuthStateChanged` tipado; `wrapper` com `ReactNode` |
| `src/contexts/__tests__/CartContext.test.tsx` | 19 | REFATORADO | `wrapper` com `ReactNode`; `JSON.parse(localStorage.getItem('cart') as string)` |
| `src/hooks/__tests__/useTextToSpeech.test.ts` | 18 | REFATORADO | Interfaces locais `MockUtterance`/`MockSpeechSynthesis` descrevendo os dublês já existentes; `onstart!()`; `delete (window as {...}).speechSynthesis` |
| `src/lib/__tests__/roles.test.ts` | 15 | REFATORADO | `asMock(...)`; `mockUser: User` com cast na atribuição |
| `src/lib/__tests__/sanitize.test.ts` | 13 | REFATORADO | Só a extensão (`.js` -> `.ts`); nenhuma linha de código mudou |
| `src/lib/__tests__/validators-supplier-integration.test.ts` | 12 | REFATORADO | Só a extensão |
| `src/lib/__tests__/validators.test.ts` | 64 | REFATORADO | `active: 'true'` com `as unknown as ProductInput`/`SupplierInput` (são os dois testes que provam a rejeição de `active` não booleano) |
| `src/pages/__tests__/Checkout.integration.test.tsx` | 7 | REFATORADO | `asMock(...)` |
| `src/pages/admin/__tests__/SupplierEditor.test.tsx` | 13 | REFATORADO | `asMock(...)` inclusive em `.mock.calls[0][0]` |
| `src/services/__tests__/auditService.test.ts` | 8 | REFATORADO | `asMock(...)` |
| `src/services/__tests__/commentService.test.ts` | 26 | REFATORADO | `asMock(...)`; `null as unknown as string` nos testes negativos de parâmetro faltando |
| `src/services/__tests__/likeService.test.ts` | 19 | REFATORADO | `asMock(...)`; `null as unknown as string` nos testes negativos |
| `src/services/__tests__/paymentService.test.ts` | 17 | REFATORADO | `asMock(...)`; `(id: string)` nos casos de `it.each` |
| `src/services/__tests__/supplierService.test.ts` | 16 | REFATORADO | `asMock(...)`; fixtures parciais com cast |
| `src/services/__tests__/userService.test.ts` | 7 | REFATORADO | `asMock(...)` |
| **TOTAL** | **343** | | **0 NOVO, 0 REMOVIDO, 0 assertion alterada** |

- Total: 343 (unit/componente) + 0 (integração de API — esta OS não cria rota)
- Passando: 343
- Falhando: 0 — **igual à baseline de `PROJECT_STATE.md` (343/343)**

---

## Prova literal (AGENTS.md §9.2 e §9.6)

### Duas execuções consecutivas da suíte

```
########## RUN 1 ##########

 Test Files  21 passed (21)
      Tests  343 passed (343)
   Start at  10:58:24
   Duration  6.67s (transform 1.90s, setup 6.95s, collect 5.77s, tests 16.60s, environment 12.77s, prepare 2.72s)

########## RUN 2 ##########

 Test Files  21 passed (21)
      Tests  343 passed (343)
   Start at  10:58:31
   Duration  6.89s (transform 1.91s, setup 7.64s, collect 5.60s, tests 16.32s, environment 12.91s, prepare 2.93s)
```

### Typecheck

```
> o-irmaozinho@0.0.0 typecheck
> tsc --noEmit
```
(sem nenhuma linha de erro — `tsc` não imprime nada quando passa)

### Lint

```
  8:5  warning  'deleteDoc' is defined but never used  @typescript-eslint/no-unused-vars

✖ 61 problems (0 errors, 61 warnings)
```
61 warnings é **exatamente** a contagem da baseline antes desta OS (verificada na
primeira camada). 0 errors.

### Build

```
✓ built in 3.12s

PWA v1.3.0
mode      generateSW
precache  118 entries (5264.88 KiB)
files generated
  dist/sw.js
  dist/workbox-dc521307.js
```
O aviso de chunk > 500 kB é a baseline conhecida (DT-07/DT-15), não regressão.

### Zero `.js`/`.jsx` em `src/`

```
$ find src -name "*.js" -o -name "*.jsx" | wc -l
0
$ find src -name "*.js" -o -name "*.jsx"
(nenhuma saída)
```

### Zero `any`, zero supressão de tipo

```
$ grep -rn ": any\|as any\|<any>\|any\[\]" src/
(exit 1 — nenhuma ocorrência)
$ grep -rn "@ts-ignore\|@ts-expect-error\|@ts-nocheck" src/
(exit 1 — nenhuma ocorrência)
```

**Nenhum `any` sobrou em `src/`, nem justificado.** A palavra `any` aparece apenas em
tipos de terceiros que o TypeScript imprime em mensagens (ex.: `Mock<any, any>` do
vitest), nunca escrita por nós.

### Escopo — nada de `api/`, `functions/` ou rules foi tocado

```
$ git diff --name-only release..HEAD | grep -E "^api/|^functions/|firestore.rules|vitest.rules.config"
(exit 1 — nenhum arquivo)
```

Arquivos fora de `src/` tocados (os 7, todos previstos na OS):
```
.eslintrc.cjs
.github/workflows/ci.yml
index.html
package-lock.json
package.json
tsconfig.json
vitest.config.js
```

```
$ git diff --stat release..HEAD | tail -1
 101 files changed, 6804 insertions(+), 5005 deletions(-)
```

### CI na branch

```
$ gh run list --branch feature/os-refactor-002-spa-typescript --limit 5
in_progress  docs: relatorio de execucao da OS_REFACTOR_002  CI  feature/os-refactor-002-spa-typescript  push  53148791919  31s  2027-01-01T14:01:42Z

$ gh run view 53148791919
✓ feature/os-refactor-002-spa-typescript CI · 53148791919
Triggered via push about 2 minutes ago

JOBS
✓ test in 1m48s (ID 164583003553)
```

Todos os passos passaram, **incluindo o `Typecheck (SPA)` novo e o
`Firestore Security Rules tests`** (que esta OS não toca). As *annotations* do run são
os 61 warnings de lint da baseline mais os avisos de deprecação do próprio GitHub
Actions (Node 20, `setup-java@v4`) — nenhum erro.

### `git mv` preservou o histórico (DoD: 3 arquivos)

```
$ git log --follow --oneline -- src/lib/sanitize.ts
61fb71f refactor(ts): converte src/lib para TypeScript
d41bf2a fix(seguranca): fecha as 4 vulnerabilidades críticas do Sprint 0
(2 commits)

$ git log --follow --oneline -- src/services/orderService.ts
a0d9d47 refactor(ts): converte src/services para TypeScript
91921bd feat(seguranca): cria pedido no servidor (R-08) — fecha a V-02
ee2858a Atualizações necessarias: Metodos de pagamento / ordens / testes e outros
(3 commits)

$ git log --follow --oneline -- src/pages/admin/ProductEditor.tsx
(6 commits, até `e5c7912 Troca de pele`)
```

### Nenhuma dependência de produção mudou

```
$ git diff release..HEAD -- package.json
```
Mostra apenas: `lint` com `.ts,.tsx`, script `typecheck` novo, e **4 devDependencies**
(`typescript`, `typescript-eslint`, `@typescript-eslint/parser`,
`@typescript-eslint/eslint-plugin`). O bloco `dependencies` não tem uma linha de diff.

### Lockfile — sem regressão do tipo DT-16

```
"optional": true  ->  release: 196   HEAD: 200
```
A contagem **cresceu**, nenhuma flag foi perdida. `npm install` rodou só na raiz;
`api/` não foi tocado.

---

## DoD

| # | Critério | Status | Prova |
|---|---|---|---|
| 1 | `tsconfig.json` do SPA, separado do da API, `strict: true` | ✅ | Arquivo + comentário de cabeçalho. **Desvio declarado:** não inclui `noUncheckedIndexedAccess` nem `exactOptionalPropertyTypes`, que `api/tsconfig.json` tem — ver Observações |
| 2 | `typescript` + ferramental instalados | ⚠️ cumprido com desvio | 4 devDeps em vez das 2 nomeadas na OS — ver Observações |
| 3 | `npm run typecheck` existe e passa | ✅ | Saída colada acima |
| 4 | Zero `.js`/`.jsx` em `src/` | ✅ | `find ... | wc -l` -> 0 |
| 5 | Renomeações com `git mv`, histórico preservado | ✅ | `git log --follow` em 3 arquivos |
| 6 | Um commit por camada | ✅ | 9 commits, listados acima |
| 7 | Zero `any` (ou justificado) | ✅ | `grep` -> exit 1. Nenhum `any` sobrou |
| 8 | Zero `@ts-ignore` | ✅ | `grep` -> exit 1 |
| 9 | 343 testes passando, nenhuma assertion alterada | ✅ | Duas execuções + tabela por arquivo |
| 10 | `npm run lint` sem erros novos | ✅ | 0 errors, 61 warnings (= baseline) |
| 11 | `npm run build` passa | ✅ | `✓ built in 3.12s` |
| 12 | Nenhum `firebase/*` removido | ✅ | Os imports continuam; `git diff` não remove nenhum |
| 13 | `api/`, `functions/`, rules intocados | ✅ | `git diff --name-only | grep` -> exit 1 |
| 14 | `allowJs` não sobrevive ao fim | ✅ | Removido em `07ab54a`; `grep allowJs tsconfig.json` -> vazio |
| 15 | Relatório de execução | ✅ | Este arquivo |
| 16 | CI verde na branch | ✅ | `gh run view 53148791919` -> `✓ feature/os-refactor-002-spa-typescript CI` / `✓ test in 1m48s`. Saída colada abaixo |
| 17 | Verificação manual no navegador | ❌ **NÃO FEITA** | Esta OS **não prova que o SPA funciona** — prova que compila, passa nos mesmos testes e builda. As 6 páginas de `content` não têm teste nenhum. A validação de tela é do PO, antes de `release` -> `main` (AGENTS.md §9.7) |

**Item 17 está marcado como não cumprido de propósito.** Marcar verificação manual sem
tê-la feito é o que §9.5 chama de falsificação.

---

## Dívidas Técnicas Identificadas

| ID sugerido | Dívida |
|---|---|
| **DT-17** | **`src/services/inventoryService.ts` é código morto com import que nunca existiu.** Importava `'../config/firebase'` — não há `src/config/` no repositório, e nunca houve (`git log --diff-filter=A` aponta o commit de criação `ee2858a`). **Nada no projeto importa este módulo.** Para fechar o DoD 4 (o arquivo precisa compilar) apontei para `'../lib/firebase'`, com comentário em arquivo explicando. Nenhum comportamento alcançável muda, porque o módulo não é alcançável. **Candidato a deleção — decisão de escopo, não minha** (§8.2) |
| **DT-18** | **`AuthContext` não expõe `loading`.** `ProtectedRoute`, `Login` e `SignUp` leem `loading` do contexto, mas o `AuthProvider` não o coloca no `value`. Nos três consumidores esse campo é sempre `undefined`, e o ramo de "carregando" deles **nunca executa**. Bug latente **pré-existente**, encontrado pela tipagem. Não corrigido: corrigir mudaria comportamento de tela, que esta OS proíbe. O campo está tipado como opcional com a explicação em docstring |
| **DT-19** | **`BoletoPaymentForm.test` passa `onPaymentApproved`, prop que o componente nunca declarou nem chamou** (confirmado em `git show release:src/components/checkout/BoletoPaymentForm.jsx`). Era uma prop ignorada silenciosamente. Em vez de inventá-la no componente, o teste usa um alias local tipado. Fase 4 decide se a callback deve existir |
| **DT-20** | **`dist/` está versionado no git apesar de estar no `.gitignore`.** `dist/index.html` é rastreado, então todo `vite build` suja a árvore de trabalho e precisa de `git checkout -- dist/index.html` antes de cada commit. Atrapalha qualquer OS que rode build |
| **DT-21** | **`src/types/index.ts` é deliberadamente frouxo e descartável.** Ele descreve o shape dos documentos do Firestore *como o código os usa hoje*, não um modelo de domínio. OS 003+ deve apagá-lo e derivar tipos do schema Drizzle (§3.3). Mantê-lo depois disso seria exatamente a duplicação DDL-vs-tipo que §3.3 proíbe |
| **DT-22** | O `tsconfig.json` do SPA não liga `noUncheckedIndexedAccess` nem `exactOptionalPropertyTypes`, que a API liga. Ligar agora, no mesmo commit da conversão, produziria centenas de erros em código da loja que a Fase 4 vai reescrever. Fica como endurecimento futuro, depois da Fase 4 |

---

## Observações para o CTO

### 1. Desvios declarados

- **4 devDependencies em vez de 2.** A OS nomeava `typescript` e `typescript-eslint`. O
  pacote unificado `typescript-eslint` v8 só expõe API de flat config (ESLint 9), e este
  projeto está em ESLint 8.57 com `.eslintrc.cjs`. Para o bloco `overrides` de `.ts/.tsx`
  funcionar foi preciso `@typescript-eslint/parser` e `@typescript-eslint/eslint-plugin`
  separados. Decisão conservadora (§8.1): não migrei o projeto para flat config — isso é
  mudança de ferramental que a OS não pede.
- **`tsconfig.json` não replica todas as flags da API.** A OS dizia "`strict: true`, como
  na API", não "todas as flags da API". Registrado como DT-22.
- **`npm run lint` continua com `--ext .js,.jsx,.ts,.tsx`.** A OS permitia estreitar para
  `.ts,.tsx` quando `src/` não tivesse mais `.js`. Não estreitei porque os arquivos de
  config da raiz (`vite.config.js`, `vitest.config.js`, `tailwind.config.js`,
  `postcss.config.js`) seguem em JS e deixariam de ser lintados.
- **`inventoryService` teve seu import corrigido** (DT-17). É a única mudança de `import`
  que não é consequência mecânica de renomear um arquivo. Justificada em arquivo e acima.

### 2. O `index.html` quebrou o build entre dois commits

O commit `22161ec` (pages) renomeou `main.jsx` para `main.tsx` mas não atualizou o
`<script src="/src/main.jsx">` do `index.html` — aquele passo rodou typecheck, lint e a
suíte, mas **não** rodou `vite build`, e só o build resolve o `src` do HTML. O conserto
está em `dfd0cda`, como commit próprio, em vez de `--amend`, para o histórico continuar
auditável. **Consequência:** `release..HEAD` builda, mas o commit `22161ec` isolado não.
Se isso for inaceitável para a granularidade de §9.4, a correção é um rebase que funde
`dfd0cda` em `22161ec` — digam e eu faço.

### 3. Método usado para não mudar comportamento

`strict` expõe dezenas de pontos genuinamente não-sólidos em código sem tipo, e quase todo
"conserto óbvio" muda comportamento. A regra que segui em todos eles: **preferir a forma
coercitivamente equivalente e o cast local, nunca a forma "mais segura" que altera o
caminho de falha.** Em particular:

| Usei | Recusei | Porque |
|---|---|---|
| `Number(x) * y` | `(x ?? 0) * y` | `undefined` deve continuar virando `NaN`, não `0` |
| `Number.isNaN(Number(x))` | `x == null \|\| isNaN(x)` | `isNaN(x)` já coagia; a forma nova é idêntica para todo `x` |
| `(x as number).toFixed()` | `(x ?? 0).toFixed()` | `undefined.toFixed()` deve continuar lançando |
| `order!.id` | `if (!order) return null` | Acrescentar guarda é ramo novo; o código antigo lançava ali |
| `e.currentTarget` em `<img onError>` | — | `error` em `img` não borbulha: `target === currentTarget` sempre |
| `errorCode(err)` | `(err as any).code` | `any` é proibido; o helper estreita de `unknown` |

Dois pontos em que eu tinha escrito a versão "melhor" e voltei atrás estão documentados
nas mensagens de commit das camadas de contexts/hooks e components (uma guarda a mais em
`useMercadoPago.onload`, que teria engolido o erro; e `?? 0` em `cartTotal`, que teria
trocado `NaN` por `0`).

### 4. Código da loja

`Checkout`, `OrderDetail`, `OrderDetailAdmin`, `ProductEditor`, `SupplierEditor`,
`OrdersManager`, `ProductsManager`, `SuppliersManager`, `orderService` e adjacentes foram
em **conversão mecânica, sem refinamento**, como o item 4 do escopo manda. Cada um desses
arquivos tem um comentário de cabeçalho dizendo isso. Não modelei domínio, não extraí
tipos bonitos e não consertei lógica torta encontrada no caminho — o que achei está nas
dívidas acima.

### 5. O que esta OS NÃO prova

Ela prova que o SPA **compila em `strict`, passa nos mesmos 343 testes e builda**. Ela
**não** prova que o SPA funciona na tela. As 6 páginas de `content` (`Home`, `Articles`,
`Chronicles`, `ArticleDetail`, `About`, `StoreUnderConstruction`) não têm teste algum, e o
fluxo de checkout só tem um teste de integração de 7 casos. A validação de tela continua
sendo do PO, antes da promoção `release` -> `main`.
