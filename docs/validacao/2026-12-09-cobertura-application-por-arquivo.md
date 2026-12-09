# Cobertura v8 dos testes de integração por arquivo (main 82c04cd, 2026-12-09)

Comando: `vitest run --project integration --coverage.enabled --coverage.provider=v8 --coverage.include=src/application/**/*.ts --coverage.include=src/infra/db/**/*.ts --coverage.exclude=**/*.test.ts --coverage.exclude=src/infra/db/migrations/**`. Só integração (797 testes, 132 arquivos, 6 min 27 s). Os `*-input.ts` aparecem baixos porque são cobertos pelos testes de unidade (portão `test:unit`).

| Arquivo | Linhas | Desvios | Funções | Portão 100% que já mede |
|---|---|---|---|---|
| `src/application/access/accept-invitation.ts` | 82.3% (28/34) | 54.5% (12/22) | 66.7% (4/6) | **nenhum** |
| `src/application/access/invitation-email.ts` | 100.0% (2/2) | — | 100.0% (2/2) | **nenhum** |
| `src/application/access/invite-member.ts` | 96.0% (24/25) | 77.8% (14/18) | 100.0% (2/2) | **nenhum** |
| `src/application/access/members.ts` | 86.5% (32/37) | 71.4% (20/28) | 72.7% (8/11) | **nenhum** |
| `src/application/access/resolve-context.ts` | 100.0% (3/3) | 100.0% (4/4) | 100.0% (1/1) | **nenhum** |
| `src/application/access/revoke-invitation.ts` | 88.9% (8/9) | 62.5% (5/8) | 100.0% (2/2) | **nenhum** |
| `src/application/access/sign-up-restaurant.ts` | 91.3% (21/23) | 75.0% (9/12) | 100.0% (3/3) | **nenhum** |
| `src/application/audit/exception-review.ts` | 100.0% (29/29) | 100.0% (16/16) | 100.0% (9/9) | test:audit |
| `src/application/audit/get-audit-history.ts` | 100.0% (5/5) | 100.0% (2/2) | 100.0% (4/4) | test:audit |
| `src/application/audit/search-audit.ts` | 100.0% (10/10) | 100.0% (11/11) | 100.0% (2/2) | test:audit |
| `src/application/audit/small-operation.ts` | 100.0% (12/12) | 100.0% (8/8) | 100.0% (4/4) | test:audit |
| `src/application/billing/payments.ts` | 100.0% (46/46) | 100.0% (34/34) | 100.0% (5/5) | test:billing |
| `src/application/billing/settings.ts` | 100.0% (18/18) | 100.0% (14/14) | 100.0% (4/4) | test:billing |
| `src/application/billing/tabs.ts` | 100.0% (111/111) | 100.0% (89/89) | 100.0% (24/24) | test:billing |
| `src/application/cash/closing.ts` | 100.0% (55/55) | 100.0% (50/50) | 100.0% (9/9) | test:cash |
| `src/application/cash/entries.ts` | 100.0% (46/46) | 100.0% (42/42) | 100.0% (6/6) | test:cash |
| `src/application/cash/reports.ts` | 100.0% (24/24) | 100.0% (45/45) | 100.0% (7/7) | test:cash |
| `src/application/cash/sales.ts` | 100.0% (21/21) | 100.0% (8/8) | 100.0% (11/11) | test:cash |
| `src/application/cash/sessions.ts` | 100.0% (33/33) | 100.0% (26/26) | 100.0% (5/5) | test:cash |
| `src/application/cash/shared.ts` | 100.0% (9/9) | 100.0% (2/2) | 100.0% (4/4) | test:cash |
| `src/application/form-input.ts` | 25.0% (4/16) | 10.0% (2/20) | 33.3% (2/6) | test:unit (90/80) |
| `src/application/inventory/create-item.ts` | 100.0% (17/17) | 100.0% (14/14) | 100.0% (2/2) | test:stock |
| `src/application/inventory/get-item.ts` | 100.0% (6/6) | 100.0% (4/4) | 100.0% (2/2) | test:stock |
| `src/application/inventory/groups.ts` | 100.0% (78/78) | 100.0% (68/68) | 100.0% (15/15) | test:stock |
| `src/application/inventory/item-audit.ts` | 100.0% (5/5) | 100.0% (2/2) | 100.0% (2/2) | test:stock |
| `src/application/inventory/item-input.ts` | 0.0% (0/18) | 0.0% (0/20) | 0.0% (0/4) | test:stock, test:unit (90/80) |
| `src/application/inventory/list-group-tree.ts` | 100.0% (3/3) | 100.0% (3/3) | 100.0% (2/2) | test:stock |
| `src/application/inventory/list-items.ts` | 100.0% (7/7) | 100.0% (6/6) | 100.0% (2/2) | test:stock |
| `src/application/inventory/movement-input.ts` | 0.0% (0/50) | 0.0% (0/55) | 0.0% (0/7) | test:stock, test:unit (90/80) |
| `src/application/inventory/movements.ts` | 100.0% (134/134) | 100.0% (94/94) | 100.0% (28/28) | test:stock |
| `src/application/inventory/product-costs.ts` | 100.0% (52/52) | 100.0% (24/24) | 100.0% (22/22) | test:stock |
| `src/application/inventory/recipe-input.ts` | 0.0% (0/43) | 0.0% (0/36) | 0.0% (0/3) | test:stock, test:unit (90/80) |
| `src/application/inventory/recipes.ts` | 100.0% (100/100) | 100.0% (66/66) | 100.0% (37/37) | test:stock |
| `src/application/inventory/reorder-input.ts` | 0.0% (0/9) | 0.0% (0/11) | 0.0% (0/1) | test:stock, test:unit (90/80) |
| `src/application/inventory/reorder.ts` | 100.0% (54/54) | 100.0% (50/50) | 100.0% (13/13) | test:stock |
| `src/application/inventory/sales.ts` | 100.0% (26/26) | 100.0% (10/10) | 100.0% (5/5) | test:stock |
| `src/application/inventory/set-item-active.ts` | 100.0% (7/7) | 100.0% (6/6) | 100.0% (2/2) | test:stock |
| `src/application/inventory/set-item-cogs-override.ts` | 100.0% (10/10) | 100.0% (8/8) | 100.0% (2/2) | test:stock |
| `src/application/inventory/stock-report.ts` | 100.0% (10/10) | 100.0% (4/4) | 100.0% (3/3) | test:stock |
| `src/application/inventory/update-item.ts` | 100.0% (21/21) | 100.0% (22/22) | 100.0% (2/2) | test:stock |
| `src/application/menu/appearance.ts` | 100.0% (40/40) | 100.0% (24/24) | 100.0% (12/12) | test:menu |
| `src/application/menu/board.ts` | 100.0% (18/18) | 100.0% (4/4) | 100.0% (9/9) | test:menu |
| `src/application/menu/create-product-input.ts` | 0.0% (0/11) | 0.0% (0/12) | 0.0% (0/2) | test:menu, test:unit (90/80) |
| `src/application/menu/create-product.ts` | 100.0% (13/13) | 100.0% (12/12) | 100.0% (2/2) | test:menu |
| `src/application/menu/details-input.ts` | 0.0% (0/8) | 0.0% (0/12) | 0.0% (0/2) | test:menu, test:unit (90/80) |
| `src/application/menu/details.ts` | 100.0% (33/33) | 100.0% (22/22) | 100.0% (11/11) | test:menu |
| `src/application/menu/order.ts` | 100.0% (14/14) | 100.0% (6/6) | 100.0% (5/5) | test:menu |
| `src/application/menu/photo.ts` | 100.0% (33/33) | 100.0% (16/16) | 100.0% (9/9) | test:menu |
| `src/application/menu/preview.ts` | 100.0% (4/4) | — | 100.0% (2/2) | test:menu |
| `src/application/menu/section-input.ts` | 26.7% (4/15) | 12.5% (2/16) | 16.7% (1/6) | test:menu, test:unit (90/80) |
| `src/application/menu/sections.ts` | 100.0% (48/48) | 100.0% (14/14) | 100.0% (16/16) | test:menu |
| `src/application/menu/shared.ts` | 100.0% (11/11) | 100.0% (7/7) | 100.0% (3/3) | test:menu |
| `src/application/ordering/addon-input.ts` | 0.0% (0/10) | 0.0% (0/12) | 0.0% (0/1) | test:orders, test:unit (90/80) |
| `src/application/ordering/addons.ts` | 100.0% (68/68) | 100.0% (48/48) | 100.0% (20/20) | test:orders |
| `src/application/ordering/customization-input.ts` | 0.0% (0/22) | 0.0% (0/14) | 0.0% (0/4) | test:orders, test:unit (90/80) |
| `src/application/ordering/customization.ts` | 100.0% (47/47) | 100.0% (28/28) | 100.0% (20/20) | test:orders |
| `src/application/ordering/kitchen.ts` | 100.0% (92/92) | 100.0% (81/81) | 100.0% (27/27) | test:orders |
| `src/application/ordering/menu-access.ts` | 100.0% (83/83) | 99.2% (122/123) | 100.0% (19/19) | test:menu, test:orders |
| `src/application/ordering/menu.ts` | 100.0% (42/42) | 97.2% (35/36) | 100.0% (17/17) | test:menu, test:orders |
| `src/application/ordering/order-consumption.ts` | 100.0% (21/21) | 100.0% (4/4) | 100.0% (12/12) | test:orders |
| `src/application/ordering/order-input.ts` | 100.0% (9/9) | 100.0% (4/4) | 100.0% (3/3) | test:orders, test:unit (90/80) |
| `src/application/ordering/orders.ts` | 100.0% (51/51) | 100.0% (38/38) | 100.0% (19/19) | test:orders |
| `src/application/ordering/save-order.ts` | 100.0% (11/11) | 100.0% (14/14) | 100.0% (1/1) | test:staff, test:orders |
| `src/application/ordering/staff-order-input.ts` | 100.0% (13/13) | 100.0% (6/6) | 100.0% (4/4) | test:staff, test:orders, test:unit (90/80) |
| `src/application/ordering/staff-orders.ts` | 100.0% (123/123) | 100.0% (97/97) | 100.0% (31/31) | test:staff, test:orders |
| `src/application/ordering/submit-order.ts` | 100.0% (38/38) | 100.0% (44/44) | 100.0% (6/6) | test:orders |
| `src/application/ordering/tab-cards.ts` | 100.0% (73/73) | 100.0% (68/68) | 100.0% (22/22) | test:orders, test:comandas |
| `src/application/ordering/tab-mode.ts` | 100.0% (21/21) | 100.0% (12/12) | 100.0% (5/5) | test:orders, test:comandas |
| `src/application/ordering/tables.ts` | 100.0% (76/76) | 100.0% (46/46) | 100.0% (18/18) | test:orders |
| `src/application/ordering/tablet-cards.ts` | 100.0% (25/25) | 100.0% (22/22) | 100.0% (6/6) | test:orders, test:comandas |
| `src/application/ordering/tablets.ts` | 100.0% (42/42) | 100.0% (28/28) | 100.0% (11/11) | test:menu, test:orders |
| `src/application/screen-stamp.ts` | 93.8% (15/16) | 100.0% (16/16) | 66.7% (2/3) | **nenhum** |
| `src/application/shared.ts` | 100.0% (7/7) | 100.0% (3/3) | 100.0% (3/3) | **nenhum** |
| `src/application/shell.ts` | 100.0% (9/9) | 87.5% (7/8) | 100.0% (3/3) | **nenhum** |
| `src/application/suppliers/supplier-input.ts` | 0.0% (0/20) | 0.0% (0/32) | 0.0% (0/4) | test:orders, test:unit (90/80) |
| `src/application/suppliers/suppliers.ts` | 100.0% (105/105) | 100.0% (76/76) | 100.0% (26/26) | test:orders |
| `src/infra/db/client.ts` | 0.0% (0/4) | 0.0% (0/2) | — | **nenhum** |
| `src/infra/db/db.ts` | 100.0% (19/19) | 100.0% (3/3) | 100.0% (4/4) | **nenhum** |
| `src/infra/db/menu-backfill.ts` | 100.0% (1/1) | — | — | **nenhum** |
| `src/infra/db/migrate.ts` | 84.6% (11/13) | 75.0% (3/4) | 100.0% (2/2) | **nenhum** |
| `src/infra/db/public-ordering.ts` | 100.0% (13/13) | 100.0% (6/6) | 100.0% (6/6) | **nenhum** |
| `src/infra/db/repositories/access-repositories.ts` | 88.4% (38/43) | 56.2% (9/16) | 84.6% (22/26) | **nenhum** |
| `src/infra/db/repositories/addon-repository.ts` | 100.0% (40/40) | 100.0% (26/26) | 100.0% (24/24) | test:orders |
| `src/infra/db/repositories/audit-repository.ts` | 100.0% (17/17) | 100.0% (10/10) | 100.0% (10/10) | test:audit |
| `src/infra/db/repositories/billing-repository.ts` | 100.0% (74/74) | 100.0% (40/40) | 100.0% (41/41) | test:billing |
| `src/infra/db/repositories/cash-repository.ts` | 100.0% (71/71) | 100.0% (22/22) | 100.0% (35/35) | test:cash |
| `src/infra/db/repositories/exception-review-repository.ts` | 100.0% (20/20) | 100.0% (4/4) | 100.0% (12/12) | **nenhum** |
| `src/infra/db/repositories/group-repository.ts` | 100.0% (42/42) | 100.0% (18/18) | 100.0% (20/20) | test:stock |
| `src/infra/db/repositories/item-repository.ts` | 100.0% (48/48) | 100.0% (28/28) | 100.0% (20/20) | test:stock |
| `src/infra/db/repositories/menu-repository.ts` | 100.0% (26/26) | 100.0% (20/20) | 100.0% (17/17) | test:menu |
| `src/infra/db/repositories/movement-repository.ts` | 100.0% (59/59) | 100.0% (40/40) | 100.0% (29/29) | test:stock |
| `src/infra/db/repositories/ordering-repository.ts` | 100.0% (178/178) | 100.0% (95/95) | 100.0% (100/100) | test:orders |
| `src/infra/db/repositories/recipe-repository.ts` | 100.0% (70/70) | 100.0% (40/40) | 100.0% (42/42) | test:stock |
| `src/infra/db/repositories/report-repository.ts` | 100.0% (29/29) | 100.0% (10/10) | 100.0% (18/18) | test:stock |
| `src/infra/db/repositories/sales-repository.ts` | 100.0% (11/11) | 100.0% (2/2) | 100.0% (6/6) | test:cash |
| `src/infra/db/repositories/screen-stamp-repository.ts` | 100.0% (20/20) | 100.0% (9/9) | 100.0% (5/5) | **nenhum** |
| `src/infra/db/repositories/shell-repository.ts` | 100.0% (5/5) | 90.0% (9/10) | 100.0% (2/2) | **nenhum** |
| `src/infra/db/repositories/supplier-repository.ts` | 100.0% (56/56) | 100.0% (36/36) | 100.0% (29/29) | test:orders |
| `src/infra/db/repositories/tab-card-repository.ts` | 100.0% (18/18) | 100.0% (12/12) | 100.0% (14/14) | test:comandas |
| `src/infra/db/repositories/util.ts` | 95.2% (20/21) | 100.0% (13/13) | 100.0% (6/6) | **nenhum** |
| `src/infra/db/schema/access.ts` | 83.3% (10/12) | — | 60.0% (3/5) | **nenhum** |
| `src/infra/db/schema/auth.ts` | 77.8% (7/9) | — | 60.0% (3/5) | **nenhum** |
| `src/infra/db/schema/billing.ts` | 61.1% (11/18) | — | 36.4% (4/11) | **nenhum** |
| `src/infra/db/schema/cash.ts` | 75.0% (12/16) | — | 55.5% (5/9) | **nenhum** |
| `src/infra/db/schema/catalog.ts` | 71.0% (22/31) | — | 47.0% (8/17) | **nenhum** |
| `src/infra/db/schema/common.ts` | 100.0% (2/2) | — | — | **nenhum** |
| `src/infra/db/schema/ledger.ts` | 55.5% (10/18) | — | 27.3% (3/11) | **nenhum** |
| `src/infra/db/schema/ordering.ts` | 53.7% (29/54) | — | 32.4% (12/37) | **nenhum** |
| `src/infra/db/schema/suppliers.ts` | 66.7% (4/6) | — | 50.0% (2/4) | **nenhum** |
| **Total** | 91.5% (3253/3554) | 88.6% (2155/2433) | 91.2% (1106/1212) | |