# Plano de Refatoração do Backend — O Irmãozinho

**Status:** Decisões fechadas — Fase 0 em execução
**Data:** 2026-12-31
**Autor:** CEO/CTO (Claude LLM)
**Aprovação de escopo:** Product Owner (Dinei)
**Natureza:** Documento de arquitetura — **não é uma OS**. Nenhuma OS de código deve
ser emitida antes de §3/D-06 (reescrita do `AGENTS.md`) estar concluída.

---

## 1. Motivação

Avaliação do PO sobre o estado atual, registrada textualmente:

> "vejo ele com muita preocupação com segurança, performance, escalabilidade (...) a
> maneira que a loja foi construída me parece muito amadora, quase uma 'colcha de
> retalhos', fui empilhando código, construindo puxadinhos e fica difícil dar manutenção"

Objetivo: backend profissional, em TypeScript, com interfaces bem definidas e bordas
recambiáveis, sobre Postgres, com paginação estruturada em toda listagem que possa crescer.

---

## 2. Diagnóstico medido

Levantado por leitura direta do código em 2026-12-31 — não estimado.

### 2.1 A descoberta central

**O backend a reconstruir não são as Cloud Functions. São as Firestore Rules.**

`firestore.rules` tem 426 linhas e carrega hoje **todo** o perímetro de autorização e
validação de 9 coleções (`content`, `products`, `suppliers`, `orders`, `comments`,
`likes`, `users`, `audit_logs`, `admins`). As 4 Cloud Functions cobrem exclusivamente
pagamento.

Sair do Firestore **apaga a camada de autorização inteira**. Cada `allow` das rules vira
código de aplicação que precisa ser escrito, testado e não esquecido em nenhuma rota.
Esse é o maior risco do projeto — e também o maior ganho: 426 linhas de DSL ilegível
viram código com teste unitário.

### 2.2 Superfície a tocar

| Artefato | Tamanho | Destino |
|---|---|---|
| `firestore.rules` | 426 linhas, 9 coleções | Autorização em código na API |
| `firestore.rules.test.js` | 23 testes | **Morrem** — substituídos por testes de API |
| `functions/index.js` | 735 linhas | Rotas / use-cases da API |
| `functions/gateways/` | ~390 linhas | **Sobrevive quase intacto** (já é port/adapter) |
| `src/services/*` | 8 arquivos, ~45 KB | Viram clientes HTTP tipados |
| Páginas importando `firebase/firestore` direto | 10 arquivos | Passam a consumir services |
| Testes acoplados a Firebase | 10 de ~21 arquivos | Reescrever |
| Coleções → tabelas | 9 | Schema relacional + migrations |

### 2.3 Fatos que reduzem o projeto

1. **Realtime quase não existe.** `onSnapshot` aparece em 3 pontos, todos aguardando
   confirmação de pagamento (`PixPaymentForm`, `BoletoPaymentForm`, `Checkout`) — ou seja,
   só na loja, que está desligada. O blog usa leitura comum. Não é preciso replicar
   realtime: só resolver "o pagamento caiu?", via SSE ou polling.
2. **O auth é portável.** Apenas 5 APIs em uso (`signInWithEmailAndPassword`,
   `createUserWithEmailAndPassword`, `signOut`, `onAuthStateChanged`, `updateProfile`)
   mais `getIdTokenResult` lendo a custom claim de role. Sem login social, sem MFA.
3. **O schema já está escrito.** As funções `isValidArticle`, `isValidProduct`,
   `isValidSupplier` e `isValidComment` nas rules **são** o schema de fato: campos
   obrigatórios, tipos e limites de tamanho. Converter para DDL é mecânico.
4. **Um único usuário real** (o PO) e **baixo volume de dados** — informado pelo PO.
5. **A loja está desligada** (`StoreUnderConstruction.jsx`) — o contexto de e-commerce
   pode ser reconstruído sem cutover ao vivo.

Os itens 4 e 5 eliminam a necessidade de dual-write, feature flags de migração e
migração cuidadosa de hashes de senha. Ver D-07.

---

## 3. Decisões tomadas

### D-01 — TypeScript com migrations versionadas
Sobre NoSQL schemaless não havia contrato algum. Com Postgres + TS o contrato existe
duas vezes (DDL + tipos). **Os tipos devem ser derivados do schema**, nunca escritos à
mão em paralelo ao DDL — a divergência entre os dois é o bug que esta decisão existe
para prevenir. Ferramenta concreta: ver A-01.

### D-02 — POO cirúrgica, não universal
Classe onde há identidade e polimorfismo: adapters, repositories, gateways, use-cases.
Função pura + tipo onde é cálculo (preço, total, validação, formatação). `BaseGateway`
é o nível de referência. POO em tudo produz o outro tipo de amadorismo
(`AbstractOrderValidatorFactoryService`) — explicitamente fora de escopo.

### D-03 — Hexagonal localizada no contexto de loja
Decisão do PO: ports/adapters com cerimônia completa no contexto de e-commerce
(pagamento, frete, estoque), onde existe segunda implementação plausível. Contextos de
conteúdo/comentários/likes ficam em serviços em camadas simples — são CRUD e não
ganham nada com a cerimônia.

**Ressalva do CTO, registrada:** o **port de persistência (repositories) é global**, não
localizado. Se só a loja tiver repository atrás de interface, a promessa de "recambiável"
falha exatamente onde ela mais importaria — trocar o provedor de Postgres. Interface de
repository é barata (é só um `interface`); a cerimônia hexagonal de domínio é que não é.
Escopo exato pendente em A-04.

### D-04 — Postgres gerenciado pelo Supabase, acessado **somente** pela API
Supabase entra como **Postgres gerenciado**, não como plataforma. Sem PostgREST, sem
SDK do Supabase no navegador, sem RLS carregando a lógica de autorização.

**Regra arquitetural inegociável:** o cliente nunca fala com o Supabase. As chaves
`anon` e `service_role` jamais chegam ao bundle do navegador. Todo acesso a dado passa
pela API. Sem essa regra, trocamos o Firebase por outro Firebase — o oposto do objetivo
declarado em §1.

Endurecimento previsto: role Postgres dedicada de menor privilégio para a API (nunca
`postgres` nem `service_role`), segredos no GCP Secret Manager, e restrição de rede no
Supabase se o plano permitir. Estratégia de RLS pendente em A-03.

### D-05 — API no Google Cloud Run
Escolha do PO (Google Cloud, possivelmente containerizado). Cloud Run é o encaixe:
escala a zero, cobra por uso, e **o projeto GCP já existe** — todo projeto Firebase é um
projeto GCP, então não há conta nova, billing novo nem IAM novo para criar.

Dois pontos operacionais que precisam entrar no esqueleto desde o primeiro dia:

- **Pool de conexões.** Cloud Run escala horizontalmente; cada instância abrindo conexão
  direta esgota o limite do Postgres rapidamente. A API deve conectar pelo **Supavisor em
  modo transaction** (porta 6543), não direto na 5432. Este é o bug nº 1 da combinação
  serverless + Postgres gerenciado, e é silencioso até virar incidente.
- **Co-locação de região.** Cada requisição atravessa a internet pública até o Supabase.
  Cloud Run e o projeto Supabase devem ficar na mesma região geográfica. Há um conflito
  potencial com A-02 — ver lá.

### D-06 — `AGENTS.md` reescrito antes da primeira OS de código
O `AGENTS.md` §2.1 vigente diz literalmente: *"Não existe: Prisma, Postgres, Express,
Next.js, JWT emitido pela própria aplicação. Não introduzir esses conceitos em código ou
documentação por analogia com outros projetos"*, e o §2.2 declara que o projeto não é
Clean Architecture em camadas.

Ou seja: **o documento que todo CLI Agent é obrigado a ler antes de executar proíbe
exatamente esta refatoração.** Emitir OS de código antes de corrigi-lo produz agente
bloqueado ou, pior, metade da implementação em cada paradigma. `AGENTS.md` e
`PROJECT_CONTEXT.md` são reescritos na Fase 0.

### D-07 — Sem deploy do trabalho pendente (revisão de recomendação anterior)
O CTO havia recomendado deployar Sprint 0 + R-08 + OS_PAYMENT_001 antes de refatorar,
para não trabalhar por cima de vulnerabilidade aberta em produção. **Essa recomendação
está revista** à luz de §2.3 item 4: com um único usuário e a loja desligada, a exposição
real das 4 críticas é próxima de zero — V-01/V-03 dependem de pedidos (loja off) e V-04
depende de um segundo usuário autenticado criando conteúdo (não existe).

Gastar um dia de passos humanos para publicar código que morre na Fase 5 não se paga.
**Decisão: não deployar; ir direto à refatoração.** Se a loja for reativada ou um segundo
usuário for criado antes do corte, esta decisão deve ser reaberta na hora.

---

## 4. Decisões fechadas na segunda rodada

Aprovadas pelo PO em 2026-12-31, junto com a ressalva de D-03.

### D-08 — Drizzle como ORM e ferramenta de migrations
SQL visível, tipos derivados do schema, migrations nativas, sem engine em runtime, e se
esconde bem atrás de um repository. Prisma foi descartado: DX melhor, mas vaza os
próprios tipos pela interface do repository, atritando com D-03.

### D-09 — Dockerfile próprio, não buildpacks
Reprodutível, e é o que torna o alvo de deploy recambiável — premissa de §1.

### D-10 — RLS habilitada e deny-all no Supabase
RLS ligada com negação total para as roles `anon` e `authenticated`; a role dedicada da
API recebe grants explícitos. Se uma chave vazar, nada é legível. Defesa em profundidade
sem duplicar a lógica de autorização em dois lugares — ela mora na API, e só lá.

### D-11 — Fronteira do hexagonal
**Ports globais:** persistência, auth, pagamento, storage, e-mail.
**Cerimônia de domínio:** só no contexto de loja.

O PO levantou — corretamente — o risco de over-engineering, e essa preocupação segue
valendo como critério de revisão. A assimetria é a resposta a ela: uma `interface` de
repository custa quase nada e é o que permite sair do Supabase; cerimônia hexagonal de
domínio custa caro e por isso fica restrita ao único contexto que a justifica.

### D-12 — SPA servido pelo Firebase Hosting, com rewrite para o Cloud Run
`/api/**` reescrito para o serviço Cloud Run: mesma origem (sem CORS), CDN preservado e
os headers de segurança já configurados em `firebase.json` continuam valendo — inclusive
a CSP atual, cujo `connect-src 'self'` passa a cobrir a API sem alteração.

**Pendência de região — RESOLVIDA na Fase 1 (OS_REFACTOR_001):** não há conflito com
D-05. `southamerica-east1` (São Paulo) está entre as 39 regiões suportadas pelo rewrite,
e o Supabase oferece `sa-east-1` (São Paulo). Com a ressalva de que **mesma região aqui é
mesma cidade, não mesma rede**: o Supabase roda em AWS e o Cloud Run em GCP, então cada
query atravessa a fronteira entre as duas nuvens pela internet pública. A co-locação
elimina a latência transcontinental, não o salto entre nuvens — é o melhor alcançável
nesta arquitetura, e ao volume deste projeto é suficiente.

**Restrição de ingress herdada desta decisão — inegociável enquanto D-12 valer:** o
rewrite de Hosting → Cloud Run **exige Ingress = "All"** no serviço. Serviço em
"Internal" ou "Internal and Cloud Load Balancing" faz o rewrite falhar com 403.

Consequência, que precisa estar escrita antes do provisionamento: a URL `*.run.app` da
API é **publicamente alcançável e não pode ser restringida por rede**. Isso reduz o
endurecimento de rede antevisto em D-04 e faz do middleware de autorização
(`api/src/http/plugins/authorization.ts`, §4.1 do AGENTS.md) **literalmente o único
perímetro da aplicação** — não há segunda camada atrás dele, nem firewall, nem VPC,
nem Firestore Rules como havia antes.

Daí decorrem três obrigações, duas delas **já cumpridas pela Fase 1** (conferido na
revisão, não assumido):
1. ✅ Rate limiting e proteção contra força bruta **na própria API** — não existe camada
   de rede para absorver abuso. Implementado no login (`LOGIN_RATE_LIMIT_MAX` /
   `LOGIN_RATE_LIMIT_WINDOW_MINUTES`), com teste dedicado em
   `src/http/__tests__/loginRateLimit.test.ts`.
2. ✅ `/api/health` não vaza infraestrutura: devolve só `{status, database}`, sem host,
   versão, schema nem mensagem de driver. Ela é pública **na internet**, não só para o
   Hosting.
3. 🔲 **Permanece como regra para as próximas fases:** nenhum endpoint administrativo ou
   de diagnóstico fica "protegido por ser interno". Não existe interno.

Se em algum momento o endurecimento de rede passar a ser requisito, a saída é trocar o
rewrite por um Load Balancer com Cloud Armor na frente — o que custa a simplicidade de
D-12 e reabre a questão de same-origin. **Não é decisão desta fase.**

**Região do Supabase é decisão de ida só** (trocar exige migrar para projeto novo), então
ela é escolhida explicitamente na OS de provisionamento, nunca por default.

### D-13 — Fastify + Zod
Fastify pela maturidade, suporte TS de primeira classe, encapsulamento por plugin e hook
único de erro (serve `AGENTS.md` §3.2). Zod para validação no limite (§3.1). Descartados:
Express (modelo de middleware antigo, TS fraco), NestJS (cerimônia que D-11 recusa), Hono
(ótimo, mas ecossistema mais raso para API containerizada convencional), JSON Schema puro
(menos ergonômico que Zod para o mesmo fim).

### D-14 — Sessão opaca em cookie httpOnly, argon2id para senha
Token opaco persistido em tabela `sessions`, não JWT. Dá revogação imediata e dispensa
rotação de segredo — a escolha conservadora de `AGENTS.md` §8.1. Ao volume deste projeto,
uma consulta indexada por requisição é irrelevante. Hash de senha com **argon2id**.

### D-15 — `users.role` como enum do Postgres
Não tabela de roles separada. Duas roles (`admin`/`user`) não justificam junção, e um enum
numa coluna é tabela do mesmo jeito — satisfaz §4.3 sem cerimônia. Mesmo espírito de D-11:
estrutura onde ela paga, não por simetria.

### D-16 — SPA inteiro para TypeScript, em OS própria
**Decisão do Product Owner, 2027-01-01.** O `AGENTS.md` §2.1 já declarava TypeScript no
frontend, mas o repositório não tinha `typescript`, nem `tsconfig`, nem lint de `.ts` — 59
`.jsx` e 28 `.js`, ~18.400 linhas. A divergência passou despercebida porque toda OS anterior
era de backend ou de UI.

O PO optou por migrar **o SPA inteiro**, não só `src/services`, ciente do custo. O CTO dividiu
a execução em duas OS sequenciais (`OS_REFACTOR_002` e `OS_REFACTOR_003`): linguagem e dado
não entram no mesmo diff, porque a Fase 2 é o molde e precisa ser revisável linha a linha.

Ressalva registrada: cerca de um terço das linhas é código da loja, que a Fase 4 reescreve.
A OS_002 manda convertê-lo **mecanicamente, sem refinamento**, para limitar o desperdício que
o `AGENTS.md` §2.0 regra 2 alerta.

### D-17 — `content` sem coluna de contador
**Decisão do CTO, 2027-01-01.** `likesCount`/`commentsCount` vivem hoje no documento de
`content`, mantidos por `increment()` manual a partir de `likeService` e `commentService` —
serviços que a Fase 2 não migra. Tirar `content` do Firestore sem mais nada quebra os dois.

A tabela `content` nasce **sem contador**: o §3.4 proíbe agregado mantido à mão por código de
aplicação, e o §2.0 regra 3 proíbe duas fontes de verdade. Durante a janela até a Fase 3, a
contagem de likes passa a ser derivada da própria coleção `likes` por agregação
(`getCountFromServer`), e `commentsCount` some sem substituto — nenhum `.jsx` exibia esse
número. Efeito colateral positivo: o padrão `increment()` manual morre antes da Fase 3, e a
contagem fica sempre correta em vez de congelada.

## 5. Fasamento

Revisado após §2.3 itens 4 e 5. A Fase de auth, originalmente apontada como a mais
arriscada, deixou de ser: com um único usuário, migrar auth é recriar uma conta.

| Fase | Escopo | Observação |
|---|---|---|
| **0** | ✅ **CONCLUÍDA** (2026-12-31) — `AGENTS.md` v2.0, `PROJECT_CONTEXT.md` v2.0, D-08..D-15, modelo de branches `release`/`main` | Sem código. Bloqueava todas as outras |
| **1** | ✅ **CONCLUÍDA** (2026-12-31, CI verde em 2027-01-01) — 20/20 do DoD, mergeada em `release` | — |
| **2** | 📋 **OS EMITIDAS — duas, sequenciais** (2027-01-01): `OS_REFACTOR_002` (SPA inteiro para TypeScript, decisão do PO — só linguagem, Firestore intacto) e `OS_REFACTOR_003` (`content` ponta a ponta) | **O molde.** Público, read-heavy, risco mínimo. Prova a cadeia inteira: DDL → repository → use-case → controller → cliente → página. Separadas porque um diff com 87 arquivos trocando de linguagem **e** a fonte de verdade de `content` mudando é irrevisável |
| **3** | `comments` + `likes` | Resolve de quebra os contadores desnormalizados (`likesCount`/`commentsCount`): em Postgres some a classe inteira de bug de contador fora de sincronia |
| **4** | Loja: `products`, `suppliers`, `orders`, pagamento | Loja desligada ⇒ dá para fazer certo: estoque em transação real, `orders` normalizado, gateway portado |
| **5** | Corte: desliga Firestore, remove SDK do cliente, apaga rules e seus 23 testes | — |

**A Fase 2 é a mais importante.** Ela define o padrão replicado nas Fases 3 e 4. Se sair
torta, a refatoração inteira sai torta — e merece a revisão mais rigorosa do CTO.

---

## 6. Paralelismo e uso de subagentes

Decisão do PO: usar subagentes para implementar. Ganho real, com uma restrição que
precisa estar clara no planejamento:

- **Fases 0, 1 e 2 são estritamente sequenciais.** Nenhuma paraleliza. A Fase 1 não
  começa sem o `AGENTS.md` corrigido; a Fase 2 não começa sem o esqueleto; e a Fase 2 é
  o molde que as seguintes copiam. Rodar agentes em paralelo aqui produz duas
  interpretações divergentes do mesmo padrão.
- **A partir da Fase 3 o paralelismo paga:** Fase 3 (comments/likes) e Fase 4 (loja) são
  contextos disjuntos, em arquivos disjuntos, e podem rodar simultaneamente.
- **Dois agentes nunca tocam os mesmos arquivos.** Cada um na sua
  `feature/os-XXX-slug`, conforme `AGENTS.md` §9.7.

Em resumo: subagentes economizam tempo na segunda metade do projeto, não no caminho
crítico inicial.

---

## 7. Riscos

| Risco | Severidade | Mitigação |
|---|---|---|
| Autorização esquecida em alguma rota ao traduzir as 426 linhas de rules | **ALTA** | Inventário rota-a-rota derivado das rules atuais, como artefato de DoD da Fase 2; teste de "não autenticado" e "role errada" obrigatório por endpoint (`AGENTS.md` §5.2) |
| Esgotamento de conexões Cloud Run → Postgres | MÉDIA | Supavisor em transaction mode desde a Fase 1 (D-05) |
| Chave do Supabase vazar para o bundle | MÉDIA | Regra de D-04 + verificação no CI de que `supabase` não aparece em `dist/` |
| Fase 2 estabelecer um padrão ruim e ser copiada 2x | MÉDIA | Revisão de CTO mais rigorosa nessa fase; não iniciar Fases 3/4 antes da aprovação |
| Branch da OS criada a partir de `release` desatualizado | BAIXA | `git pull --ff-only` em `release` é passo zero do pré-flight (`AGENTS.md` §9.1/§9.7) |

---

## 8. O que morre nesta refatoração

Registrado para que ninguém tente "preservar por segurança":

- `firestore.rules` e `firestore.rules.test.js` (23 testes)
- Dependência `firebase` no cliente e `firebase-admin`/`firebase-functions` no servidor
- `functions/index.js` como estrutura (a lógica de pagamento migra; o arquivo não)
- Os 10 arquivos de teste acoplados ao SDK do Firebase
- `npm run test:rules` e o emulador do Firestore na pipeline

Sobrevivem: `functions/gateways/` (portado), `src/lib/sanitize.js`, a camada visual
inteira, e os testes de componente que não tocam dados.

---

*Documento vivo. Todas as decisões de arquitetura estão fechadas; alterações
posteriores entram como nova decisão numerada, nunca editando uma existente.*
