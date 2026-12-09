# Modelo de dados — 024

Migração `0023_discounts`.

## `tab_courtesies` (nova)

| Coluna | Tipo | Regra |
|---|---|---|
| `id`, `restaurant_id`, `created_at`, `created_by` | base | `created_by` obrigatório |
| `tab_id` | uuid → `table_tabs` | índice `tab_courtesies_tab` |
| `order_line_id` | uuid → `order_lines` | uma ativa por linha: único `where removed_at is null` |
| `quantity` | smallint | 1 a 20 (o caso de uso confere até a quantidade da linha) |
| `reason` | text | 1 a 140 letras |
| `removed_at`, `removed_by` | timestamptz, uuid | os dois ou nenhum; únicas colunas com `UPDATE` |

RLS por restaurante; `GRANT SELECT, INSERT` e `UPDATE (removed_at, removed_by)`.

## `table_tabs` (colunas novas)

| Coluna | Tipo | Regra |
|---|---|---|
| `discount_kind` | enum `tab_discount_kind` (`AMOUNT`, `PERCENT`) | os três juntos ou nenhum |
| `discount_value` | numeric(12,2) | > 0; `PERCENT` ≤ 100 |
| `discount_reason` | text | 1 a 140 letras |
| `discount` | numeric(12,2) not null default 0 | retrato do desconto no fechamento; ≥ 0 |
| `courtesy` | numeric(12,2) not null default 0 | retrato das cortesias no fechamento; ≥ 0 |

`table_tabs_total` passa a `total = subtotal - courtesy - discount + service_charge`. Reabrir volta
`discount` e `courtesy` a zero (o desconto ativo continua nas colunas `discount_*`).

## `restaurants`

`cashier_discount_limit numeric(5,2) not null default 10`, de 0 a 100.

## `tab_event_kind`

Novos: `COURTESY_GIVEN`, `COURTESY_REMOVED`, `DISCOUNT_SET`, `DISCOUNT_REMOVED`. Motivo obrigatório
em `REOPENED`, `COURTESY_GIVEN` e `DISCOUNT_SET`, e só neles.
