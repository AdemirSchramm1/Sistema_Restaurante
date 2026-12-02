# Tarefas: 020 — Acelerar telas e ações da equipe

Ordem: cada tarefa de código começa por um teste vermelho.

## Fase 1 — US1 Cozinha responde na hora (P1)

- [ ] T001 [US1] Teste: "Começar preparo" com 1 e com 5 itens de estoque faz o mesmo número de consultas; idem o cancelamento depois do preparo (`tests/integration/performance/order-sale.test.ts`)
- [ ] T002 [US1] `lockItems`, `insertMany`, `addToBalances`, `lockStockUnits`, `recordMany`; `recordOrderSale` e `reverseOrderSale` em lote
- [ ] T003 [US1] Teste de componente: cozinha e garçom mudam no toque e voltam com erro
- [ ] T004 [US1] `useOptimistic` no `KitchenBoard` e no `ReadyList`

## Fase 2 — US2 Telas abrem mais rápido (P1)

- [ ] T005 [US2] Teste: `getShellInfo` do gerente em no máximo 4 idas; garçom sem contar o Repor
- [ ] T006 [US2] Casco numa consulta
- [ ] T007 [US2] Teste: `getSession` com cookie válido faz 1 consulta
- [ ] T008 [US2] `joins` do Better Auth e relações do Drizzle
- [ ] T009 [US2] Teste: transação do restaurante com uma leitura faz 3 idas; RLS entre restaurantes verde
- [ ] T010 [US2] `withTenantTx` com `begin` e `set_config` numa ida
- [ ] T011 [US2] Teste: mesa do Lançar com 1 e com 6 outras contas abertas faz o mesmo número de consultas
- [ ] T012 [US2] Conta aberta só da mesa em `getStaffMenu` e `listTableOrders`

## Fase 3 — US3 Navegação (P2)

- [ ] T013 [US3] Teste de ponta a ponta: clique no menu com o servidor atrasado mostra o carregando em menos de 100 ms; atualização automática sem esqueleto
- [ ] T014 [US3] `useLinkStatus` no menu e `loading.tsx` em pedidos, caixa e estoque

## Fase 4 — US4 Atualização automática leve (P2)

- [ ] T015 [US4] Testes: carimbo de cada tela muda com o que a tela mostra; uma transação com uma consulta; índices
- [ ] T016 [US4] Rota do carimbo e `AutoRefresh` que pergunta primeiro
- [ ] T017 [US4] Teste de componente do `AutoRefresh`: só atualiza quando o carimbo muda ou a cada 60 s; sem rede continua avisando

## Fase 5 — Acabamento

- [ ] T018 Roteiros novos em `scripts/perf/` e `04-desempenho.md` (profundidade, ações, volume, clique)
- [ ] T019 Medição antes e depois (5 e 20 ms) em `research.md` e `04-desempenho.md`
- [ ] T020 Checagens locais de `06-ci-cd.md` e PR da feature inteira com números
