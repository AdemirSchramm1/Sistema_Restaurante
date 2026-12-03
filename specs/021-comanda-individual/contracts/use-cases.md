# Contratos: 021 — Comanda individual

Casos de uso, rotas e telas. Erros com os códigos de `src/domain/shared/result.ts`; textos em
`src/components/forms/error-messages.ts`. Toda conferência de permissão negada grava `DENIED` na
auditoria, como hoje.

## Modo de conta (`src/application/ordering/tab-mode.ts`)

| Caso de uso | Conferências, na ordem | Efeito |
|---|---|---|
| `getTabMode(deps, ctx)` | `order.read` ou `tab.read` | `{ mode: "TABLE" \| "CARD", version }` |
| `setTabMode(deps, ctx, { mode, version })` | `tab.mode`; mesmo modo: `NO_CHANGE`; `for update` na linha do restaurante; `version` (`STALE_RECORD`); conta aberta: `OPEN_TABS_EXIST` ("Feche todas as contas antes de trocar o modo.") | Grava o modo; encerra acessos `QR` abertos com `MODE_CHANGED`; auditoria `tabMode: [de, para]` |

## Comandas (`src/application/ordering/tab-cards.ts`)

| Caso de uso | Conferências | Efeito |
|---|---|---|
| `listCards(deps, ctx, { status?, search? })` | `card.manage` | `{ cards: [{ id, number, label: "Comanda 045", active, version, tab: { id, total } \| null }], counts: { total, free, inUse, inactive } }`, uma consulta; a busca é o número exato |
| `createCards(deps, ctx, { from, to })` | `card.manage`; 1 ≤ from ≤ to ≤ 9999, até 500 (`INVALID_CARD_RANGE`) | Insere as que faltam (`on conflict do nothing`); `{ created: number[], existing: number[] }`; auditoria uma linha por lote (`{ cards: "1 a 50" }`) |
| `rotateCardQr(deps, ctx, { id, version })` | id malformado ou não achado: `NOT_FOUND`; `card.manage`; `STALE_RECORD` | Código novo; encerra acessos abertos do cartão com `CARD_ROTATED`; auditoria só `qrRotatedAt` |
| `setCardActive(deps, ctx, { id, active, version })` | id malformado ou não achado: `NOT_FOUND`; `card.manage`; `NO_CHANGE`; `STALE_RECORD` | Auditoria `DEACTIVATE`/`REACTIVATE` com `{ card, active: [de, para] }` |
| `cardQrCodes(deps, ctx, { from?, to? })` | `card.manage`; faixa inválida ou mais de 500 ativas: `INVALID_CARD_RANGE` | `{ restaurantName, cards: [{ id, number, label, url, svg }] }`, só as ativas (folha e SVG) |
| `usableCard(repos, { code } \| { number })` | Interno, de todos os canais | Código desconhecido ou de outro restaurante: `CARD_INVALID`; número que não existe: `CARD_NOT_FOUND` com o número; inativa: `CARD_INACTIVE` com o número |

## Garçom (`staff-orders.ts`)

| Caso de uso | Mudança |
|---|---|
| `listTablesForStaff` | No modo `CARD`: cada mesa ganha `cards: { count, amount } \| null` (comandas abertas com pedido não cancelado feito nela e a soma desses pedidos), da mesma consulta única de contas abertas; no modo mesa o campo não aparece |
| `getStaffMenu` | No modo `CARD`: `cards: [{ number, label, tabId, total }]`, as comandas abertas que pediram nesta mesa (total da conta, com a taxa), pela mesma consulta que lia a conta da mesa |
| `peekCard(deps, ctx, { code } \| { number })` | `order.place`; formato: `VALIDATION`; `usableCard`; devolve `{ number, label, tabId }` (a conta aberta agora, para o aviso de conta fechada) |
| `placeStaffOrder` | Entrada ganha `card: { number }` opcional (a leitura vira número no `peekCard`). Comanda: `usableCard`. Pedido que não cabe no modo (com comanda no modo mesa, ou sem no modo Comanda): `TAB_MODE_CHANGED` sem gravar nada (research R4). O toque duplo compara também a comanda (`REQUEST_REUSED` com outra). Resultado ganha `cardLabel`; auditoria ganha `card`. `previousTabClosed` compara com a conta da comanda |
| `listTableOrders` | Lê a conta da mesa ou as das comandas que pediram aqui numa consulta (`openAtTable`), sem ler o modo. No modo `CARD`: `tab: null`, `cards` (a conta de cada comanda, com Ver conta) e os pedidos desta mesa nas comandas abertas, cada um com `cardLabel` |

## Tablet e celular (rota pública)

| Caso de uso / rota | Comportamento |
|---|---|
| `GET /c/{código}` | 307 para `/cardapio/comanda/{código}` |
| `GET /cardapio/comanda/{código}` → `openCardAccess` | Código desconhecido: "Comanda inválida. Chame um garçom."; modo `TABLE`: "O restaurante não usa comandas agora. Chame um garçom."; inativa: "Esta comanda não está recebendo pedidos. Chame um garçom."; chave desligada: mensagem da 009; encerra o acesso do cookie anterior (`RESCAN`); abre acesso `QR` de 20 min com `card_id` |
| `openMenuAccess` (QR da mesa) | No modo `CARD`: `CARD_MODE` ("Use o QR code da sua comanda para pedir."), sem abrir acesso |
| `peekTabletCard(cookie, { code })` | Só tablet ligado, modo `CARD`; mesmas recusas de `peekCard`; devolve `{ label }` |
| `submitOrder` | Acesso de comanda: pedido `QR` sem mesa com `card_id`. Tablet no modo `CARD`: exige `cardCode` (`CARD_REQUIRED`) e grava `TABLET` + mesa + comanda. `TAB_CLOSED` num acesso de comanda: "Esta comanda foi fechada." `MODE_CHANGED`: mensagem do modo |
| `listCardOrders(cookie, { code })` | Tablet, modo `CARD`: pedidos da conta aberta da comanda |

## Caixa (`src/application/billing/tabs.ts`)

| Caso de uso | Comportamento |
|---|---|
| `openCardTab(deps, ctx, { scan } \| { number })` | `tab.read`; `cardCodeFromScan`; uma consulta: comanda + conta aberta com pedidos e pagamentos. Conta aberta: `{ tabId }` (a tela vai para `/caixa/{tabId}`). Sem conta: `CARD_FREE` ("Comanda 045 sem consumo."). Não achou: `CARD_INVALID` |
| `listOpenTabs` | Cada conta com `owner: { kind: "TABLE", name } \| { kind: "CARD", label, tables: string[], hasPhoneOrders }` |
| `closeTab` | Conta de comanda: encerra os acessos `QR` abertos da comanda (`TAB_CLOSED`); aviso "Conta da Comanda 045 fechada. A comanda está livre para o próximo cliente." |
| `reopenTab` | `CARD_HAS_OPEN_TAB` ("A comanda já tem outra conta aberta. Feche-a antes.") |
| `listTabs` (Contas fechadas) | Filtro `cardNumber`; coluna Mesa/Comanda |
| Vendas, Fechar caixa | Filtro por comanda em Vendas por produto; aviso "N comandas ainda têm conta aberta." |

## Telas

| Tela | Rota |
|---|---|
| Comandas (modo, cadastro, situação) | `/pedidos/comandas` |
| Folha de cartões | `/pedidos/comandas/imprimir?de=1&ate=50` |
| Etapa da comanda no Lançar pedido | dentro de `/pedidos/lancar/[mesa]` |
| Etapa da comanda no tablet | dentro de `/cardapio` (tablet) |
| Cardápio da comanda no celular | `/cardapio` (acesso da comanda) |
| Caixa com leitura | `/caixa` |
