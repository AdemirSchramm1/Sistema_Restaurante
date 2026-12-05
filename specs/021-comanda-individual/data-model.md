# Modelo de dados: 021 — Comanda individual

Migração `0018_tab_cards` (depois da `0017_small_operation`). Não muda nenhuma linha existente: só
cria tabela, colunas que aceitam nulo ou têm padrão, índices, checks verdadeiros para as linhas de
hoje e gatilhos. Decisões em [research.md](research.md) (R1 a R5).

```mermaid
erDiagram
  RESTAURANT ||--o{ TAB_CARD : "tem"
  TAB_CARD ||--o{ TABLE_TAB : "conta da comanda"
  DINING_TABLE ||--o{ TABLE_TAB : "conta da mesa"
  TABLE_TAB ||--o{ ORDER : "recebe"
  TAB_CARD ||--o{ ORDER : "lançado na"
  DINING_TABLE |o--o{ ORDER : "pedido na mesa (nulo só no celular com comanda)"
  TAB_CARD ||--o{ MENU_ACCESS : "QR code da comanda"
  DINING_TABLE |o--o{ MENU_ACCESS : "QR code ou tablet da mesa"
  TABLE_TAB ||--o{ TAB_PAYMENT : "pago com (sem mudança)"
```

## Nova: `tab_cards` (comanda) — editável, trava otimista

Colunas de sempre: `id uuid` (v7 na aplicação), `restaurant_id`, `created_at`, `created_by`,
`updated_at`, `updated_by`, `version`. RLS `tenant_isolation` (ADR 0004); `GRANT SELECT, INSERT,
UPDATE` para `app_user` (não apaga).

| Coluna | Regra |
|---|---|
| `number` | `integer`, check `number between 1 and 9999`. Único no restaurante: `tab_cards_number (restaurant_id, number)` (ativas e inativas) |
| `qr_token` | `text`, único (`tab_cards_qr_token`). 32 bytes aleatórios em base64url. Em texto porque é impresso e reimpresso (R3, aprovado pelo dono) |
| `qr_rotated_at` | Hora do código atual. A auditoria grava só isto |
| `active` | `boolean default true`. Comanda não é apagada |

Gatilho `tab_cards_fixed`: `DELETE` recusado; `UPDATE` não troca `id`, restaurante, criação nem
`number`.

## `restaurants`

| Coluna | Regra |
|---|---|
| `tab_mode` | Enum novo `tab_mode` (`TABLE`, `CARD`), `not null default 'CARD'` (era `'TABLE'` até a migração `0019_card_mode_default`, revisão de 2026-12-04; os restaurantes que já existiam ficaram como estavam). Trocar exige nenhuma conta aberta (aplicação, com `for update` na linha; R4) |

## `table_tabs` (conta) — dono mesa ou comanda

| Mudança | Regra |
|---|---|
| `table_id` | Passa a aceitar nulo |
| `card_id` (nova) | `uuid` → `tab_cards.id`, nulo. Desde a 0020: `(card_id, restaurant_id)` → `tab_cards (id, restaurant_id)`, comanda do mesmo restaurante |
| Check `table_tabs_one_owner` | `num_nonnulls(table_id, card_id) = 1` |
| Índice `table_tabs_one_open` | Sem mudança: `(restaurant_id, table_id) where status = 'OPEN'` |
| Índice novo `table_tabs_one_open_card` | Único `(restaurant_id, card_id) where status = 'OPEN' and card_id is not null`: uma conta aberta por comanda, só com as contas de comanda (as consultas do modo mesa não mudam de plano; research R1). `TABLE_HAS_OPEN_TAB` vira `CARD_HAS_OPEN_TAB` na reabertura |
| Índice novo `table_tabs_card` | `(restaurant_id, card_id, closed_day) where card_id is not null`: Contas fechadas por comanda |
| Gatilho `app_tab_fixed` | Também não deixa trocar `card_id` |

## `orders`

| Mudança | Regra |
|---|---|
| `table_id` | Passa a aceitar nulo |
| `card_id` (nova) | `uuid` → `tab_cards.id`, nulo (desde a 0020, com o restaurante na chave); igual ao `card_id` da conta (aplicação; teste de integração confere) |
| Check `orders_owner_shape` | `table_id is not null or (card_id is not null and source = 'QR')` |
| Gatilho `app_order_status_only` | Também não deixa trocar `card_id` |
| Índice novo `orders_card_day` | `(restaurant_id, card_id, business_day) where card_id is not null`: filtro por comanda em Pedidos e Vendas |

Origem e textos (spec, "Fluxo e origem do pedido"): `STAFF` + mesa + comanda; `TABLET` + mesa +
comanda; `QR` + comanda sem mesa. `QR` + mesa sem comanda e `STAFF`/`TABLET` sem comanda são o modo
"Conta por mesa", como hoje.

## `menu_accesses`

| Mudança | Regra |
|---|---|
| `table_id` | Passa a aceitar nulo |
| `card_id` (nova) | `uuid` → `tab_cards.id`, nulo (desde a 0020, com o restaurante na chave) |
| Check `menu_accesses_owner` | `(kind = 'QR' and num_nonnulls(table_id, card_id) = 1) or (kind = 'TABLET' and table_id is not null and card_id is null)` |
| Check `menu_accesses_expiry_by_kind` | Sem mudança |
| Índice novo `menu_accesses_card` | `(restaurant_id, card_id, expires_at) where card_id is not null` |
| Enum `menu_access_end_reason` | Ganha `MODE_CHANGED` (troca do modo) e `CARD_ROTATED` (Trocar QR code da comanda) |
| Gatilho `menu_accesses_frozen` | Também não deixa trocar `card_id` |

## Funções `SECURITY DEFINER`

| Função | Devolve |
|---|---|
| `app_tab_card_by_qr_token(p_token)` | `restaurant_id`, `card_id`, `active` (só isso; ADR 0005). `EXECUTE` só para `app_user` |

## Enum `role` e permissões

Nenhum papel novo. Ações novas em `src/domain/access/permissions.ts`: `card.manage` e `tab.mode`
(só `MANAGER`, que já recebe todas as ações).

## O que não muda

`tab_payments`, `tab_payment_removals`, `tab_events`, `cash_sessions`, `cash_entries`,
`cash_counts`, `order_lines` e filhas, `order_day_counters`, `stock_movements`. As somas do turno e
de Vendas leem `tab_payments` por `cash_session_id` e não olham o dono da conta.

## Estados

```text
Comanda:   Livre ──1º pedido──► Em uso (conta aberta) ──Fechar conta──► Livre
             │                         │
             └──Inativar──► Inativa ◄──┘ (a conta aberta continua no Caixa; sem pedido novo)
                             │
                             └──Reativar──► Livre ou Em uso

Modo:      TABLE ◄──trocar (nenhuma conta aberta)──► CARD
```
