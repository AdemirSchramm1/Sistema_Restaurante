# Pedidos — Regras (domínio)

Funções puras em `src/domain/ordering/`, testadas em unidade. Dinheiro em `Decimal`.

## Acesso de 20 minutos — `menu-access.ts`

| Regra | Função |
|---|---|
| Fecha em `abertura + 20 min` (`MENU_ACCESS_MINUTES`) | `accessExpiresAt` |
| Aberto: sem `ended_at` e `agora ≤ expires_at` | `isAccessOpen` |
| Envio aceito até `expires_at + 15 s` (`SUBMIT_GRACE_SECONDS`) | `canSubmitWith` |
| Aviso "Faltam 2 minutos" só com algo no carrinho (`WARN_SECONDS = 120`) | `shouldWarn` |

A tela conta a partir de `serverNow` e `expiresAt` vindos do servidor; o relógio do celular só mede
quanto passou desde que a página carregou.

## Cardápio — `menu.ts`

Produto aparece se `kind = DISH`, ativo, com preço de venda e `sold_out_on ≠ hoje` (`isOnMenu`).
Ordem alfabética sem diferenciar maiúsculas e acentos (`buildMenu`). "Hoje" é o dia local do
restaurante (`businessDay(agora, fuso)`).

## Forma do pedido — `order-lines.ts`

- Quantidade inteira de 1 a 20 (`MAX_LINE_QUANTITY`); até 30 linhas (`MAX_LINES`, `TOO_MANY_LINES`).
- Até 10 pedidos por acesso (`MAX_ORDERS_PER_ACCESS`, `ACCESS_ORDER_LIMIT`).
- Total = Σ(preço unitário × quantidade) (`orderTotal`).

## Conferência do envio — `checkout.ts`

`checkOrder(linhas pedidas, catálogo de agora)` devolve as linhas com preço ou:

| Erro | Quando | `details` |
|---|---|---|
| `PRODUCT_UNAVAILABLE` | Produto fora do cardápio | `recipeIds`, `addonIds` |
| `OPTION_UNAVAILABLE` | Adicional ou retirada que o produto não oferece mais | ids do que saiu |
| `INVALID_ADDON_TIMES` | Vezes fora de 1 a `max_times` | |
| `PRICE_CHANGED` | Preço do produto ou de um adicional diferente do que o celular viu | preços novos por produto e adicional |

O celular corrige o carrinho com os `details` e pede nova confirmação.

## Preço da linha (010) — `customization.ts`

- `priceLine`: `unitPrice = basePrice + Σ(addon.price × times)`; total da linha = `unitPrice × quantity`.
- Escolha válida (`validateChoice`): adicional ligado ao produto, ativo, com componente
  ativo, `1 ≤ times ≤ max_times`, sem repetir; retirada que está no quadro e cujo componente existe
  na versão mais nova, sem repetir.
- Quadro do produto (`validateCustomizationConfig`): até 10 adicionais e 10 retiradas (`TOO_MANY_OPTIONS`),
  `max_times` 1 a 5, texto até 40 (padrão `defaultRemovalLabel`: "Sem cebola").
- Texto da cozinha (`describeChanges`): "+ {vezes} {nome}" na ordem do produto, depois
  "SEM {resto}" das retiradas.

## Situações — `order.ts`

- `checkTransition`: só `RECEIVED → PREPARING → READY → DELIVERED`, um passo por vez
  (`INVALID_ORDER_TRANSITION`). `DELIVERED` e `CANCELLED` são finais.
- `checkCancel(de, motivo, nota, ingredientsUsed)`: de qualquer situação não final, com motivo da
  lista; `OTHER` pede nota de 1 a 140 (`CANCEL_NOTE_REQUIRED`, `NOTE_TOO_LONG`). Depois do preparo
  (`leftTheShelf`: `PREPARING` ou `READY`, o estoque já baixou) exige dizer se os ingredientes foram
  usados (`INGREDIENTS_USED_REQUIRED`, campo `ingredientsUsed`; 011).
- `isLate`: `RECEIVED` ou `PREPARING` há mais de 20 minutos (`LATE_MINUTES`).

## Consumo da linha (010) — `consumption.ts`

`lineConsumption({ versionLines, removed, addons, quantity }, grafo, itens)`:

1. tira da ficha da versão do envio as linhas cujo componente foi retirado;
2. explode o resto em itens (preparos viram seus itens, pelo rendimento);
3. soma cada adicional × vezes (explodido do mesmo jeito);
4. multiplica tudo pela quantidade.

Devolve `Map<itemId, Decimal>` na medida do item. Na aplicação, `orderConsumption(deps,
restaurantId, orderId)` lê as cópias gravadas no pedido (`order_lines`, `order_line_addons`,
`order_line_removals`) e soma as linhas; desde a 011 isso sai do estoque como venda quando o pedido
passa para `PREPARING` (ver [estoque/03](../estoque/03-movimentacoes-e-saldo.md#venda-pelo-pedido-feature-011)).

Exemplo da spec: 2 × X-Burger (pão 1 un, carne 150 g, queijo 30 g, cebola 20 g) + 2 Fatia de
queijo (20 g) sem cebola → pão 2 un, carne 0,3 kg, queijo 0,14 kg, nenhuma cebola.

## Envio sem duplicar e número do dia (aplicação, `submit-order.ts`)

1. Acesso pelo cookie; `ACCESS_EXPIRED` se fechado (com a tolerância de 15 s).
2. Mesa ativa (`TABLE_INACTIVE`) e chave ligada (`ORDERING_PAUSED`).
3. Mesmo `(acesso, clientRequestId)` já gravado → devolve o mesmo pedido.
4. `checkOrder` com o catálogo de agora.
5. Conta da mesa (011): `tabs.openForOrder` insere a conta com `ON CONFLICT DO NOTHING` no índice
   `table_tabs_one_open`; se já existe, trava a aberta (`FOR UPDATE`) e soma 1 na `version`. A conta
   nova copia `restaurants.service_charge_rate` e ganha o evento `OPENED`.
6. Num savepoint: reserva o número do dia em `order_day_counters` e insere pedido (com `tab_id`),
   linhas, adicionais, retiradas e o evento `→ RECEIVED`. Se outro envio igual ganhou a corrida
   (índice `orders_client_request`), relê e devolve o pedido dele.

Acesso encerrado com `end_reason = TAB_CLOSED` (a conta da mesa fechou) devolve `TABLE_TAB_CLOSED`
no envio e no cardápio, antes de olhar a hora: o celular mostra "Esta conta foi fechada. Escaneie o
QR code da mesa para pedir de novo."

## Conta da mesa (011) — `src/domain/billing/`

| Regra | Função |
|---|---|
| Subtotal = Σ pedidos não cancelados; total = subtotal + taxa; pago = Σ pagamentos não tirados; falta = total − pago | `tabTotals` |
| Taxa = subtotal × % ÷ 100, em centavos, meio centavo para cima; zero se a taxa é nula ou foi tirada | `serviceCharge` |
| Taxa do restaurante: nula (desligada) ou 0 a 20 com até 2 casas (`INVALID_RATE`); padrão 10 | `checkServiceRate`, `DEFAULT_SERVICE_RATE` |
| Pagamento: forma da lista, valor `> 0` com até 2 casas (`INVALID_AMOUNT`), nunca acima do que falta (`PAYMENT_EXCEEDS_REMAINING`, `details.remaining`); recebido só em dinheiro, `≥` valor (`RECEIVED_TOO_LOW`); troco = recebido − valor | `checkPayment` |
| Dividir: 2 a 20 pessoas (`INVALID_PEOPLE`); partes truncadas em centavos e a sobra na 1ª | `splitEvenly` |
| Fechar só com falta zero (`REMAINING_NOT_ZERO`, `details.remaining`) e nenhum pedido em `RECEIVED`, `PREPARING`, `READY` (`PENDING_ORDERS`, `details.pending`); a tela mostra todos os motivos de uma vez | `checkClose`, `closeBlockers` |
| Motivo da reabertura: 1 a 140 depois de `trim` (`REASON_REQUIRED`, `NOTE_TOO_LONG`, campo `reason`) | `checkReopenReason` |
| Resumo das contas fechadas: por forma (na ordem da lista, sem as vazias), taxa e total | `closedSummary` |

Falta negativa ("Pago a mais") só acontece quando um pedido é cancelado depois de pago: a conta não
fecha (`REMAINING_NOT_ZERO`) até tirar o pagamento a mais.

## Conta da mesa (011) — aplicação, `src/application/billing/`

- Toda escrita na conta (`addPayment`, `removePayment`, `setServiceWaived`, `closeTab`,
  `reopenTab`) trava a conta (`tabs.lock`, `SELECT … FOR UPDATE`) e recalcula os totais depois da
  trava: duas telas pagando nunca passam do total.
- Toque duplo: `addPayment` procura o `clientRequestId` depois da trava e devolve o mesmo pagamento.
- Trava otimista (`version`) em `setServiceWaived`, `closeTab` e `reopenTab` (`STALE_RECORD`: "A conta
  mudou. Confira de novo."). Pagamento, pagamento tirado e cancelamento de pedido somam 1 na
  `version` (`tabs.touch`), assim como o envio de pedido.
- `setServiceWaived`: só com taxa (`NO_SERVICE_CHARGE`); tirar é recusado se o pago passaria do total
  sem a taxa (`PAYMENT_EXCEEDS_REMAINING`, `details.total` e `details.paid`).
- `closeTab`: grava `closed_*` e os valores, encerra os acessos ao cardápio abertos da mesa
  (`menuAccesses.endOpenForTable`, `end_reason = TAB_CLOSED`) e grava o evento `CLOSED`.
- `reopenTab` (`tab.reopen`): só conta fechada (`TAB_NOT_CLOSED`); volta para `OPEN` num savepoint e
  traduz o índice `table_tabs_one_open` em `TABLE_HAS_OPEN_TAB`. O evento `REOPENED` guarda o motivo e
  os valores de antes.
- `getTab`: `tab.read`; conta fechada também pede `tab.history` (o garçom não abre conta fechada).
  `listTabs` (`tab.history`): período de até 31 dias (`checkPeriod`, `INVALID_PERIOD`) por
  `closed_day`, mesa opcional.
- Id malformado (conta, pagamento) devolve `NOT_FOUND`, sem chegar ao banco.
- Auditoria (`entity = 'table_tab'`): `paymentAdded`, `paymentRemoved`, `serviceWaived`, `status`
  (fechar e reabrir, com `reason`); taxa do restaurante em `entity = 'restaurant'`
  (`serviceChargeRate`).

## Caixa do dia (014) — `src/domain/cash/`

| Regra | Função |
|---|---|
| Esperado = troco + dinheiro recebido no turno − dinheiro de outro turno tirado neste + reforços − sangrias; pode ser negativo | `expectedCash`, `sessionSummary` |
| Recebido por forma = lançados no turno − tirados no próprio turno; pagamento tirado num turno seguinte fica no de origem | `receivedByMethod` |
| Conta passo a passo do relatório | `steps` |
| Abrir: troco ≥ 0 com 2 casas; troco diferente do `previous_kept` pede observação (`OPENING_NOTE_REQUIRED`) | `checkOpening` |
| Sangria: valor > 0, motivo da lista, observação obrigatória em `OTHER`, nunca acima do esperado (`WITHDRAWAL_EXCEEDS_EXPECTED`, `details.expected`) | `checkWithdrawal` |
| Reforço: valor > 0; tirar reforço não pode deixar o esperado negativo (`EXPECTED_WOULD_BE_NEGATIVE`) | `checkSupply`, `checkSupplyRemoval` |
| Contagem: ≥ 0, 2 casas; com cédulas, a soma bate com o contado (`DENOMINATIONS_MISMATCH`) | `checkCount`, `sumDenominations` |
| Fechar: diferença = contado − esperado; com diferença, observação (`NOTE_REQUIRED`); `0 ≤ fica ≤ contado` (`KEPT_ABOVE_COUNTED`) | `closingResult`, `outcomeOf` |
| Vendas: ordem por valor e parte em % com 1 casa somando 100,0 | `salesShares` |
| Planilha: `;`, BOM, `\r\n`, vírgula decimal, apóstrofo antes de `=`, `+`, `-`, `@` | `toCsv` |

## Caixa do dia (014) — aplicação, `src/application/cash/`

- Ordem das travas: **conta → turno**. `addPayment` e `removePayment` travam a conta, depois o turno
  aberto (`cashSessions.lockOpen`); sem turno → `CASH_SESSION_REQUIRED` (`details.action`: `remove`
  muda o texto). Gravam `cash_session_id` e somam 1 na versão do turno.
- `closeTab` grava o turno aberto sem travá-lo. Conta de R$ 0,00 fecha sem turno.
- `openCashSession`: o índice único decide quem abriu; quem perde recebe `CASH_SESSION_ALREADY_OPEN`
  com quem e quando.
- `addCashEntry` trava o turno e confere o esperado depois da trava: duas sangrias ao mesmo tempo
  nunca passam do esperado. `removeCashEntry` só no turno aberto (`CASH_SESSION_CLOSED`).
- `countCash(sessionId, …)` grava a contagem com a versão do turno e só então devolve esperado e
  diferença; não soma versão. `closeCashSession(sessionId, …)` usa a última contagem
  (`COUNT_REQUIRED`, `COUNT_OUTDATED`) e grava o retrato. Quem abriu ou `cash.close_any`.
- `getCurrentCashSession` (`tab.read`): o esperado só sai do servidor com `cash.expected`.
  `getCashSessionReport` (`cash.history`): no turno aberto, o esperado só para o gerente ou depois
  de uma contagem gravada.
- `salesReport` (`sales.report`): turnos (`sessionRows`), vendas (`sales.ofPeriod`, duas consultas)
  e fuso numa transação só; o número de idas ao banco não cresce com os pedidos.
- Auditoria (`entity = 'cash_session'`): `opened`, `entryAdded`, `entryRemoved`, `counted`, `closed`.

## Pedido pelo garçom (015) — `src/domain/ordering/` e `src/application/ordering/staff-orders.ts`

- `cancelScope(pedido, quem)`: `FINAL` (Entregue ou Cancelado), `ANY` (`order.cancel`), `OWN`
  (`order.cancel_own`, pedido da equipe lançado pela pessoa, ainda Recebido), `KITCHEN_STARTED` (o
  próprio, já em preparo ou pronto) e `FORBIDDEN`. `FORBIDDEN` vai para a auditoria como `DENIED`.
- `checkKitchenNote`: apara, vazio vira nulo, mais de 140 letras é `NOTE_TOO_LONG`.
- `placeStaffOrder` (`order.place`): mesmo `(quem, clientRequestId)` já gravado devolve o mesmo
  pedido se o conteúdo é igual (`sameRequest`, sem ordem) e `REQUEST_REUSED` se é outro. Mesa ativa
  (`STAFF_TABLE_INACTIVE`), mas sem acesso de 20 minutos, sem limite de 10 pedidos e sem a chave do
  QR code. Depois, `checkOrder` e `saveOrder` (o mesmo do QR code, com `origin`); o `OPENED` da conta
  leva quem lançou. `previousTabClosed` quando a conta vista ao abrir a mesa não é a que recebeu.
- `reorderLines` (Pedir de novo): refaz as linhas com o cardápio de hoje; esgotado, fora do cardápio
  ou com escolha que não existe mais fica de fora com o aviso.
- `similarRecentOrders`: pedidos da conta nos últimos 5 minutos, de outra pessoa ou do QR code, com
  produto que está no carrinho.
- Carrinho do garçom no `localStorage` (`garcom:v1:{restaurante}:{usuário}:{mesa}`, até 12 horas):
  travado (`uncertain`) quando a resposta do envio não volta; **Enviar de novo** repete o mesmo
  `clientRequestId`. Sair apaga todos; abrir Lançar pedido apaga os de outra pessoa.
- `ordersBySource` (`order.read`): resumo da consulta por origem, com cancelados por motivo. Filtro
  com lixo no endereço vira lista vazia, não erro do banco.

## Tablet da mesa (016) — `src/domain/ordering/` e `src/application/ordering/tablets.ts`

- `menu-access.ts`: `kind` `QR` ou `TABLET`; `expiresAt` nulo no tablet (`isAccessOpen` e
  `canSubmitWith` só olham `ended_at`); `ordersLimit(kind)`: 10 no `QR`, nenhum no tablet.
- `closedAccessError`: `RELEASED` → `TABLET_RELEASED`, `LINK_ROTATED` → `TABLET_LINK_INVALID`,
  `TAB_CLOSED` → `TABLE_TAB_CLOSED`, prazo → `ACCESS_EXPIRED`.
- `submitOrder` grava `source` pelo `kind`. Fechar a conta (`endOpenForTable`) encerra só acessos
  `QR`; o próximo pedido do tablet abre conta nova pelo `openForOrder` da 011.
- `listAccessOrders` no tablet lê a conta aberta da mesa (`listForTab`), de qualquer origem.
- `tablet-signal.ts`: `tabletSignal(lastSeenAt, now)` → `NEVER`, `SEEN` ou `LOST` (mais de 10 min).
- `tablet-screen.ts`: máquina pura da tela do tablet. `WELCOME` → toque → `MENU`; 180 s sem toque →
  `WELCOME` (carrinho vazio) ou `STILL_THERE`; 30 s em `STILL_THERE` → `WELCOME` limpando o
  carrinho; `sent` → `SENT` por 10 s → `MENU` limpo; `tabChanged` → `WELCOME` limpo. O tempo conta
  do último toque.
- `tablets.ts`: `createTabletLink` (`NO_CHANGE` se já existe, trava pela `version` da mesa),
  `releaseTablet`, `rotateTabletLink` (token novo e acesso encerrado na mesma transação) e
  `listTabletStatus` (uma consulta para todas as mesas). Auditoria `{ tablet: "link_created" |
  "bound" | "released" | "link_rotated" }`, nunca com o token.
- Aparência (`src/application/menu/appearance.ts`): logo e capa gravados antes no armazenamento e só
  depois no banco; os arquivos antigos saem depois do commit; falhou o banco, os novos são apagados.
  Auditoria `{ logo: [antes, depois] }` ou `{ cover: [...] }` na entidade `restaurant`.

## Comanda (021) — `src/domain/ordering/` e aplicação

- `tab-mode.ts`: `TabMode` `CARD` (padrão do restaurante novo) ou `TABLE`. `checkModeChange(atual, novo, contasAbertas)`
  recusa com `OPEN_TABS_EXIST` se houver qualquer conta aberta. `orderFitsMode(modo, cardId)`: no
  modo mesa o pedido não tem comanda; no modo Comanda, tem.
- `setTabMode` (`src/application/ordering/tab-mode.ts`): trava a linha do restaurante
  (`lockTabMode`, `for update`), conta as contas abertas, grava o modo pela `version` (trava
  otimista), encerra os acessos `QR` abertos com `MODE_CHANGED` e grava a auditoria
  `{ tabMode: [de, para] }`. Os tablets continuam.
- `saveOrder` lê a taxa e o modo numa consulta só, com a linha do restaurante em `for key share` até
  o fim: a troca de modo espera o pedido em andamento (e vê a conta dele), e o pedido seguinte espera
  a troca e segue o modo novo. Pedido que não cabe no modo: `TAB_MODE_CHANGED`, sem gravar nada
  (research R4). No celular, o acesso encerrado pela troca responde com a mensagem do modo
  (`CARD_MODE` no QR code da mesa, `CARD_MODE_OFF` no da comanda).
- Conta da comanda: `openForCardOrder` faz `insert … on conflict (restaurant_id, card_id) where
  status = 'OPEN' and card_id is not null do update` (como a conta da mesa na 011): dois primeiros
  pedidos ao mesmo tempo abrem uma conta só. O pedido grava o `card_id` da conta.
- `tab-card.ts`: `cardRange` (1 a 9999, até 500), `cardLabel` ("Comanda 045"), `parseCardNumber`,
  `cardCodeFromScan` (aceita só o endereço `…/c/{código}`; o resto é `NOT_A_CARD`), `readCardInput`
  (o que o campo do caixa recebeu: endereço do leitor USB ou número) e `numberRanges` ("45 a 50, 60").
- `usableCard(repos, { code } | { number })` (`tab-cards.ts`) é a busca única do garçom, do tablet
  e do caixa: `CARD_INVALID` (código desconhecido ou de outro restaurante: o RLS não acha),
  `CARD_NOT_FOUND { number }`, `CARD_INACTIVE { number }`. Comanda inativa com conta aberta continua
  no Caixa.
- `createCards` cria as que faltam numa faixa (`on conflict do nothing`) e devolve criadas e já
  existentes; `rotateCardQr` troca o código e encerra os acessos da comanda com `CARD_ROTATED` na
  mesma transação; `setCardActive` inativa ou reativa. Auditoria na entidade `tab_card` com o número
  e a hora da troca, nunca com o código (um teste varre o `audit_log` atrás de qualquer `qr_token`).
- Garçom: `peekCard` confere a comanda antes do resumo (com a conta aberta dela, para o aviso de
  conta fechada no meio); `placeStaffOrder` recebe `card: { number }` e compara também a comanda no
  toque duplo (`REQUEST_REUSED` se o mesmo envio vier com outra comanda). `listTablesForStaff` soma
  "2 comandas · R$ 120,00" sem contar duas vezes a comanda que pediu em duas mesas.
- Tablet (`tablet-cards.ts`): `peekTabletCard` e `listTabletCardOrders` conferem o cookie do tablet e
  a comanda lida; o envio leva o `cardCode`. Sem comanda no modo Comanda: `TAB_MODE_CHANGED`.
- Celular (`menu-access.ts`): `openCardAccess` acha a comanda pelo código (`tabCardByQrToken`) e
  recusa nesta ordem: código desconhecido `CARD_QR_INVALID`, modo mesa `CARD_MODE_OFF`, inativa
  `CARD_QR_INACTIVE`, chave desligada `ORDERING_PAUSED`. Depois é o acesso `QR` da 009 (20 minutos,
  10 pedidos, `RESCAN`) com `card_id` e sem mesa. `closedAccessError` dá `CARD_TAB_CLOSED` e
  `CARD_QR_EXPIRED` no acesso da comanda e `CARD_QR_INVALID` depois de `CARD_ROTATED`.
- Caixa: `openCardTab` lê o código ou o número e devolve a conta aberta da comanda (`CARD_FREE` sem
  conta), numa transação com número fixo de consultas, coberta pelo índice. Fechar a conta encerra os
  acessos `QR` da comanda (`endOpenForCard`, `TAB_CLOSED`). Reabrir com outra conta aberta na comanda:
  `CARD_HAS_OPEN_TAB`.
- Origem do pedido (`order-origin.ts`): `orderPlace` e `tabOwnerLabel` montam "Mesa 12 · Comanda
  045", "Mesa 12 · tablet · Comanda 045" e "Comanda 045 · celular" para a Cozinha, o Garçom, a
  conta, Pedidos e os lançamentos do estoque.

## Desconto e cortesia (024) — `src/domain/billing/discount.ts` e `src/application/billing/discounts.ts`

- `tabTotals(subtotal, rate, waived, paid, courtesy, discount)`: base = subtotal − cortesias;
  desconto = `discountAmount(base, regra)` (`AMOUNT` até a base, `PERCENT` em centavos, meio
  centavo para cima); serviço sobre base − desconto; total = base − desconto + serviço.
- `checkDiscount` (`INVALID_DISCOUNT`: zero, mais de 2 casas, % acima de 100), `checkDiscountFits`
  (`DISCOUNT_ABOVE_BASE { base }`), `checkCourtesyQuantity` (`INVALID_QUANTITY`),
  `checkDiscountLimit` (`INVALID_LIMIT`, 0 a 100) e `checkCashierLimit`
  (`DISCOUNT_LIMIT { limit, max }`: cortesias + desconto ≤ subtotal × limite).
- `giveCourtesy`, `removeCourtesy`, `setDiscount`, `removeDiscount` pedem `tab.discount`, travam a
  conta (`lock`), recusam conta fechada (`TAB_CLOSED`) e versão velha (`STALE_RECORD`), e sobem a
  versão. O caixa passa pelo limite; quem tem `tab.discount_any` (gerente) não. Pago acima do novo
  total: `PAID_ABOVE_TOTAL { paid, total }`. Cortesia em pedido cancelado: `ORDER_CANCELLED`; linha
  que já tem: `COURTESY_EXISTS`; tirar desconto que não há: `NO_DISCOUNT`.
- Histórico: `COURTESY_GIVEN`/`COURTESY_REMOVED` com `{ product, quantity, amount }`,
  `DISCOUNT_SET` com `{ kind, value, amount }`, `DISCOUNT_REMOVED` com `{ kind, value }`.
  Auditoria: `{ courtesy: [antes, depois] }`, `{ discount: [antes, depois] }` e
  `{ cashierDiscountLimit: [antes, depois] }` (`setCashierDiscountLimit`, `tab.settings`).
- `closeTab` grava `courtesy` e `discount` no retrato; o evento `CLOSED` e o `previous` do
  `REOPENED` só levam esses campos quando não são zero, para as contas sem desconto ficarem iguais.
- Relatório do turno: `closedTabReductions(sessionId)` soma desconto e cortesia das contas fechadas
  no turno. O esperado na gaveta não muda.
