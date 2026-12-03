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
| `listCards(deps, ctx, { status?, search? })` | `card.manage` | `{ number, label: "045", active, tab: { id, total } \| null }`, uma consulta |
| `createCards(deps, ctx, { from, to })` | `card.manage`; 1 ≤ from ≤ to ≤ 9999, até 500 (`VALIDATION`) | Insere as que faltam (`on conflict do nothing`); `{ created: number[], existing: number[] }`; auditoria uma linha por lote |
| `rotateCardQr(deps, ctx, { id, version })` | `card.manage`; `NOT_FOUND`; `STALE_RECORD` | Código novo; encerra acessos abertos do cartão com `CARD_ROTATED`; auditoria só `qrRotatedAt` |
| `setCardActive(deps, ctx, { id, active, version })` | `card.manage`; `NO_CHANGE`; `STALE_RECORD` | Auditoria |
| `cardQrCodes(deps, ctx, { ids?, from?, to? })` | `card.manage` | `{ restaurantName, cards: [{ number, label, url, svg }] }` (folha e SVG) |

## Garçom (`staff-orders.ts`)

| Caso de uso | Mudança |
|---|---|
| `listTablesForStaff` | No modo `CARD`: por mesa `{ openCards: n, amount }` (pedidos não cancelados desta mesa nas comandas abertas), da mesma consulta única de contas abertas |
| `peekCard(deps, ctx, { code } \| { number })` | `order.place`; `CARD_INVALID` ("Comanda inválida."), `CARD_NOT_FOUND` ("Não existe a Comanda 999."), `CARD_INACTIVE`; devolve `{ cardId, label, tab: { total } \| null }` |
| `placeStaffOrder` | Entrada ganha `card` (`{ code } \| { number }`), obrigatório no modo `CARD` (`CARD_REQUIRED`) e recusado no `TABLE` (`CARD_MODE_OFF`). `previousTabClosed` compara com a conta da comanda |
| `listTableOrders` | No modo `CARD`: pedidos desta mesa nas comandas abertas, cada um com `cardLabel` e o id da conta |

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
