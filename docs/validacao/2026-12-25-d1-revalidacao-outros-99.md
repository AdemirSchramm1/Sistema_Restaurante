# D1.2, complemento: os 99 arquivos de teste antigos alterados depois de 3eec604

Arquivos de teste que já existiam em `22bb69f` e mudaram só em `3eec604..124c058` (os outros 44 estão na seção 3 do [relatório](2026-12-25-d1-revalidacao-main-124c058.md)). Gerado por [`outros-99.py`](../../scripts/validacao/d1-revalidacao-124c058/outros-99.py) e revisado à mão nos 8 casos com asserção ou preparo mudado.

| # | Arquivo | Commits (PR) | Linhas -/+ | Mudou o comportamento testado? |
|---|---|---|---|---|
| 1 | src/actions/kitchen.test.ts | 6130c6c (#74) | -0/+19 | Não (só acréscimo) |
| 2 | src/components/cash/session-report.test.tsx | 2073970 (#79), deb503e (#79) | -0/+17 | Não (só acréscimo) |
| 3 | src/components/menu/appearance-form.test.tsx | ef4bf4e (#94) | -2/+8 | Sim, intencional: a falha do envio do logo/capa traz a mensagem pronta; mesmo cenário (ef4bf4e) |
| 4 | src/components/menu/new-product-form.test.tsx | ef4bf4e (#94) | -3/+7 | Sim, intencional: a falha do envio da foto traz a mensagem pronta; mesmo cenário (ef4bf4e) |
| 5 | src/components/menu/photo-field.test.tsx | ef4bf4e (#94) | -5/+11 | Sim, intencional: a falha do envio agora traz a mensagem pronta (tipo UploadResult); mesmo cenário e mesma tela de erro (ef4bf4e) |
| 6 | src/components/menu/upload-photo.test.ts | ef4bf4e (#94) | -5/+12 | Sim, intencional: cliente lê a mensagem pronta do servidor; 400 sem mensagem vira falha de envio (ef4bf4e) |
| 7 | src/components/ordering/auto-refresh.test.tsx | 6130c6c (#74), 63ab78a (#74), ef4bf4e (#94), 2076888 (#98) | -1/+190 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 8 | src/components/ui/link.test.tsx | 058b0fd (#96) | -2/+81 | Sim, intencional: mock do next/link passa target e onClick para o teste novo do menu sem internet (058b0fd) |
| 9 | src/components/ui/no-raw-colors.test.ts | a3f7416 (#67) | -0/+68 | Não (só acréscimo) |
| 10 | src/domain/billing/tab.test.ts | e28ac9a (#79), deb503e (#79) | -0/+104 | Não (só acréscimo) |
| 11 | tests/e2e/menu-editing.spec.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 12 | tests/e2e/navigation-feedback.spec.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 13 | tests/e2e/poor-connection.spec.ts | 6130c6c (#74), b9d0623 (#83), 058b0fd (#96) | -2/+102 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 14 | tests/e2e/tablet.spec.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 15 | tests/integration/access/context.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 16 | tests/integration/access/cross-tenant.test.ts | b9d0623 (#83) | -4/+4 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 17 | tests/integration/access/invitations.test.ts | 7b9c0bd (#80), b9d0623 (#83), bbba6d9 (#83) | -9/+251 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 18 | tests/integration/access/members.test.ts | 7b9c0bd (#80), b9d0623 (#83), bbba6d9 (#83) | -4/+63 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 19 | tests/integration/audit-log.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 20 | tests/integration/audit/audit-csv.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 21 | tests/integration/audit/exception-review.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 22 | tests/integration/audit/history.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 23 | tests/integration/audit/search.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 24 | tests/integration/audit/small-operation.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 25 | tests/integration/audit/stock-sale-audit.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 26 | tests/integration/audit/tablet-audit.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 27 | tests/integration/billing/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 28 | tests/integration/billing/isolation.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 29 | tests/integration/billing/sale-report.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 30 | tests/integration/billing/sale.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 31 | tests/integration/billing/schema.test.ts | b9d0623 (#83) | -10/+10 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 32 | tests/integration/billing/tab-open.test.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 33 | tests/integration/cash/close.test.ts | 7b9c0bd (#80) | -0/+17 | Não (só acréscimo) |
| 34 | tests/integration/cash/reconciliation-random.test.ts | 51374a0 (#97) | -13/+42 | Sim, intencional: consultas do sorteio ganharam `order by` e um caso com planejador por índice; mesmas asserções de dinheiro (51374a0) |
| 35 | tests/integration/cash/schema.test.ts | b9d0623 (#83) | -12/+12 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 36 | tests/integration/costs/product-costs.test.ts | b9d0623 (#83) | -9/+9 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 37 | tests/integration/groups/cogs-override.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 38 | tests/integration/groups/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 39 | tests/integration/groups/groups.test.ts | b9d0623 (#83) | -8/+8 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 40 | tests/integration/items/create-item.test.ts | b9d0623 (#83) | -7/+7 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 41 | tests/integration/items/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 42 | tests/integration/items/item-active.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 43 | tests/integration/items/list-performance.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 44 | tests/integration/items/permissions.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 45 | tests/integration/items/purchase-package.test.ts | b9d0623 (#83) | -5/+5 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 46 | tests/integration/items/stale-record.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 47 | tests/integration/items/stock-unit-lock.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 48 | tests/integration/items/tenant-isolation.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 49 | tests/integration/items/unit-in-use.test.ts | b9d0623 (#83) | -4/+4 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 50 | tests/integration/menu/appearance.test.ts | b9d0623 (#83) | -7/+7 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 51 | tests/integration/menu/board.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 52 | tests/integration/menu/photo-route.test.ts | ef4bf4e (#94) | -8/+19 | Sim, intencional: resposta de erro ganhou `message` pronta; asserção mais forte (exige código E mensagem) (ef4bf4e) |
| 53 | tests/integration/menu/schema.test.ts | b9d0623 (#83) | -9/+9 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 54 | tests/integration/movements/batch.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 55 | tests/integration/movements/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 56 | tests/integration/movements/movements.test.ts | b9d0623 (#83) | -18/+18 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 57 | tests/integration/ordering/addons-edges.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 58 | tests/integration/ordering/addons.test.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 59 | tests/integration/ordering/consumption.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 60 | tests/integration/ordering/customization.test.ts | b9d0623 (#83) | -5/+5 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 61 | tests/integration/ordering/isolation.test.ts | b9d0623 (#83) | -4/+4 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 62 | tests/integration/ordering/kitchen-edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 63 | tests/integration/ordering/kitchen.test.ts | 6130c6c (#74), b9d0623 (#83) | -4/+25 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 64 | tests/integration/ordering/menu-access-edges.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 65 | tests/integration/ordering/menu-access.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 66 | tests/integration/ordering/menu.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 67 | tests/integration/ordering/orders-edges.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 68 | tests/integration/ordering/orders.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 69 | tests/integration/ordering/prep-options.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 70 | tests/integration/ordering/public-route.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 71 | tests/integration/ordering/schema.test.ts | b9d0623 (#83) | -9/+9 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 72 | tests/integration/ordering/sold-out.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 73 | tests/integration/ordering/staff-orders.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 74 | tests/integration/ordering/staff-schema.test.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 75 | tests/integration/ordering/submit-edges.test.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 76 | tests/integration/ordering/submit-order.test.ts | b9d0623 (#83) | -10/+10 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 77 | tests/integration/ordering/tables-edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 78 | tests/integration/ordering/tables.test.ts | b9d0623 (#83) | -5/+5 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 79 | tests/integration/ordering/tablet-bind.test.ts | b9d0623 (#83), 0d49bf5 (#93) | -1/+4 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 80 | tests/integration/ordering/tablet-link.test.ts | b9d0623 (#83) | -7/+7 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 81 | tests/integration/ordering/tablet-menu.test.ts | b9d0623 (#83) | -6/+6 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 82 | tests/integration/ordering/tablet-schema.test.ts | b9d0623 (#83) | -7/+7 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 83 | tests/integration/performance/audit-report.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 84 | tests/integration/performance/order-sale.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 85 | tests/integration/performance/session.test.ts | bb38459 (#78) | -1/+4 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 86 | tests/integration/performance/shell.test.ts | b9d0623 (#83) | -2/+2 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 87 | tests/integration/performance/submit-order.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 88 | tests/integration/recipes/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 89 | tests/integration/recipes/recipes.test.ts | b9d0623 (#83) | -11/+11 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 90 | tests/integration/reorder/edges.test.ts | b9d0623 (#83) | -5/+5 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 91 | tests/integration/reorder/reorder.test.ts | b9d0623 (#83) | -16/+16 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 92 | tests/integration/rls.test.ts | b9d0623 (#83) | -3/+3 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 93 | tests/integration/shell.test.ts | 7b9c0bd (#80), b9d0623 (#83), bbba6d9 (#83) | -4/+13 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 94 | tests/integration/suppliers/edges.test.ts | b9d0623 (#83) | -1/+1 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 95 | tests/integration/suppliers/suppliers.test.ts | b9d0623 (#83) | -20/+20 | Não (só preparo: o modo de conta declarado, `"TABLE"`, e imports) |
| 96 | tests/screens/operations.spec.ts | 69af80f (#76), deb503e (#79) | -10/+34 | Sim, intencional: cozinha usa `tapAndSave` (espera o servidor gravar) antes de ir ao garçom (69af80f); desconto/cortesia novos (deb503e) |
| 97 | tests/screens/section-bar.spec.ts | 2b4063a (#93) | -0/+2 | Não (só acréscimo) |
| 98 | tests/screens/smoke.spec.ts | 81a9810 (#75) | -0/+21 | Não (só acréscimo) |
| 99 | tests/screens/weight.spec.ts | 2b4063a (#93) | -0/+2 | Não (só acréscimo) |
