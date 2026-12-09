# Desenvolvimento guiado por testes (TDD)

TDD é **inegociável** neste projeto (constituição, princípio I).

## O ciclo

1. **Vermelho** — escreva um teste pequeno que descreve um comportamento e veja ele falhar pelo
   motivo certo.
2. **Verde** — escreva o mínimo de código para o teste passar.
3. **Refatorar** — melhore nomes e estrutura com os testes verdes.

Repita em passos pequenos. Commit sugerido a cada ciclo verde.

## Pirâmide de testes

| Nível | Ferramenta | O que testa | Onde | Velocidade |
|---|---|---|---|---|
| Unidade (domínio) | Vitest | Funções puras: conversão, custo médio, PP, CMV, custo do produto | `src/domain/**/*.test.ts` | ms |
| Unidade (componentes) | Vitest + Testing Library | Componentes React com lógica (formulários, tabelas) | `src/components/**/*.test.tsx` | ms |
| Integração | Vitest + PostgreSQL real (Testcontainers) | Casos de uso com banco: movimentação → saldo, isolamento de tenant, constraints | `tests/integration/` | s |
| Ponta a ponta | Playwright | Fluxos críticos do usuário (cadastrar item, receber, contar) | `tests/e2e/` | dezenas de s |

Regra de proporção: muitos testes de domínio, alguns de integração, poucos E2E (só fluxos críticos).

## Da documentação ao teste

Os documentos de `docs/produto/` têm **exemplos numéricos** e **critérios de aceite**. Eles viram
testes diretamente:

```ts
// src/domain/inventory/reorder.test.ts
import { describe, it, expect } from "vitest";
import { calculateReorder } from "./reorder";
import { d } from "../shared/decimal";

describe("reposição (docs/produto/estoque/08-ciclo-operacional.md#planejamento)", () => {
  it("calcula ES, PP, par e quantidade a pedir do exemplo do filé mignon", () => {
    const r = calculateReorder({
      averageDailyUsage: d("6"),
      leadTimeDays: 1,
      reorderCycleDays: 3,
      safetyMargin: d("0.20"),
      currentBalance: d("9.6"),
      inTransit: d("0"),
    });

    expect(r.safetyStock.toString()).toBe("3.6");
    expect(r.reorderPoint.toString()).toBe("9.6");
    expect(r.parLevel.toString()).toBe("21.6");
    expect(r.orderQuantity.toString()).toBe("18");
  });
});
```

Convenção: o `describe` cita o documento de produto de onde a regra vem.

## Regras práticas

- **Nada de `Date.now()` ou `new Date()` no domínio.** Passe a data como parâmetro; nos casos de
  uso, injete um `Clock`.
- **Sem mock de banco para regra que depende de SQL.** Use PostgreSQL real em container. Mocks só
  para fronteiras externas (NF-e, PDV, e-mail).
- **Um comportamento por teste**, nome em português descrevendo o comportamento:
  `it("bloqueia ajuste aprovado pelo mesmo usuário que lançou")`.
- **Builders de dados de teste** (`tests/builders/`) para criar itens, fornecedores e movimentações
  sem repetir código.
- **Vermelho pelo motivo certo.** Rode o teste antes do código e veja a **asserção** falhar. Se o
  módulo ainda não existe, crie um esqueleto vazio (ex.: componente que devolve `null`) para o teste
  falhar no comportamento, não no `import`.
- **Tela nova também tem teste antes.** A lógica de exibição de uma página (textos condicionais,
  plural, estado vazio) vai para um componente com teste de unidade escrito antes; o E2E do fluxo
  também vem antes da página, vermelho.
- **Bug → teste primeiro.** Todo bug corrigido ganha um teste que falhava antes da correção.
- **Nunca** usar `.skip`, `.only` ou apagar teste para passar na CI (lint bloqueia `.only`).

## Cobertura e CI

- Régua de cobertura por pasta (`vitest.config.mts`, conferida pelo `pnpm test:unit`):

  | Pasta | Linhas | Desvios | Funções |
  |---|---|---|---|
  | `src/domain/` | 95% | 90% | 95% |
  | `src/components/` | 90% | 80% | — |
  | Leitores de formulário (`src/application/**/*-input.ts`) | 90% | 80% | — |

  Os casos de uso ficam fora da régua de unidade porque são testados com banco: todo caso de uso tem
  ao menos um teste de integração.
- **Desempenho também tem teste**: as consultas das telas usam índice
  (`tests/integration/performance/indexes.test.ts`), o envio do pedido faz o mesmo número de
  consultas com 1 ou 3 linhas (`submit-order.test.ts`) e o contexto do login sai de uma consulta
  (`tests/integration/access/context.test.ts`). Ver [04-desempenho.md](04-desempenho.md).
- **O visual também tem teste**: contraste de todas as cores do tema nos dois modos
  (`src/components/ui/tokens.test.ts`) e nenhuma cor crua do Tailwind fora do tema
  (`no-raw-colors.test.ts`). Ver [03-padroes-do-front.md](03-padroes-do-front.md).
- **Cardápio (feature 013): 100% e mutação.** `pnpm test:menu` exige 100% de linhas, desvios e
  funções no código novo do cardápio (domínio, casos de uso, componentes, loja de fotos e
  repositório), e `pnpm test:mutation` (Stryker) exige que todo mutante de `src/domain/menu/**`
  morra. Uma linha que nenhum teste exige não passa.
- **Conta da mesa, estoque, pedido e fornecedores (feature 018): 100%.** `pnpm test:billing`,
  `pnpm test:stock` e `pnpm test:orders` exigem 100% de linhas, desvios, funções e instruções no
  domínio, nos casos de uso, nos componentes e nos repositórios de cada área (a lista exata fica no
  `vitest.config.mts`; o escopo, em `specs/018-validar-estoque-conta/contracts/gates.md`), e
  `pnpm test:mutation` cobre todo `src/domain/**`. Linha que nenhum teste exige ou é apagada
  (código morto) ou ganha o teste que faltava; `/* v8 ignore */` e `// Stryker disable` não entram.
  Cada regra de `docs/produto/estoque/` e `pedidos/01` a `05` tem o seu teste nomeado em
  `specs/018-validar-estoque-conta/rules.md`.
- **Auditoria e operação pequena (feature 019): 100%.** `pnpm test:audit` exige 100% de linhas,
  desvios, funções e instruções em `src/domain/audit/**`, `src/application/audit/**`,
  `src/components/audit/**`, no repositório da trilha e na planilha da auditoria;
  `test:mutation` já cobre `src/domain/audit/` e a regra da aprovação em `inventory/movement.ts`.
  Um teste (`operation-types.test.ts`) lê o código e falha se uma entidade gravada na trilha não
  tiver tipo de operação no relatório.
- **Acesso e base dos casos de uso (feature 026): 100%, e nada sem portão.** `pnpm test:access`
  exige 100% de linhas, desvios, funções e instruções em `src/application/access/**`, em
  `shared.ts`, `shell.ts` e `screen-stamp.ts` e nos repositórios de acesso, dos e-mails enviados, do
  casco, do carimbo e
  `util.ts`. `src/application/coverage-gates.test.ts` falha se um arquivo de `src/application` ou de
  `src/infra/db/repositories` não entrar no `include` de nenhum portão: caso de uso novo nasce com
  portão. Falha no meio (escrita que lança erro, linha que some, transação recusada) se testa contra
  o PostgreSQL de verdade com `tests/integration/access/faults.ts`, que troca uma função do
  repositório dentro da transação.
- **As telas também têm teste**: a matriz de 9 tamanhos × 2 modos de cor × 2 motores, com
  asserções de layout e comparação de imagem. Ver [05-testes-de-tela.md](05-testes-de-tela.md).
- A CI roda em todo PR, com os jobs em paralelo: **estatico** (`format:check`, `lint`,
  `typecheck`), **unidade** (`test:unit`), **mutacao** (`test:mutation` em 2 partes: estoque e fornecedores, e o
  resto do domínio), **integracao** (11 partes, cada uma com o seu banco: `test:menu`; `test:cash` e
  `test:staff`; `test:billing`; `test:stock`; `test:orders`; `test:audit`; `test:comandas`;
  `test:access`, cada portão com os testes do seu escopo; e `todos-1` a `todos-3`, que rodam todos os testes de integração divididos com
  `--shard`), **e2e** (`test:e2e` com o axe) e **telas**
  (`test:screens` em 8 partes: 2 motores × cardápio do cliente claro, escuro, telas da operação e o
  resto dos arquivos).
- PR que só muda documentação (Markdown, `docs/`, `specs/`, `.specify/`) roda só o **estatico**; os
  outros jobs aparecem como pulados. Commit novo no PR cancela a rodada anterior.
- Teste que falha "de vez em quando" é defeito do teste: conserta a causa (dado fixo, esperar a
  tela parar) em vez de rodar de novo.
- PR com CI vermelha não é mergeado.

## TDD no fluxo Spec Kit

- `spec.md` traz os critérios de aceite (copiados ou referenciados de `docs/produto/`).
- `tasks.md` lista, para cada história, **primeiro** as tarefas de teste, depois as de
  implementação (o template do Spec Kit já ordena assim quando os testes são pedidos).
- `speckit implement` executa as tarefas em ordem: o teste é escrito, roda vermelho, depois o código.
