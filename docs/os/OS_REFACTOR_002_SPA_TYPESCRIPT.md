# OS_REFACTOR_002 — Migração do SPA para TypeScript

**Status:** ✅ **Concluída** — revisada e aprovada pelo CTO, mergeada em `release` em 2027-01-01. Relatório: `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_002.md`. **Item de DoD não cumprido e declarado:** verificação manual em navegador. Dívidas deixadas: DT-17..DT-22
**Branch:** criar `feature/os-refactor-002-spa-typescript` a partir de `release` — nunca em
`main` nem `release` (`AGENTS.md` §9.7). **Passo zero, antes de qualquer edição**, e sempre
depois de `git pull --ff-only` em `release`.
**Porte:** G
**Fonte:** decisão do Product Owner em 2027-01-01 + `AGENTS.md` §2.1 ("TypeScript no backend
**e no frontend**").
**Paralelismo:** **proibido.** Toca praticamente todo arquivo de `src/` — nenhuma outra OS
pode rodar ao mesmo tempo (`AGENTS.md` §0.2).

---

## Contexto e motivação

O `AGENTS.md` §2.1 declara TypeScript no frontend e chama `src/services/*` de "clientes HTTP
tipados". **O repositório não faz isso.** Levantamento de 2027-01-01:

| Fato | Valor |
|---|---|
| `typescript` em `devDependencies` | **ausente** |
| `tsconfig.json` na raiz | **não existe** |
| Arquivos `.jsx` em `src/` | 59 |
| Arquivos `.js` em `src/` | 28 |
| Linhas em `src/` (sem contar `api/`) | ~18.400 |
| Arquivos de teste | 21 (343 testes) |
| `npm run lint` | cobre só `--ext .js,.jsx` |

Nunca houve OS que introduzisse TypeScript no cliente. O documento descreve uma arquitetura
alvo que o código não alcançou, e isso vinha passando despercebido porque toda OS anterior
era de backend ou de UI.

**Por que isto é uma OS separada da Fase 2.** O Product Owner decidiu migrar o SPA inteiro.
A Fase 2 (`content` ponta a ponta) é o molde replicado nas Fases 3 e 4 e **merece a revisão
mais rigorosa do CTO** (`PLANO_REFATORACAO_BACKEND.md` §5). Um único diff contendo
"87 arquivos mudaram de linguagem" **e** "a fonte de verdade de `content` mudou de banco"
é irrevisável: qualquer erro de autorização ou de dado se esconde no ruído de 18 mil linhas
reescritas. As duas coisas são sequenciais, não simultâneas:

```
OS_REFACTOR_002 (esta)  →  só linguagem. Firestore intacto. Zero mudança de comportamento.
OS_REFACTOR_003         →  só dado. content sai do Firestore para a API, já em TS.
```

Esta OS é deliberadamente **chata**: ela não pode mudar nada que o usuário veja.

---

## Decisões já tomadas (não reabrir — `AGENTS.md` §9.8)

1. **O SPA inteiro vai para TypeScript**, não só `src/services`. Decisão do PO em 2027-01-01,
   ciente de que infla esta etapa.
2. **`strict: true`**, como na API. Migrar para TS sem `strict` entrega o custo da migração
   sem o benefício que motivou adotá-la.
3. **Nenhuma mudança de comportamento.** Não é uma OS de refactor: é tradução de linguagem.
4. **Firestore continua exatamente onde está.** Nenhum `import` de `firebase/*` é removido,
   nenhuma chamada muda. A saída do Firestore é das OS seguintes.
5. **Não adotar `checkJs` com `allowJs` como estado final.** O estado final é: **nenhum
   `.js`/`.jsx` em `src/`**. `allowJs` pode ser usado como andaime durante a conversão, mas
   não sobrevive ao fim da OS.

---

## Escopo

### 1. Ferramental

- `typescript` e `typescript-eslint` em `devDependencies`.
- `tsconfig.json` na raiz, para o SPA — **separado** do `api/tsconfig.json`, que é de outro
  projeto com outro target. `strict: true`, `jsx: react-jsx`, `moduleResolution` compatível
  com Vite 5, `noEmit: true` (quem emite é o Vite).
- Script `typecheck` no `package.json` da raiz: `tsc --noEmit`.
- `npm run lint` passa a cobrir `.ts,.tsx` além de `.js,.jsx` — e, ao fim da OS, quando não
  sobrar `.js`/`.jsx` em `src/`, pode cobrir só `.ts,.tsx`.
- Vitest: garantir que resolve `.ts`/`.tsx`. Ajustar `vitest.config.js` se necessário.
- **Não tocar em `vitest.rules.config.js`** nem em `firestore.rules.test.js`: morrem na
  Fase 5 (`AGENTS.md` §2.4) e converter o que será apagado é o desperdício que o §2.0 regra 2
  proíbe.

### 2. Conversão de `src/`

Todo `.js` → `.ts`, todo `.jsx` → `.tsx`, **usando `git mv`** para o histórico do arquivo
sobreviver ao rename (`git log --follow` precisa continuar funcionando).

Ordem sugerida, de dentro para fora — cada camada tipada antes de quem a consome:

1. `src/lib/` (6 arquivos) — utilitários puros, sem dependência de React.
2. `src/services/` (8 arquivos) — a borda com o dado.
3. `src/contexts/` (2) e `src/hooks/` (2).
4. `src/components/`.
5. `src/pages/` (12 + 8 em `admin/`).
6. Os 21 arquivos de teste.

### 3. Qualidade da tipagem

- **`any` é proibido por default.** Onde for genuinamente inevitável, usar `unknown` com
  narrowing. `any` só com comentário na linha explicando por quê — e **nunca** na assinatura
  pública de uma função ou nas props de um componente.
- **Props de componente são interface nomeada**, não tipo inline anônimo.
- **Nenhum `@ts-ignore`.** `@ts-expect-error` é aceitável em teste que prova erro de tipo,
  sempre com comentário.
- Tipos de retorno do Firestore: tipar o que o código **usa**, não modelar a coleção inteira.
  Esses tipos são descartáveis — as OS seguintes os substituem por tipos derivados do schema
  Drizzle.

### 4. Tratamento especial: código da loja

Cerca de um terço das linhas (`Checkout.jsx` 520, `ProductEditor.jsx` 463,
`SupplierEditor.jsx` 685, `OrderDetail.jsx` 415, `OrderDetailAdmin.jsx` 392,
`orderService.js` 402 e adjacentes) é **código da loja, que a Fase 4 reescreve**.

Para esses arquivos: **conversão mecânica, sem refinamento.** Tipar o suficiente para
compilar em `strict` e passar nos testes. **Não** modelar domínio, **não** extrair tipos
bonitos, **não** corrigir lógica torta encontrada no caminho. Registrar o que for encontrado
como dívida no relatório, e seguir.

Isto é aplicação direta do `AGENTS.md` §2.0 regra 2: investir tipagem cuidadosa em código que
será reescrito é trabalho jogado fora duas vezes — uma ao escrever, outra ao apagar.

### 5. O que NÃO pode mudar

- Nenhum teste muda de **asserção**. Sintaxe pode mudar (imports, tipos em mocks); o que o
  teste prova, não.
- A contagem continua **343 testes passando**. Teste que passa a falhar por causa da
  conversão é bug da conversão, não do teste.
- Nenhuma dependência de produção entra ou sai.
- Nenhum arquivo de `api/`, `functions/`, `firestore.rules` é tocado.

---

## Fora de escopo — não fazer

- Sair do Firestore, criar cliente da API nova, tocar em `content`. São as OS 003+.
- Corrigir as dívidas técnicas do `PROJECT_STATE.md`, inclusive as que ficarem óbvias com os
  tipos na mão. Registrar, não corrigir.
- Refatorar componente, extrair hook, renomear variável "de passagem". Rename de arquivo
  `.jsx`→`.tsx` é o único rename desta OS.
- Mudar estilo, layout, texto, comportamento de UI — qualquer coisa que o usuário veja.
- Migrar `firestore.rules.test.js` ou a config de rules.
- Mexer no `.github/workflows/` além do mínimo para o `typecheck` novo rodar.
- Resolver DT-16 (lockfile da API). É micro-OS própria e fica em `api/`.

---

## Restrições

- **`AGENTS.md` §9.1:** pré-flight obrigatório. `git branch --show-current` antes do primeiro
  `Write`/`Edit`. Baseline: **343 testes passando, 21 arquivos** — comparar contra ela no fim.
- **`AGENTS.md` §9.2:** duas execuções consecutivas da suíte no fim, output literal das duas.
- **`AGENTS.md` §9.4:** um commit por intenção. **Não** um commit "converte tudo". Sugestão:
  um por camada do item 2 (ferramental, lib, services, contexts/hooks, components, pages,
  testes). Consolidar tudo num commit **invalida a OS** (§9.5).
- **`AGENTS.md` §6.2:** nunca commitar segredo. Conferir `.gitignore` antes de `git add`.
- Se a conversão de um arquivo exigir decisão de produto ou mudança de comportamento para
  compilar: **parar e registrar como bloqueio** (§8.2), não inventar o comportamento.

---

## Definition of Done

Cada item precisa de prova literal no relatório (`AGENTS.md` §9.5 — marcar sem prova invalida
a OS).

1. [ ] Branch `feature/os-refactor-002-spa-typescript`, criada de `release` atualizado.
2. [ ] `typescript` e `typescript-eslint` em `devDependencies`.
3. [ ] `tsconfig.json` na raiz com `strict: true`, separado do da API.
4. [ ] `npm run typecheck` existe e sai **limpo**.
5. [ ] `npm run lint` cobre `.ts,.tsx` e sai **limpo**.
6. [ ] **Nenhum `.js` ou `.jsx` em `src/`** — provar com `find src -name "*.js" -o -name "*.jsx"`
       devolvendo vazio.
7. [ ] `allowJs` **não** está ligado no estado final.
8. [ ] **343 testes passando, 21 arquivos** — mesma contagem da baseline.
9. [ ] `npx vite build` passa.
10. [ ] Renames feitos com `git mv` — provar que `git log --follow` ainda enxerga o histórico
        de pelo menos 3 arquivos convertidos.
11. [ ] Nenhum `any` sem comentário justificando — provar com `grep -rn ": any\|as any" src/`
        e comentar cada ocorrência restante no relatório.
12. [ ] Nenhum `@ts-ignore` em `src/`.
13. [ ] `git diff --stat release..HEAD` não mostra arquivo em `api/`, `functions/` ou
        `firestore.rules`.
14. [ ] Nenhuma dependência de **produção** adicionada ou removida — provar com o diff de
        `package.json`.
15. [ ] Relatório em `docs/execution-reports/EXECUTION_REPORT_OS_REFACTOR_002.md` seguindo
        §6.3, com a tabela de testes do §9.3.
16. [ ] CI verde nos dois workflows (`CI` e `API CI`) — agora é verificável: `release` está
        no remoto.

### Prova exigida no report

- Output literal das **duas** execuções da suíte (§9.2), com banner e warnings.
- Output literal do `typecheck`, do `lint` e do `build`.
- O `find` do item 6, literal.
- O `grep` de `any` do item 11, literal, com justificativa de cada ocorrência.
- Tabela de testes por arquivo (§9.3). Como nenhum teste novo nasce aqui, a coluna Status
  deve ser **MANTIDO** para os 343 — e qualquer **REFATORADO** precisa de uma linha
  explicando o que mudou na sintaxe e por que a asserção não mudou.

### Limite honesto desta OS

Esta OS **não prova que o SPA funciona** — prova que ele compila, passa nos mesmos testes e
builda. Os 343 testes não cobrem as 6 páginas de `content` (nenhuma tem teste: verificado em
2027-01-01, só `Checkout.integration.test.jsx` e `SupplierEditor.test.jsx` existem sob
`pages/`). Então há superfície real de regressão que nenhuma prova automatizada desta OS
alcança.

**Consequência, que o relatório deve declarar:** a validação de tela é responsabilidade do PO
antes da promoção `release` → `main` (§9.7). O agente **não deve** marcar "verificação manual
no navegador" como feita (§9.5) — rodar `vite build` não é abrir a aplicação.
