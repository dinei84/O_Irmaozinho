# PROJECT_CONTEXT — O Irmãozinho
**Última atualização:** 2026-12-31 | **Versão:** 2.0
**Mantenedor:** CEO/CTO (Claude LLM)

> **LEITURA OBRIGATÓRIA** para todo agente CLI antes de iniciar qualquer OS.
> Leia também: `AGENTS.md`, `PROJECT_STATE.md` e a OS designada.

> **⚠️ Esta versão reflete a arquitetura ALVO** (TypeScript + Postgres + API própria),
> aprovada em `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`. A migração está em curso:
> consulte `PROJECT_STATE.md` para saber quais fases já foram concluídas e
> `AGENTS.md` §2.0 para as regras de convivência entre as duas stacks.

---

## 1. Visão do produto

Blog cristão (artigos, crônicas, reflexões) com e-commerce integrado — o blog é o núcleo do produto, a loja é secundária e usa o mesmo sistema visual (ver `PROJECT_SPEC.md` para a especificação completa de design, aprovada pela diretoria).

**Escala atual:** um único usuário real (o PO) e baixo volume de dados. Isso é o que torna
a refatoração viável sem dual-write nem migração de senhas — mas **não** é licença para
abrir mão de paginação ou de autorização: ambas são requisito de toda OS
(`AGENTS.md` §3.4 e §4.1).

## 2. Stack e Infraestrutura

| Camada | Tecnologia | Observação |
|--------|-----------|------------|
| Frontend | React 18 + Vite 5 + React Router 6 | SPA. Migrando para TypeScript |
| Estilo | Tailwind CSS 3 + Framer Motion | Paleta e tipografia conforme `PROJECT_SPEC.md` (terracota/oliva/Spectral+Mulish) |
| Linguagem | TypeScript (back e front) | Tipos derivados do schema, nunca escritos em paralelo ao DDL |
| API | TypeScript + Node 20, em container | **Google Cloud Run**. Dockerfile próprio (D-09) |
| Banco | **Postgres gerenciado pelo Supabase** | Supabase é Postgres, não plataforma — o cliente nunca fala com ele (D-04) |
| ORM / Migrations | **Drizzle** | SQL visível, migrations versionadas, tipos derivados (D-08) |
| Pool de conexões | **Supavisor**, transaction mode, porta 6543 | Nunca conexão direta — ver `AGENTS.md` §3.5 |
| Auth | Sessão emitida pela própria API | Role em tabela, não em custom claim |
| Pagamento | Mercado Pago (PIX, boleto, cartão) via adapter de gateway | Abstração herdada da stack antiga, portada |
| Hospedagem do SPA | Firebase Hosting + `rewrite` de `/api/**` → Cloud Run | Mesma origem, sem CORS, headers preservados (D-12) |
| Sanitização | DOMPurify (`src/lib/sanitize.js`) | Ponto único de sanitização de HTML |
| Testes | Vitest (unitário) + integração da API contra Postgres real | Nunca mock de banco em teste de autorização |

**Legado em desmonte:** Cloud Firestore, Firestore Rules, Cloud Functions, SDK do Firebase
no cliente. Ver `AGENTS.md` §2.4 para a lista do que morre e do que sobrevive.

---

## 3. Modelo de Trabalho Multi-Agente

```
Product Owner (Humano — Dinei)
    │ priorização, decisões de produto e de pagamento/LGPD
    ▼
CEO / CTO (Claude LLM)
    │ gera OS, revisa código, valida DoD, atualiza STATE, emite próxima OS
    ▼
CLI Agents / Subagentes (Claude Code / Gemini / Codex)
    │ implementam, testam, commitam, reportam
    ▼
Repositório Git — 1 branch por OS a partir de release; merge para release após
    revisão do CTO; promoção release → main é decisão do PO (`AGENTS.md` §9.7)
```

**Regra:** CLI Agents nunca decidem escopo. Dúvidas registradas no relatório e resolvidas pelo CTO na próxima OS.

**Paralelismo:** mais de um agente pode trabalhar simultaneamente **desde que em
contextos e arquivos disjuntos** (`AGENTS.md` §0.2). As fases de caminho crítico do
refactor não paralelizam.

---

## 4. Arquitetura

Ports/adapters **assimétricos e deliberados** (decisão D-11): ports globais nas bordas que
precisam ser trocáveis; cerimônia hexagonal de domínio apenas no contexto de loja, que é o
único que a justifica. A assimetria é a resposta explícita ao risco de over-engineering
levantado pelo PO.

```
api/
├── src/
│   ├── domain/        ← entidades e regras puras (sem infra, sem SQL, sem HTTP)
│   │   └── orders/    ← único contexto com cerimônia hexagonal completa
│   ├── ports/         ← INTERFACES: repositories (global), AuthProvider,
│   │                     PaymentGateway, StorageProvider, MailProvider
│   ├── adapters/      ← implementações: postgres/ (Drizzle), payment/, ...
│   ├── usecases/      ← 1 caso de uso = 1 intenção de negócio
│   ├── http/          ← rotas, controllers, middlewares (authn/authz), paginação
│   └── db/            ← schema Drizzle + migrations
└── Dockerfile

src/                   ← SPA
├── components/ contexts/ hooks/ lib/ pages/
└── services/          ← clientes HTTP tipados. ÚNICA camada que fala com a API
```

**Fluxo obrigatório de uma requisição:**
```
Componente → src/services/*.ts → HTTP (mesma origem, /api/**)
   → http/: autenticação → autorização → validação de entrada
   → usecases/: orquestra, recalcula valores no servidor
   → ports/repositories → adapters/postgres → Supavisor → Postgres
```

Nenhuma etapa é pulável. Em especial: **não existe rota sem decisão de autorização
explícita** — "público" é uma decisão declarada, não a ausência de uma (`AGENTS.md` §4.1).

---

## 5. Domínio — Entidades Principais

| Entidade | Conceito | Observação |
|----------|---------|------------|
| **users** | Perfil do usuário autenticado | Role em tabela, verificada pela API a cada requisição |
| **content** | Artigo/crônica/reflexão do blog | Núcleo do produto. Escrita só ADMIN. `body` passa por sanitização antes de renderizar |
| **products** | Produto da loja | Leitura pública só se `active = true`; escrita só ADMIN |
| **suppliers** | Fornecedor/editora (marketplace) | Leitura autenticado; escrita só ADMIN |
| **orders** | Pedido de compra | Criação: dono autenticado, mas **valor sempre recalculado na API**, nunca aceito do cliente. Update restrito (ADMIN, ou dono cancelando) |
| **comments** | Comentário em artigo | Identidade do autor vem da sessão, nunca do corpo da requisição. Edição: só autor, campos restritos, janela de 1h. Delete físico proibido |
| **likes** | Curtida | Dono cria/remove o próprio like |
| **audit_logs** | Log de auditoria | Append-only: sem update, sem delete, em nenhuma circunstância |

**Contadores agregados** (`likesCount`, `commentsCount`) eram colunas mantidas à mão por
`increment()` na stack antiga — padrão proibido na nova (`AGENTS.md` §3.4). Viram
`COUNT(*)` com índice ou coluna mantida por trigger, decidido por OS.

---

## 6. Glossário

- **OS (Ordem de Serviço):** unidade de trabalho emitida pelo CTO para um CLI Agent
- **Port / Adapter:** `port` é a interface (o que o domínio precisa); `adapter` é a implementação concreta (Postgres, Mercado Pago). O domínio depende do port, nunca do adapter
- **Use-case:** uma intenção de negócio orquestrada (`CreateOrder`, `PublishArticle`) — onde a decisão acontece
- **Migration:** alteração versionada de schema, aplicada em ordem e nunca editada depois de aplicada
- **Keyset pagination:** paginação por cursor (`WHERE (created_at, id) < $cursor`), preferida a `LIMIT/OFFSET` em listagem cronológica
- **Supavisor:** pooler de conexões do Supabase. Em transaction mode a conexão não é sua entre transações — nada de estado de sessão no Postgres
- **RLS (Row Level Security):** mecanismo do Postgres usado aqui como **defesa em profundidade com negação total**, não como implementação da autorização (que mora só na API — D-10)
- **RBAC:** controle de acesso por role (`admin`/`user`) — autenticação sozinha não é suficiente
- **Idempotência:** garantia de que reprocessar a mesma requisição/webhook não duplica efeito (cobrança, pedido)
- **Gateway (pagamento):** adapter que isola o provedor real (Mercado Pago) do resto do sistema
- **Webhook:** endpoint que recebe notificações assíncronas do provedor sobre status de pagamento. **Valida assinatura antes de processar**
- **DoD:** Definition of Done — checklist obrigatório antes de qualquer commit

---

## 7. Estado Funcional e Dívidas Técnicas

O estado funcional atual, o roadmap e as dívidas técnicas **não são duplicados aqui** para evitar dois documentos contando histórias diferentes (regra já em vigor em `docs/README.md`). Fontes de verdade:

- **Estado atual, fases concluídas do refactor e próximas ações:** `PROJECT_STATE.md`
- **Plano da refatoração e decisões D-01..D-12:** `docs/arquitetura/PLANO_REFATORACAO_BACKEND.md`
- **Roadmap anterior (contexto histórico):** `PLANO_DE_ACAO.md`
- **Vulnerabilidades e plano de remediação:** `docs/seguranca/AUDITORIA_SEGURANCA.md` e `docs/seguranca/PLANO_REMEDIACAO.md`
