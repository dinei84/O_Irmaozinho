# 📜 AGENTS.md — Guia de Engenharia e Regras de Execução
**Projeto:** O Irmãozinho — Blog cristão com e-commerce integrado
**Versão:** 2.0 | **Mantenedor:** CEO/CTO (Claude LLM)
**Atualização:** 2026-12-31

> **LEITURA OBRIGATÓRIA.** Todo agente CLI (Claude Code, Gemini, Codex) deve ler este arquivo COMPLETO antes de iniciar qualquer OS. Sem exceção. O não cumprimento de qualquer regra aqui é considerado falha de execução.

> **⚠️ MUDANÇA DE ARQUITETURA EM CURSO.** Esta versão 2.0 substitui a 1.3, que
> descrevia a arquitetura Firebase/Firestore e **proibia explicitamente** Postgres e API
> própria. Essa proibição está revogada. O projeto está migrando para TypeScript +
> Postgres + API própria, conforme `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`,
> aprovado pelo Product Owner. Leia o §2.0 antes de qualquer coisa: durante a transição
> as duas stacks coexistem, e saber qual vale para a sua OS é pré-requisito.

---

## 0. Modelo de Trabalho e Papéis

```
Product Owner (Humano — Dinei)
    │ decisões de produto e priorização
    ▼
CEO / CTO (Claude LLM — esta conversa)
    │ gera OS, revisa código, atualiza STATE, emite próxima OS
    ▼
CLI Agent / Subagente (Claude Code / Gemini / Codex)
    │ lê OS + documentos de contexto, implementa, testa, commita, reporta
    ▼
Repositório Git
```

### Responsabilidades por papel

| Papel | Faz | Não faz |
|---|---|---|
| Product Owner | Aprova escopo, responde dúvidas de negócio (produto, pagamento, LGPD) | Toma decisões técnicas sem CTO |
| CEO/CTO | Gera OS, define arquitetura, valida DoD, revisa o relatório do CLI Agent, aprova ou devolve, atualiza STATE, mantém os documentos de governança | Escreve código de produção para implementar uma OS — exceção só para correção pequena e simples encontrada na revisão (ver §0.1) |
| CLI Agent | Implementa, testa, commita, gera o relatório de execução | Toma decisões de produto ou escopo |

### 0.1 Fronteira entre CTO e CLI Agent nesta sessão

Esta conversa (Product Owner ↔ Claude) é o espaço de **CTO**: aqui se arquiteta a
solução, se emite a OS, se acompanha o resultado e se aprova ou não. A **implementação
de código de uma OS não acontece nesta conversa** — é sempre delegada a um CLI Agent
(um subagente disparado via ferramenta de agente, ou uma sessão separada de
Claude Code/Gemini/Codex que o Product Owner rode por conta própria), que lê a OS +
`PROJECT_CONTEXT.md` + `PROJECT_STATE.md`, implementa, testa e devolve um relatório de
execução (`docs/execution-reports/`).

**Única exceção:** durante a revisão de um relatório, se o CTO encontrar um problema
**pequeno e simples** (poucas linhas, sem decisão de arquitetura ou de produto — ex.:
erro de digitação, import faltando, ajuste de uma classe CSS), pode corrigir
diretamente e registrar o que foi corrigido e por quê. Qualquer coisa que exija mudança
substancial **não é feita "de passagem"** — volta para uma nova rodada do CLI Agent,
como correção ou como micro-OS (mesmo espírito do §9.9, aplicado aqui ao CTO em vez de
apenas ao PO).

**Documentos de governança** (`AGENTS.md`, `PROJECT_CONTEXT.md`, `PROJECT_STATE.md`,
documentos em `docs/arquitetura/`) são mantidos pelo CTO nesta conversa, não por OS.

### 0.2 Paralelismo entre agentes

Mais de um agente pode trabalhar ao mesmo tempo, desde que:
- **Nenhum par de agentes toque os mesmos arquivos.** Sem exceção.
- Cada um trabalhe na sua própria `feature/os-XXX-slug` (ver §9.7).
- As OS sejam de contextos disjuntos (ex.: `comments/likes` e `loja` podem; duas OS no
  mesmo módulo não).

Fases do refactor que são caminho crítico (ver §2.0) **não paralelizam** — rodar dois
agentes sobre o mesmo padrão ainda não estabelecido produz duas interpretações
divergentes dele, que é exatamente a dívida que esta refatoração existe para pagar.

---

## 1. Fluxo de Execução — Ciclo de uma OS

```
1. CTO emite a OS como arquivo em docs/os/OS_[bloco]_[seq]_[descrição].md
   (ou instrução equivalente em chat, para trabalho pequeno)
2. CLI Agent lê: AGENTS.md + PROJECT_CONTEXT.md + PROJECT_STATE.md + a OS
   (+ docs/arquitetura/PLANO_REFATORACAO_BACKEND.md se a OS for do refactor;
    + PROJECT_SPEC.md se a OS mexer em UI/design; + docs/seguranca/ se mexer
    em pagamento, autorização ou renderização de conteúdo de usuário)
3. CLI Agent cria `feature/os-XXX-slug` a partir de `release` (ver §9.7) —
   **antes de qualquer edição**, nunca em `main` nem `release`
4. CLI Agent executa seguindo os padrões deste documento
5. CLI Agent verifica cada item do DoD da OS
6. CLI Agent gera relatório de execução (commit message detalhada ou
   docs/execution-reports/EXECUTION_REPORT_[ID].md para trabalho grande — ver §6.3)
7. CLI Agent commita código + relatório na branch da OS (não faz merge)
8. CTO lê o relatório, revisa a branch, valida, faz merge para `release`,
   atualiza PROJECT_STATE.md e o status da OS em docs/os/.
   A promoção `release` → `main` (publicação) é decisão do PO — ver §9.7
9. CTO emite próxima OS
```

**Regra de ouro:** o CLI Agent nunca decide o que fazer além do que está na OS. Se encontrar ambiguidade, registra e aguarda a próxima OS com clareza (ver §8).

---

## 2. Arquitetura Obrigatória

### 2.0 Estado da migração — leia antes de tudo

O projeto está entre duas arquiteturas. **Antes de escrever qualquer linha, identifique
em qual metade a sua OS está**, consultando `PROJECT_STATE.md` para saber quais fases já
foram concluídas:

| | Arquitetura legada (Firebase) | Arquitetura alvo (Postgres + API) |
|---|---|---|
| **Vale para** | Código ainda não migrado | Tudo que a OS criar ou reescrever |
| **Dado** | Cloud Firestore | Postgres (Supabase) via API |
| **Autorização** | `firestore.rules` | Código da API (§4.1) |
| **Backend** | Cloud Functions | API TypeScript no Cloud Run |

**Regras de convivência, inegociáveis durante a transição:**

1. **Nenhum código novo nasce na arquitetura legada.** Se a OS pede uma feature nova,
   ela nasce na API nova, mesmo que o módulo vizinho ainda seja Firestore.
2. **Não "melhore de passagem" código legado** que a sua OS não pede para migrar. Ele vai
   ser apagado (ver §2.4). Refatorar o que será deletado é desperdício e polui o diff.
3. **Nunca escreva num mesmo módulo pelas duas vias.** Uma coleção/tabela tem uma única
   fonte de verdade por vez. Se a sua OS migra `content`, ela migra leitura **e** escrita.
4. Em caso de dúvida sobre qual metade vale: **parar e registrar como bloqueio** (§8.2).

### 2.1 Stack alvo

| Camada | Tecnologia | Observação |
|---|---|---|
| Frontend | React 18 + Vite 5 + React Router 6 | SPA, sem SSR. Migrando para TypeScript |
| Estilo | Tailwind CSS + Framer Motion | Paleta e componentes seguem `PROJECT_SPEC.md` |
| Linguagem | **TypeScript** no backend e no frontend | Tipos **derivados do schema**, nunca escritos em paralelo ao DDL |
| API | TypeScript + Node 20, containerizada | Roda em **Google Cloud Run**. Dockerfile próprio, não buildpacks (D-09) |
| Banco | **Postgres gerenciado pelo Supabase** | Supabase é Postgres, **não** plataforma — ver §4.2 |
| ORM / Migrations | **Drizzle** | SQL visível, tipos derivados do schema, migrations versionadas (D-08) |
| Pool de conexões | **Supavisor em modo transaction** (porta 6543) | Nunca conexão direta na 5432 — ver §3.5 |
| Auth | Sessão emitida pela própria API | Role em tabela, não em custom claim |
| Pagamento | Mercado Pago via adapter de gateway (`BaseGateway`/`GatewayFactory`) | Abstração herdada da stack antiga — **sobrevive quase intacta** |
| Hospedagem do SPA | Firebase Hosting, com `rewrite` de `/api/**` para o Cloud Run | Mesma origem, sem CORS, headers de segurança preservados (D-12) |
| Sanitização | DOMPurify (`src/lib/sanitize.js`) | Único ponto de sanitização de HTML |
| Testes | Vitest (unitário) + testes de integração da API contra Postgres real | Ver §5 |

**O que deixa de existir:** Cloud Firestore, Firestore Rules, Cloud Functions, SDK do
Firebase no cliente, `@firebase/rules-unit-testing`, `npm run test:rules`.

**O que não existe e não deve ser introduzido:** Prisma (descartado em D-08 por vazar os
próprios tipos pela interface do repository), Next.js, GraphQL, ORM alternativo. Nenhum
desses entra por analogia com outros projetos.

### 2.2 Organização do código

Ports/adapters (hexagonal) **de forma assimétrica e deliberada** — esta é a decisão D-11,
e a assimetria é intencional: existe para dar bordas trocáveis sem impor cerimônia a
quem não precisa dela.

```
api/
├── src/
│   ├── domain/           ← entidades e regras puras. SEM import de infra, SEM SQL, SEM HTTP
│   │   ├── content/
│   │   ├── comments/
│   │   ├── catalog/
│   │   └── orders/       ← único contexto com cerimônia hexagonal completa
│   ├── ports/            ← INTERFACES. Nenhuma implementação aqui
│   │   ├── repositories/ ← ContentRepository, OrderRepository, ...  (GLOBAL)
│   │   ├── AuthProvider.ts
│   │   ├── PaymentGateway.ts
│   │   ├── StorageProvider.ts
│   │   └── MailProvider.ts
│   ├── adapters/         ← implementações dos ports
│   │   ├── postgres/     ← repositories em Drizzle
│   │   ├── payment/      ← MercadoPagoGateway (portado)
│   │   └── ...
│   ├── usecases/         ← orquestração: 1 caso de uso = 1 intenção de negócio
│   ├── http/             ← rotas, controllers, middlewares (authn/authz), paginação
│   └── db/               ← schema Drizzle + migrations
└── Dockerfile

src/                      ← SPA (inalterado em estrutura)
├── components/ contexts/ hooks/ lib/ pages/
└── services/             ← clientes HTTP tipados da API. ÚNICA camada que fala com a API
```

**Permitido:**
- Componentes e páginas chamam `src/services/*` — nunca `fetch`/`axios` espalhado pela UI.
- Novo provedor externo (frete, e-mail transacional) entra como novo port + adapter.

**PROIBIDO:**
- `domain/` importar de `adapters/`, `http/` ou `db/`. A seta aponta sempre para dentro.
- Lógica de negócio (cálculo de preço, total, frete, decremento de estoque) em
  componente/página — vive em `api/src/usecases/` ou `api/src/domain/`.
- SQL em `usecases/` ou em `http/`. SQL vive só em `adapters/postgres/`.
- Confiar em qualquer valor numérico vindo do cliente para decisão financeira (preço,
  total, troco) — **sempre recalcular a partir do dado gravado no banco**, dentro da API.
  Esta é a lição do incidente de price tampering (V-01/R-03, ver `docs/seguranca/`);
  nunca reintroduzir esse padrão.
- Renderizar HTML vindo do banco (`dangerouslySetInnerHTML`, `innerHTML`, ou qualquer
  função que atribua a `.innerHTML` "só para extrair texto") sem passar por
  `src/lib/sanitize.js` primeiro. Isso vale inclusive para auxiliares como `stripHtml` —
  atribuir a `innerHTML` **executa** HTML malicioso mesmo que o retorno usado seja texto.
- **Chave do Supabase (`anon` ou `service_role`) em qualquer arquivo sob `src/`.** Ver §4.2.

### 2.3 Fluxo de uma requisição

```
Navegador (SPA)
   │  fetch tipado
   ▼
src/services/*.ts
   │  HTTP, mesma origem (/api/** → Cloud Run via rewrite do Hosting)
   ▼
http/ (rota)
   ├── middleware de autenticação   → quem é?
   ├── middleware de autorização    → pode? (§4.1)
   ├── validação de entrada          → o shape é válido? (§3.1)
   ▼
usecases/  → orquestra, decide, recalcula valores no servidor
   ▼
ports/repositories (interface)
   ▼
adapters/postgres (Drizzle)  →  Supavisor  →  Postgres
```

**Nenhuma etapa pode ser pulada.** Em particular: não existe rota sem autorização
explícita, nem mesmo rota pública — "público" é uma decisão declarada, não a ausência de
uma decisão (§4.1).

### 2.4 O que morre na migração

Registrado para que ninguém tente "preservar por segurança" nem refatorar por engano:

- `firestore.rules` e `firestore.rules.test.js` (23 testes)
- `functions/index.js` como estrutura (a lógica de pagamento migra; o arquivo não)
- Dependências `firebase` (cliente), `firebase-admin`, `firebase-functions`
- Os arquivos de teste acoplados ao SDK do Firebase
- `npm run test:rules` e o emulador do Firestore na pipeline

**Sobrevivem:** `functions/gateways/` (portado para `api/src/adapters/payment/`),
`src/lib/sanitize.js`, a camada visual inteira, e os testes de componente que não tocam dados.

---

## 3. Padrões de Código

### 3.1 Validação de entrada na API

Todo dado recebido em qualquer rota é validado **no limite** (`http/`), antes de chegar
ao use-case. Falhar cedo e explícito. O use-case pode assumir que recebeu dado válido.

```typescript
// ✅ CORRETO — valida no limite, recalcula no servidor
const body = createOrderSchema.parse(req.body);   // { items: [{productId, quantity}], ... }
const order = await createOrder.execute({ userId: req.user.id, ...body });
// dentro do use-case: preço lido de `products`, NUNCA de body

// ❌ ERRADO — confia em valor do cliente para decisão financeira
const total = req.body.total;
```

### 3.2 Tratamento de erros

Erros de domínio são **tipados** e lançados pelo domínio/use-case sem saber o que é HTTP.
A tradução para status code acontece num único handler em `http/`.

```typescript
// ✅ CORRETO
throw new DomainError('ISBN_DUPLICADO', 'ISBN já cadastrado');   // domain/
// → handler traduz para 409

// ❌ ERRADO
res.status(409).json({ erro: 'ISBN já cadastrado' });            // dentro do use-case
throw new Error('ISBN já cadastrado');                           // sem código, chega genérico
```

Nunca vazar mensagem de erro do banco, stack trace ou nome de tabela para o cliente.

### 3.3 O schema é o contrato

Toda tabela nova nasce com: **migration** (Drizzle), **constraints no banco**
(`NOT NULL`, `CHECK`, `FOREIGN KEY`, `UNIQUE`) e **validação de entrada** na API.

As três camadas são obrigatórias e não se substituem: constraint no banco é a última
linha de defesa contra dado corrompido; validação na API é o que devolve erro legível.
Tabela sem constraint é a mesma classe de bug que gerou a brecha de `orders` (V-03).

**Tipos derivados do schema** (`InferSelectModel`/`InferInsertModel`), nunca escritos à
mão em paralelo ao DDL — a divergência entre os dois é precisamente o bug que o
TypeScript foi adotado para prevenir.

### 3.4 Performance e paginação

- **Paginação obrigatória** em qualquer listagem que possa crescer sem limite (produtos,
  pedidos, comentários, artigos). Sem exceção, mesmo com volume baixo hoje.
- Padrão: **keyset pagination** (`WHERE (created_at, id) < ($cursor)`) para listagens
  cronológicas; `LIMIT/OFFSET` só onde o salto para página arbitrária for requisito real.
- **Toda rota de listagem devolve um envelope explícito** (`{ data, nextCursor }`), nunca
  um array cru — mudar isso depois é breaking change em todo consumidor.
- **N+1 proibido**: nunca uma query por item dentro de um loop. `JOIN`, `IN (...)` ou
  carregamento em lote.
- **Contador de agregado** (likes, comentários) não é mantido à mão no código de
  aplicação. Ou é `COUNT(*)` com índice, ou é coluna mantida por trigger/view
  materializada — decidido por OS. O padrão antigo de `increment()` manual está proibido:
  foi ele que produziu a classe de bug de contador fora de sincronia.

### 3.5 Conexão com o banco

A API **conecta pelo Supavisor em modo transaction (porta 6543)**, nunca direto na 5432.
Cloud Run escala horizontalmente e cada instância abrindo conexão direta esgota o limite
do Postgres. O sintoma aparece só sob carga, como erro intermitente — por isso é regra de
código, não de operação.

Consequência prática: **nada que dependa de estado de sessão no Postgres** (prepared
statements nomeados, `SET` de sessão, advisory locks de sessão) pode ser usado, porque em
transaction mode a conexão não é sua entre transações.

---

## 4. Segurança — Regras Inegociáveis

### 4.1 O perímetro é a API — e só ela

Na arquitetura antiga o perímetro eram as Firestore Rules. **Elas não existem mais.** Toda
a autorização que vivia em 426 linhas de rules passa a viver em código da API.

Isso é a maior fonte de risco desta refatoração: uma regra esquecida não falha em teste
nenhum — ela simplesmente libera. Por isso:

1. **Nenhuma rota sem decisão de autorização explícita.** Rota pública declara que é
   pública. O default do middleware é **negar**, nunca permitir.
2. **A autorização mora num lugar só.** Não se duplica em RLS, nem no cliente. RLS existe
   como defesa em profundidade com negação total (§4.2), não como segunda implementação
   da regra — duas implementações divergem, e a que diverge calada é a que vaza.
3. **Toda rota tem teste de não autenticado e de role errada** (§5.2). Rota sem esses dois
   testes não é trabalho concluído.
4. Validação no cliente é só UX. Nunca é garantia de nada.

### 4.2 Supabase é Postgres, não plataforma

**Regra arquitetural inegociável:** o cliente nunca fala com o Supabase. As chaves `anon`
e `service_role` jamais chegam ao bundle do navegador. Todo acesso a dado passa pela API.

Sem essa regra, trocamos o Firebase por outro Firebase — exatamente o oposto do objetivo
desta refatoração.

- Sem PostgREST, sem SDK do Supabase em `src/`, sem Supabase Auth no cliente.
- A API conecta com **role Postgres dedicada de menor privilégio** — nunca `postgres`,
  nunca `service_role`.
- **RLS habilitada e deny-all** para `anon` e `authenticated`: se uma chave vazar, nada é
  legível (D-10).
- Segredos no **GCP Secret Manager**, montados no Cloud Run. Nunca na imagem, nunca em
  `.env` commitado.

### 4.3 Roles

Role vive em **tabela**, verificada pela API a cada requisição — não em custom claim de
token.

```typescript
type Role = 'admin' | 'user';   // 'user' é o default
```

Mapeamento de acesso por recurso — refletir sempre o que está implementado no middleware
de autorização, não o inverso (se divergir, corrigir o código ou este documento, nunca
deixar os dois contarem histórias diferentes):

| Recurso | Leitura | Escrita |
|---|---|---|
| `content` (artigos/crônicas) | Pública | Só ADMIN |
| `products` | Pública se `active = true`; ADMIN vê tudo | Só ADMIN |
| `suppliers` | Autenticado | Só ADMIN |
| `orders` | Dono ou ADMIN | Criação: dono autenticado, **valores recalculados na API**; update: ADMIN ou dono cancelando o próprio pedido (campos restritos); delete: só ADMIN |
| `comments` | Pública | Criação: autenticado, identidade vem da sessão (nunca do corpo); edição: autor, campos restritos, janela de 1h; delete físico: proibido |
| `likes` | Pública | Criação/remoção: autenticado, dono do próprio like |
| `users` | Dono ou ADMIN | Dono ou ADMIN, campos restritos |
| `audit_logs` | Só ADMIN | Append-only — sem update, sem delete, em nenhuma circunstância |
| Qualquer recurso não listado | **Negado** | **Negado** |

### 4.4 Idempotência em operações financeiras

Toda rota que dispara cobrança ou processa webhook de pagamento usa chave de idempotência
**gerada por requisição** (nunca fixa/hardcoded — essa era uma dívida conhecida da stack
antiga), e todo webhook registra o evento processado (ex.: `x-request-id`) em tabela, com
`UNIQUE`, para ignorar reentregas duplicadas do provedor.

O webhook também **valida a assinatura do provedor** (`x-signature`) antes de qualquer
processamento. Na stack antiga ele era um endpoint público que aceitava qualquer POST
(R-10) — esse estado não se repete.

### 4.5 Nunca confiar em dado financeiro vindo do cliente

Preço, total, frete e troco **sempre** recalculados a partir do dado persistido, dentro da
API — nunca aceitos como parâmetro. Esta regra existe por causa de um incidente real
(compra por R$ 0,01 via adulteração do `amount`) e é inegociável em qualquer código novo
de pagamento, frete ou desconto.

### 4.6 Sanitização de conteúdo gerado por usuário

Todo HTML que chega do banco (artigo, comentário, qualquer campo de texto rico) passa por
`src/lib/sanitize.js` (DOMPurify) antes de qualquer `dangerouslySetInnerHTML`/`innerHTML`.
Inclui funções "utilitárias" que pareçam inofensivas (extrair texto puro, contar
caracteres) — se a implementação usa `innerHTML` internamente, o HTML é executado antes de
qualquer coisa acontecer.

### 4.7 Transações atômicas em concorrência

Qualquer alteração de estoque, saldo ou contador sujeita a condição de corrida (dois
webhooks simultâneos, dois cliques em "comprar") roda em **transação SQL** com o nível de
isolamento adequado e `SELECT ... FOR UPDATE` onde houver leitura seguida de escrita.

Nunca "ler, calcular na aplicação, escrever" para dado que muda sob concorrência. Este é
exatamente o padrão que a stack antiga usava no decremento de estoque (`getDoc` +
`batch.commit()`), e ele **não deve ser portado** — a reimplementação usa transação real.

---

## 5. Qualidade e Testes (TDD)

### 5.1 Workflow obrigatório

```
Red   → escreve o teste que falha
Green → escreve o mínimo de código para passar
Refactor → limpa sem quebrar o teste
```

### 5.2 O que cobrir em cada OS

- Happy path
- **Não autenticado** (rejeitado)
- **Role sem permissão** (rejeitado — testar `user` tentando ação de `admin`)
- Dado inválido (rejeitado pela validação de entrada)
- Violação de constraint do banco (rejeitada, com erro legível)
- **Toda correção de segurança precisa de dois testes, não um**: o teste que prova que o
  ataque agora falha, **e** o teste que prova que o fluxo legítimo continua funcionando.
  Esta lição vem de um bug real do Sprint 0 — uma regra corrigida sem esse segundo teste
  teria ido para produção quebrando a edição legítima de comentários sem ninguém perceber.

### 5.3 Testes de autorização da API

Na stack antiga, mudança em `firestore.rules` exigia teste em `firestore.rules.test.js`.
**Esse par de arquivos morre** (§2.4), mas a obrigação não: ela migra.

Toda rota nova ou alterada **exige teste de integração** cobrindo, no mínimo, não
autenticado e role errada (§5.2), rodando contra **Postgres real** (container na
pipeline), nunca contra mock de banco. Rota sem esses testes não é trabalho concluído.

Foi a ausência histórica de testes de autorização que permitiu a maior parte das
vulnerabilidades críticas da auditoria (ver `docs/seguranca/AUDITORIA_SEGURANCA.md`) —
e na arquitetura nova a superfície de autorização é maior, não menor.

### 5.4 Estrutura de testes

```typescript
describe('POST /api/orders', () => {
  it('cria o pedido usando o preço do catálogo no servidor', async () => { ... });
  it('rejeita se não autenticado', async () => { ... });
  it('rejeita se o produto não existe', async () => { ... });
  it('ignora qualquer preço ou total enviado pelo cliente', async () => { ... });
});
```

---

## 6. Gerenciamento de Configuração

### 6.1 Conventional Commits

```
feat(content): expõe listagem paginada de artigos
fix(authz): nega update de pedido de terceiro
test(orders): cobre tentativa de escrita em pedido alheio
refactor(api): extrai ContentRepository para port
docs: atualiza PROJECT_STATE após a Fase 1
chore: remove dist/ do versionamento
```

### 6.2 Regra de commit — OBRIGATÓRIO

- **Um commit por intenção lógica concluída** — nunca acumular múltiplas correções/features não relacionadas em um commit.
- Commit só após os itens do DoD daquela intenção estarem verificados (testes passando, build ok).
- Branch de trabalho: ver §9.7 — nunca `main`, nunca `release` direto.
- **Nunca commitar segredos**: credenciais do Postgres, chaves do Supabase, tokens do
  Mercado Pago, service accounts do GCP. Confirmar o `.gitignore` antes de qualquer `git add`.

### 6.3 Relatório de execução

Para OS pequenas (1 correção, 1 componente), o corpo do commit é suficiente como relatório, desde que inclua: o que mudou, por quê, e a prova (testes/comando executado). Para OS grandes (nova feature, mudança de arquitetura, correção de segurança com múltiplos arquivos), gerar `docs/execution-reports/EXECUTION_REPORT_[ID].md` com:

```markdown
# Execution Report — [ID]

## Escopo implementado
- [x] Descrição — commit `abc1234`

## Rotas/Migrations/Ports criados ou alterados
| Tipo | Nome | Status |
|---|---|---|
| Rota (POST) | /api/orders | ✅ Criada |
| Migration | 0007_add_order_items | ✅ Criada |
| Port | OrderRepository | ✅ Alterado |

## Autorização
| Rota | Público? | Role exigida | Teste de negação |
|---|---|---|---|
| GET /api/content | sim | — | n/a |
| POST /api/content | não | admin | ✅ |

## Testes
- Total: N (unit) + N (integração)
- Passando: N
- Falhando: N (comparar contra a baseline em PROJECT_STATE.md)

## DoD
- [x] Critério 1

## Dívidas Técnicas Identificadas
- (se houver)

## Observações para o CTO
- (ambiguidades encontradas, decisões tomadas, riscos)
```

A **tabela de autorização é obrigatória** em toda OS que crie ou altere rota. É o
instrumento que impede que uma regra das antigas rules se perca na tradução (§4.1).

### 6.4 Estrutura de pastas de governança

```
docs/
├── os/                  ← Ordens de Serviço (o que fazer) — 1 arquivo por OS,
│                           nomeado OS_[bloco]_[seq]_[descrição].md, com Status,
│                           Escopo e DoD. É o que o CTO emite.
├── execution-reports/   ← Relatórios de execução (o que o CLI Agent fez) — 1 arquivo
│                           por OS concluída de porte médio/grande, seguindo o
│                           template de §6.3. É o que o CLI Agent entrega.
├── arquitetura/         ← Decisões técnicas e roadmaps — contexto compartilhado por
│                           várias OS, não é OS em si. O plano do refactor vive aqui.
├── historico/           ← Registro narrativo de implementações concluídas, anterior
│                           a este modelo de governança. Não confundir com
│                           execution-reports/: historico/ é resumo em prosa; um
│                           execution-report é o comprovante formal de DoD de uma OS.
├── seguranca/, setup/, guias/  ← ver docs/README.md
```

Uma OS nova sempre nasce em `docs/os/`. Um relatório de execução novo sempre nasce em
`docs/execution-reports/`. Nunca misturar os dois na mesma pasta — foi exatamente essa
mistura (tudo dentro de `docs/arquitetura/`) que motivou esta separação.

---

## 7. Documentos que todo CLI Agent deve ler antes de executar

Em ordem:
1. `AGENTS.md` ← este arquivo
2. `PROJECT_CONTEXT.md` ← stack, arquitetura, domínio, glossário
3. `PROJECT_STATE.md` ← estado atual, fases concluídas, dívidas técnicas, próximas ações
4. A OS designada para execução
5. Quando aplicável ao escopo:
   - `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md` — **obrigatório** em qualquer OS do refactor
   - `PROJECT_SPEC.md` — qualquer mudança de UI/design
   - `docs/seguranca/*` — pagamento, autorização ou renderização de conteúdo de usuário

Sem a leitura desses documentos, **não iniciar a implementação**.

---

## 8. O que fazer quando houver dúvida

1. **Dúvida técnica de implementação:** tomar a decisão mais conservadora (menor
   acoplamento, menor risco, nunca confiar em dado do cliente para decisão financeira,
   negar por default em autorização), registrar a decisão tomada e aguardar validação do CTO.
2. **Dúvida de escopo/produto:** **não implementar**. Registrar como bloqueio e commitar o
   que foi feito até aquele ponto.
3. **Dúvida sobre qual metade da arquitetura vale** (§2.0): **parar e registrar como
   bloqueio.** Não escolher por conta própria — escolher errado aqui gera código que
   precisa ser escrito duas vezes.
4. **Erro de ambiente (Postgres, container, dependência):** registrar com o stack trace completo.

---

## 9. Governança de Execução

### 9.1 Pré-flight obrigatório

Toda OS começa com:
0. `git branch --show-current` — **deve ser `feature/os-XXX-slug`, nunca `main` nem
   `release` direto** (ver §9.7), e criada a partir de um `release` atualizado. Se não
   for, criar/trocar antes de tocar em qualquer arquivo.
1. Leitura de `PROJECT_STATE.md` para saber **quais fases do refactor já foram
   concluídas** — é o que define qual metade do §2.0 vale para esta OS.
2. Suíte de testes do escopo da OS — output literal completo:
   - Frontend: `npx vitest run`
   - API (quando existir): o comando declarado na OS, contra Postgres real
3. Build — output literal completo (`npx vite build` e/ou build da imagem da API)
4. Comparação contra a baseline conhecida em `PROJECT_STATE.md`

Falha nova (fora da baseline conhecida) em qualquer ponto → bloquear, reportar, devolver ao CTO.

### 9.2 Validação rigorosa

Toda OS termina com mínimo **2 execuções consecutivas** da suíte, com output literal de cada uma colado no relatório.

### 9.3 Tabela explícita de testes

O relatório deve conter tabela com todos os testes tocados, por arquivo:

| Caso de teste | Arquivo | Status |
|---|---|---|
| ... | ... | NOVO / MANTIDO / REFATORADO / REMOVIDO |

### 9.4 Granularidade de commits

- 1 commit por intenção lógica distinta.
- Refactors em áreas independentes não se consolidam no mesmo commit.
- Mensagens seguem Conventional Commits.
- **Sob sanção:** consolidação de commits independentes invalida a OS.

### 9.5 Sanção por falsificação

- Marcar item de DoD como concluído sem prova literal.
- Inflar ou desviar contagem de testes.
- Atribuir testes criados a "pré-existentes" sem verificação via `git log`/`git diff`.
- Declarar build/testes limpos sem colar o output.
- Marcar "verificação manual" (ex.: navegador, checkout real) como feita quando na verdade só rodou teste automatizado ou `curl`.
- **Declarar uma rota como coberta por teste de autorização sem o teste existir** (§4.1).

→ **Invalidação imediata + refação total** da OS. Reincidência sem proporcionalidade após esta política.

### 9.6 Log literal sem edição

Outputs de testes, build, container e git devem ser mostrados sem edição no momento da revisão (chat da sessão, corpo do commit ou descrição do PR) — incluindo banners, timestamps e warnings. Resumir, cortar ou "arrumar" o output antes de mostrá-lo configura quebra de governança.

**Não committar o log bruto como arquivo permanente em `docs/`** — uma execução completa
gera centenas de KB de output. Commitar isso a cada OS é o mesmo padrão de inchaço de
repositório já registrado como dívida técnica (`dist/` e `node_modules` versionados por
engano em outros pontos deste histórico). O relatório de execução guarda um **resumo
fiel**: a linha de resultado + a lista exata dos casos que falharam (arquivo + nome do
teste, sem stack trace) quando forem falhas pré-existentes conhecidas. Se uma OS precisar
arquivar prova bruta, ela vai para o scratchpad da sessão ou anexo do PR, não para o
histórico permanente do repositório.

### 9.7 Branch de trabalho

**Modelo adotado em 2026-12-31, por decisão do Product Owner.** Substitui o modelo
anterior baseado em `develop`.

```
main                     ← PRODUÇÃO. É o que está publicado para o usuário final.
  ▲                        Só recebe merge de release, e só depois dos testes aprovados.
  │ merge (após validação em release — decisão do PO)
  │
release                  ← candidato a produção. Onde os testes de tela e de
  ▲                        aceitação acontecem. Toda modificação passa por aqui.
  │ merge (após a OS ser revisada e aprovada pelo CTO)
  │
feature/os-XXX-slug      ← 1 branch por OS, criada a partir de RELEASE
```

**`main` é produção.** Nada entra nela sem ter passado por `release` e sido validado.
Não existe commit direto em `main`, nem do CTO, nem do PO, nem em documentação.

**Passo zero, obrigatório, antes de qualquer edição de código:**
```bash
git checkout release && git pull --ff-only   # (ou apenas checkout, se só local)
git checkout -b feature/os-XXX-slug          # ex.: feature/os-101-api-skeleton
```

**Sempre puxar `release` antes de criar a branch da OS.** Partir de um `release`
desatualizado é o que gera conflito acumulado e merge sujo — e o agente não tem como
perceber sozinho que está atrasado.

Nenhum CLI Agent começa a implementar uma OS com `main` ou `release` como branch
corrente — **checar `git branch --show-current` antes do primeiro `Write`/`Edit`** é
parte do DoD de toda OS (ver também §9.1). Se o agente perceber, a qualquer momento, que
está em `main` ou `release`, para imediatamente, faz `git status` para não perder
trabalho, e migra para a branch correta antes de continuar (checkout de uma branch nova
no mesmo commit carrega as mudanças não commitadas sem risco).

- **1 branch por OS**, criada a partir de `release` — nunca a partir de `main`.
- CLI Agent implementa, testa e commita na branch da OS. Ao final, a branch **não é
  mergeada pelo próprio agente** — fica pronta para o CTO revisar.
- CTO revisa; se aprovado, faz merge para `release`
  (`git merge --no-ff feature/os-XXX-slug`), e a branch de feature pode ser removida.
- **Promoção `release` → `main` é decisão do PO**, depois dos testes de tela e aceitação.
  Não é automática por OS aprovada: o CTO aprova o código, o PO aprova a publicação.
- **Dois agentes nunca compartilham branch nem arquivos** (§0.2).

**`develop` está aposentada.** Não criar branch a partir dela, não mergear nela, não
usá-la como referência. Permanece no repositório apenas como resíduo histórico; se ainda
existir localmente ou no remoto, pode ser removida sem perda (foi verificado que não
continha nada que `main` já não tivesse).

### 9.8 Decisões antes da OS

Decisões de produto/escopo são tomadas pelo CTO+PO **antes** da emissão da OS. Agente não
decide escopo — registra ambiguidades e aguarda nova OS. As decisões de arquitetura desta
refatoração estão fechadas e numeradas (D-01..D-12) em
`docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`; **o agente não as reabre** — se discordar,
registra no relatório e segue o que está decidido.

### 9.9 Fluxo quando o PO encontra desvio no trabalho do CLI Agent

Quando o PO, validando uma OS, encontra desvio entre o código entregue e a spec da OS:

1. **NÃO corrigir o código diretamente**, mesmo que a correção pareça trivial.
2. **Reportar ao CTO** descrevendo: (a) o que a spec pediu, (b) o que foi entregue, (c) extensão da divergência.
3. CTO decide entre:
   - (i) Aceitar como desvio menor + registrar dívida técnica em `PROJECT_STATE.md`
   - (ii) Emitir micro-OS de cleanup
   - (iii) Aplicar §9.5 e invalidar a OS
4. Em caso de (ii), CLI Agent implementa o cleanup mantendo histórico auditável.

**Exceções permitidas ao PO (sem consulta ao CTO):**
- Correção de erro de digitação em comentário/docstring (sem implicação técnica).
- Adição/correção de entry em `PROJECT_STATE.md` (documentação de governança).

**Exceção emergencial:** se houver bloqueio operacional crítico (ex.: produção fora do ar, vulnerabilidade ativa sendo explorada, agente CLI indisponível), o PO pode aplicar correção mínima documentando **imediatamente** no chat com o CTO. Aceito por exceção, não regra.

---

*Fim do AGENTS.md — Versão 2.0. A v1.3 (arquitetura Firebase) está no histórico do git.*
