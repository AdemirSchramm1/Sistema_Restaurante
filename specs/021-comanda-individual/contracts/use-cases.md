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
| `GET /cardapio/comanda/{código}` → `openCardAccess` (`menu-access.ts`) | Na ordem: código desconhecido ou trocado (de qualquer restaurante): `CARD_QR_INVALID`, 404 com "Comanda inválida. Chame um garçom."; modo `TABLE`: `CARD_MODE_OFF` ("O restaurante não usa comandas agora. Chame um garçom."); inativa: `CARD_QR_INACTIVE` ("Esta comanda não está recebendo pedidos. Chame um garçom."); chave desligada: `ORDERING_PAUSED` (mensagem da 009). Depois encerra o acesso do cookie anterior (`RESCAN`) e abre acesso `QR` de 20 min com `card_id` e sem mesa; 303 para `/cardapio` com o cookie da 009 |
| Cardápio aberto pela comanda (`getMenu`, `submitOrder`) | As regras da 009 (20 min, 15 s de tolerância no envio, 10 pedidos, `RESCAN`) com o texto da comanda: prazo `CARD_QR_EXPIRED` ("Seu tempo acabou. Escaneie o QR code da comanda de novo para continuar."); conta fechada `CARD_TAB_CLOSED` ("Esta comanda foi fechada."); QR code trocado (`CARD_ROTATED`) `CARD_QR_INVALID`; comanda inativada `CARD_QR_INACTIVE`; modo trocado `CARD_MODE_OFF`. `getMenu` devolve `tableName: null` e `cardLabel: "Comanda 045"`. Meus pedidos: os deste celular, como na 009 |
| `openMenuAccess` (QR da mesa) | No modo `CARD`: `CARD_MODE` ("Use o QR code da sua comanda para pedir."), sem abrir acesso |
| `peekTabletCard(cookie, { code })` (`tablet-cards.ts`) | Só o tablet ligado (o cookie do celular: `ACCESS_EXPIRED`), só o código lido (`{ number }`: `VALIDATION`). Tablet liberado ou com link trocado: as mensagens da 016; modo `TABLE`: `TAB_MODE_CHANGED` (tela velha); mesa inativa, pedidos pausados; `usableCard` (`CARD_INVALID`, `CARD_INACTIVE` com o número). Devolve `{ label }`; não grava nada |
| `submitOrder` | Acesso de comanda: pedido `QR` sem mesa com o `card_id` do acesso. Tablet: `cardCode` opcional na entrada; com ele, `usableCard` e o pedido `TABLET` com a mesa e a comanda. Pedido que não cabe no modo (sem `cardCode` no modo `CARD`, com ele no modo `TABLE`): `TAB_MODE_CHANGED`, sem gravar nada (research R4). O mesmo envio devolve o mesmo pedido; com outra comanda, `REQUEST_REUSED` (e a conta que o envio abriria é desfeita). O celular não manda `cardCode` (`VALIDATION`). `TAB_CLOSED` num acesso de comanda: "Esta comanda foi fechada." `MODE_CHANGED`: mensagem do modo |
| `listTabletCardOrders(cookie, { code })` (`tablet-cards.ts`) | Tablet, modo `CARD`, as mesmas conferências da leitura (sem mesa e chave, que não impedem ver): `{ label, orders }` com os pedidos da conta aberta da comanda, de todos os canais, mais novo primeiro; sem conta aberta, `orders: []`; a comanda inativa ainda mostra os da conta dela |
| `getMenu` | No modo `CARD`, `tabMode: "CARD"` (só nele): o tablet pede a comanda a cada envio e em Pedidos enviados |

## Caixa (`src/application/billing/tabs.ts`, `src/application/cash/`)

| Caso de uso | Comportamento |
|---|---|
| `openCardTab(deps, ctx, { code } \| { number })` | `tab.read` (a cozinha não lê: `FORBIDDEN`, com a recusa na auditoria). A tela manda o código já tirado da leitura (`readCardInput`, `cardCodeFromScan`) ou o número digitado. Três idas ao banco: começo, comanda com a conta aberta (`findCard`), fim. Conta aberta: `{ tabId }` (a ação vai para `/caixa/{tabId}`), também da comanda inativa. Sem conta: `CARD_FREE` com o número ("Comanda 045 sem consumo."). Código desconhecido ou de outro restaurante: `CARD_INVALID` ("Comanda inválida."); número que não existe: `CARD_NOT_FOUND` com o número ("Não existe a Comanda 048.") |
| `listOpenTabs` | Cada conta com `tableName` (conta da mesa) ou `cardNumber`, `tables` (mesas onde a comanda pediu, em ordem) e `phone` (pediu pelo celular). As mesmas 4 idas ao banco do modo mesa (SC-005) |
| `getCurrentCashSession` | Ganha `tabMode`, lido na mesma consulta das configurações: a tela do Caixa mostra o campo Ler comanda no modo `CARD` sem mais uma ida ao banco |
| `closeTab` | Conta de comanda: encerra os acessos abertos da comanda (`TAB_CLOSED`) e a comanda fica livre; a ação volta para `/caixa?comanda=45`, com o aviso "Conta da Comanda 045 fechada. A comanda está livre para o próximo cliente." Pedido no mesmo instante: entra na conta ainda aberta (o fechamento recebe `STALE_RECORD`) ou abre uma conta nova |
| `reopenTab` | `CARD_HAS_OPEN_TAB` ("A comanda já tem outra conta aberta. Feche-a antes.") |
| `listTabs` (Contas fechadas) | Filtro `cardNumber` (inteiro de 1 a 9999; fora disso `INVALID_CARD_NUMBER`, "Digite o número da comanda, de 1 a 9999."); coluna Mesa, Comanda ou "Mesa ou comanda" |
| `salesReport` (Vendas) e o CSV | Filtro `cardNumber` só nos produtos e adicionais (pedidos da comanda no período); recebido, formas de pagamento e turnos continuam os do período inteiro. CSV `vendas-{de}-a-{ate}-comanda-045.csv` |
| `getCashClosing`, `closeCashSession` | `openTabs` conta só as contas de mesa; `openCards` (só quando há) as de comanda: "3 comandas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno." Os totais por forma e do turno não mudam |

## Telas

| Tela | Rota |
|---|---|
| Comandas (modo, cadastro, situação) | `/pedidos/comandas` |
| Folha de cartões | `/pedidos/comandas/imprimir?de=1&ate=50` |
| Etapa da comanda no Lançar pedido | dentro de `/pedidos/lancar/[mesa]` |
| Etapa da comanda no tablet | dentro de `/cardapio` (tablet) |
| Cardápio da comanda no celular | `/cardapio` (acesso da comanda) |
| Caixa com leitura | `/caixa` |
