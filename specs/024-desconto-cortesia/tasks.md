# Tarefas — 024 Desconto e cortesia na conta

**Entrada**: [spec.md](spec.md), [plan.md](plan.md), [data-model.md](data-model.md).

## Regras

- Toda tarefa de código vem **depois** da tarefa `[teste]` que a exige, vista falhar antes.
- Nenhum `.skip`, `.only` ou teste apagado. Teste antigo só ganha os campos novos com zero
  (`courtesy`, `discount`) onde compara o objeto inteiro; nenhum valor antigo muda (FR-009).
- Dinheiro em `Decimal`. Textos em pt-BR.
- Números dos testes: Refrigerante R$ 6,00, Prato R$ 56,00 (subtotal R$ 68,00), taxa 10%.

## Fase 1: Domínio

- [X] T001 [teste] `src/domain/access/permissions.test.ts`: `tab.discount` para gerente e caixa; `tab.discount_any` só gerente
- [X] T002 Ações em `src/domain/access/permissions.ts` (verde o T001)
- [X] T003 [teste] `src/domain/billing/discount.test.ts`: `checkDiscount` (R$ > 0 com 2 casas; % de 0,01 a 100), `discountAmount` (R$ limitado à base; % em centavos, meio para cima), `checkCourtesy` (1 até a quantidade da linha), `courtesyAmount`, `checkReason`, `checkCashierLimit`, `checkDiscountLimit` (0 a 100)
- [X] T004 `src/domain/billing/discount.ts` (verde o T003)
- [X] T005 [teste] `src/domain/billing/tab.test.ts`: totais da spec (US1 e US2), serviço sobre base − desconto, conta de R$ 0,00 com tudo em cortesia, `closedSummary` com descontos e cortesias
- [X] T006 `tabTotals` e `closedSummary` (verde o T005); testes antigos de formato ganham os zeros
- [X] T007 Códigos de erro novos e textos (`error-messages.test.ts` antes)

## Fase 2: Banco

- [X] T008 [teste] `tests/integration/billing/discount-schema.test.ts`: cada regra do data-model; contas fechadas antes da migração continuam válidas
- [X] T009 Schema e migração `0023_discounts` (verde o T008)
- [X] T010 [teste] `tests/integration/billing/discounts.test.ts` (repositório + casos de uso): dar e tirar cortesia, dar, trocar e tirar desconto, limite do caixa, garçom recusado, pago a mais, versão, conta fechada, pedido cancelado, histórico e auditoria, fechar com retrato, reabrir, contas fechadas com resumo, contas abertas e Lançar pedido com o total novo
- [X] T011 Repositório, portas e `src/application/billing/discounts.ts`; `loadTab`, `currentTotals`, `closeTab`, `reopenTab`, `listTabs`, limite em `settings.ts` (verde o T010)
- [X] T012 [teste] `tests/integration/cash/discount-report.test.ts`: relatório do turno com descontos e cortesias; esperado da gaveta igual
- [X] T013 Relatório do turno (verde o T012)

## Fase 3: Telas

- [X] T014 [teste] Componentes: `courtesy-form`, `discount-form`, `tab-detail` (linhas de cortesia, totais), `tab-print`, `tabs-report`, limite do caixa, relatório do turno
- [X] T015 Componentes, ações (`src/actions/billing.ts`) e páginas (verde o T014)
- [X] T016 [teste] e2e `tests/e2e/discounts.spec.ts`: caixa dá cortesia e desconto, passa do limite, gerente dá; fecha a conta e vê nas contas fechadas
- [X] T017 Telas: `tests/screens` com a conta com cortesia e desconto (só asserções de layout, como as outras telas da operação)

## Fase 4: Fechamento

- [X] T018 Docs: `docs/produto/pedidos/05-conta-da-mesa.md`, `07-caixa-do-dia.md`, glossário, `docs/sistema/pedidos/`
- [ ] T019 Checagens locais (`06-ci-cd.md`, seção 3) e PR
