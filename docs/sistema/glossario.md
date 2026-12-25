# Glossário: termo de negócio → nome no código

| Termo (produto) | Sigla | Nome no código | Observação |
|---|---|---|---|
| Restaurante (tenant) | – | `restaurant` | Dono de todos os dados |
| Item | – | `item` | Insumo, revenda, produzido, consumo, patrimônio |
| Tipo de item | – | `ItemType`: `INGREDIENT`, `RESALE`, `PRODUCED`, `CONSUMABLE`, `ASSET` | |
| Grupo / subgrupo | – | `item_group` / `item_subgroup` | |
| Medida do item | – | `stockUnit` | kg, g, l, ml ou un. O saldo fica e baixa nela |
| Embalagem de compra | – | `purchaseUnitLabel` + `purchaseFactor` | Opcional: "Caixa" com 20 (na medida do item). A embalagem de cada fornecedor fica em `supplier_item` |
| Fornecedor | – | `supplier` | Só dados comerciais. Bloqueado = `active` falso |
| Item do fornecedor | – | `supplier_item` | Embalagem dele (`packageLabel`, `packageQuantity`), preço e preferido |
| Preço por medida | – | `pricePerUnit` | Preço ÷ quantidade da embalagem |
| Embalagem do fornecedor na compra | – | `SUPPLIER_PACKAGE` | Medida do formulário de compra |
| Permissão de fornecedores | – | `supplier.write` | Gerente e comprador |
| Local | – | – | Retirado na 002; não existe mais |
| Produto (ficha técnica) | – | `recipe` | O que o cliente pede e quanto de cada item usa. Versionada: `recipe_version` |
| Linha da ficha | – | `recipe_line` | |
| Tipo de produto | – | `RecipeKind`: `DISH` (vendido), `SUB_RECIPE` (preparo) | |
| Preparo (sub-receita) | – | `recipe` com `kind = SUB_RECIPE` | Tem rendimento; é usado dentro de outros produtos e baixa pelos ingredientes. Item `PRODUCED` e ordem de produção ainda não existem |
| Explodir o produto | – | `explode` (`recipe-graph.ts`) | Produto → itens e quantidades na medida do item |
| Permissão de produtos | – | `recipe.write` | Gerente e chef; também define o preço de venda (feature 008) |
| Preço de venda | – | `salePrice` (`recipes.sale_price`) | Só produto vendido; na tela "Vendo por (R$)" |
| Custo no preço | % CMV da ficha | `costShare` | custo ÷ preço × 100; na tela "Custo no preço" |
| Faixa do custo | – | `CostBand`: `OK`, `WARN`, `HIGH` | Na tela: dentro da faixa, atenção, alto |
| Sobra por venda | – | `margin` | preço − custo |
| O que mais pesa | – | `heaviest` | Linha mais cara do produto |
| Ordem de produção | OP | `production_order` | |
| Movimentação | – | `stock_movement` | Livro imutável |
| Tipo de movimentação | – | `MovementType` | Ver `estoque/03-movimentacoes-e-saldo.md` |
| Motivo | – | `movement_reason` | Lista fechada |
| Saldo | – | `stock_balance` | Projeção do livro |
| Custo médio ponderado | CMP | `averageCost` | |
| Último custo | – | `lastCost` | |
| Fator de correção | FC | `correctionFactor` | bruto ÷ líquido |
| Índice de cocção | IC | `cookingIndex` | cozido ÷ líquido cru |
| Índice de rendimento | IR | `yieldIndex` | |
| Consumo médio diário | CMD | `averageDailyUsage` | |
| Lead time | LT | `leadTimeDays` | |
| Ciclo de reposição | C | `reorderCycleDays` | |
| Estoque de segurança | ES | `safetyStock` | |
| Ponto de pedido | PP | `reorderPoint` | Também é o "mínimo" exibido |
| Par / máximo | – | `parLevel` | Na tela: "Comprar até" (feature 006) |
| Aviso de reposição | – | `reorder` (`item.reorder`) | Tela "Repor"; na tela o PP é "Avisar quando chegar em" |
| Saída (gráficos) | – | `outflow` | Movimentação negativa, não estorno, não estornada |
| Entrada (gráficos) | – | `inflow` | Compra não estornada |
| Gráficos do estoque | – | `stockReport` | Menu "Gráficos" |
| Custo da mercadoria vendida | CMV | `cogs` | Cost of goods sold |
| CMV teórico | – | `theoreticalCogs` | |
| Variância | – | `variance` | |
| Recebimento | – | `receiving` | |
| Acerto de estoque | – | `MovementType.ADJUSTMENT` | Substitui o ajuste de inventário (sem contagem). Só nasce de pedido aprovado |
| Pedido de acerto | – | `adjustment_request` (`AdjustmentStatus`: `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`) | Quem pediu não aprova, exceto no modo operação pequena (019) |
| Estorno | – | `MovementType.REVERSAL` (`reverses_id`) | Uma vez por movimentação |
| Lançamento | – | `stock_movement` | Nome na tela do menu "Lançamentos" |
| Permissões de lançamento | – | `movement.purchase`, `movement.loss`, `adjustment.request`, `adjustment.approve`, `movement.reverse` | Ver spec 004, FR-006 |
| Papel | – | `Role`: `MANAGER`, `CHEF`, `STOCKKEEPER`, `BUYER`, `ADMINISTRATIVE`, `WAITER`, `CASHIER` | Gerente, chef, estoquista, comprador, administrativo, garçom (`WAITER` entra na 009), caixa (`CASHIER` entra na 011) |
| Vínculo do usuário com o restaurante | – | `membership` | |
| Convite | – | `invitation` | |
| Limite de tentativas | – | `attemptLimit`, `rate_limits` | Spec 023: contagem por e-mail ou IP numa janela fixa |
| Limite de leituras | – | `scanLimit`, `SCAN_LIMITS`, `SCAN_LIMIT` | Spec 028: leituras de QR code por comanda, mesa, link do tablet e IP (`consumeAll`) |
| Confirmação do e-mail | – | `emailVerified` (`users.email_verified`), `sendEmailConfirmation` | Spec 025: o dono confirma pelo link; o convite aceito já confirma |
| E-mails de confirmação enviados | – | `email_sends` (`kind` `CONFIRMATION`), `EmailSendLog` | Só inserção; limite de 5 por endereço em 30 dias |
| Classe de armazenamento do grupo | – | `StorageClass`: `FOOD`, `CHEMICAL`, `OTHER_NON_FOOD` | Informativa desde a 002 |
| Trilha de auditoria | – | `audit_log` | Só inserção |
| Mesa | – | `dining_table` | Tem o QR code (`qrToken`). Feature 009 |
| Trocar QR code | – | `rotateTableQr` | Invalida o link antigo da mesa |
| Acesso ao cardápio | – | `menu_access` | Aberto pela leitura do QR code; fecha 20 minutos depois (`MENU_ACCESS_MINUTES`) |
| Cardápio | – | `menu` | Produtos vendidos, ativos, com preço e não esgotados |
| Pedido | – | `order` | Da mesa, enviado pelo cliente (QR code) ou lançado pela equipe (015). Não confundir com pedido de acerto nem com ponto de pedido |
| Linha do pedido | – | `order_line` | Produto, versão, quantidade, preço do produto (`basePrice`) e preço com adicionais (`unitPrice`) no envio. Sem observação livre (010). Só inserção |
| Número do pedido | – | `order.number` + `businessDay` | Reinicia a cada dia do restaurante |
| Situação do pedido | – | `OrderStatus`: `RECEIVED`, `PREPARING`, `READY`, `DELIVERED`, `CANCELLED` | Recebido, em preparo, pronto, entregue, cancelado |
| Motivo de cancelamento | – | `OrderCancelReason`: `CUSTOMER_GAVE_UP`, `OUT_OF_PRODUCT`, `IMPROPER_ORDER`, `OTHER` | |
| Esgotado hoje | – | `soldOutOn` (`recipes.sold_out_on`) | Volta sozinho no dia seguinte |
| Recebendo pedidos pelo QR code | – | `acceptingQrOrders` | Chave do restaurante |
| Permissões de pedidos | – | `table.manage`, `ordering.toggle`, `order.kitchen`, `order.cancel`, `order.deliver`, `order.read`, `product.sold_out` | Ver spec 009, FR-010 |
| Adicional | – | `addon` | Item ou preparo com quantidade e preço, que o cliente adiciona por botão ("+ Fatia de queijo"). Feature 010 |
| Retirada | – | `removable` (`recipe_removables`) | Componente do produto que o cliente pode tirar ("Sem cebola") |
| Adicionar e tirar (quadro do produto) | – | `customization` | Adicionais permitidos (com máximo de vezes) e retiradas de um produto |
| Mudanças da linha | – | `changes` (`describeChanges`) | Texto da cozinha: "+ 2 Fatia de queijo", "SEM cebola" |
| Consumo da linha | – | `lineConsumption` | O que uma linha do pedido usa de cada item; a 011 baixa isso ao começar o preparo |
| Permissões de adicionais | – | `addon.read`, `addon.write` | Ver: gerente e chef. Mudar (inclusive preço): gerente |
| Conta da mesa | – | `tab` (`table_tabs`) | Abre no primeiro pedido da mesa, fecha no caixa; uma aberta por mesa. Feature 011 |
| Situação da conta | – | `TabStatus`: `OPEN`, `CLOSED` | Aberta, fechada |
| Pagamento | – | `tab_payment` | Só inserção; "tirar pagamento" é `tab_payment_removal` |
| Forma de pagamento | – | `PaymentMethod`: `CASH`, `PIX`, `DEBIT_CARD`, `CREDIT_CARD`, `OTHER` | Dinheiro, Pix, cartão de débito, cartão de crédito, outro |
| Troco | – | `change` | Só em dinheiro: recebido − valor |
| Taxa de serviço | – | `serviceCharge` (valor), `serviceRate` (porcentagem) | Padrão 10%; tirar da conta = `serviceWaived` |
| Cortesia | – | `courtesy` (`tab_courtesies`) | Item de graça numa linha do pedido, com quantidade e motivo; tirar = `removed_at`. Spec 024 |
| Desconto da conta | – | `discount` (`TabDiscount`: `AMOUNT`, `PERCENT`) | Em R$ ou %, sobre o subtotal menos as cortesias, antes da taxa. Spec 024 |
| Desconto máximo do caixa | – | `cashierDiscountLimit` | Cortesias + desconto ÷ subtotal que o caixa pode dar (padrão 10%); o gerente não tem limite (`tab.discount_any`) |
| Falta pagar | – | `remaining` | Total − pago |
| Dividir por pessoas | – | `splitEvenly` | Centavos que sobram vão para a 1ª parte |
| Fechar conta / liberar a mesa | – | `closeTab` | Encerra os acessos ao cardápio da mesa (`end_reason = TAB_CLOSED`) |
| Saída por venda | – | `MovementType.SALE_RECIPE` | Lançada ao começar o preparo (`recordOrderSale`); pode deixar saldo negativo |
| Pedido cancelado (motivo) | – | `ORDER_CANCELLED` (`LOSS` e `REVERSAL`) | Só o sistema usa, ao cancelar depois do preparo (`reverseOrderSale`) |
| Os ingredientes já foram usados? | – | `ingredientsUsed` | Pergunta do cancelamento depois do preparo (`leftTheShelf`) |
| Histórico da conta | – | `tab_event` (`TabEventKind`) | Só inserção: abriu, pagamento, taxa, cortesia, desconto, fechou, reabriu |
| Tirar pagamento | – | `removePayment` (`tab_payment_removal`) | O pagamento fica, riscado |
| Tirar a taxa da conta | – | `setServiceWaived` | Pôr de volta = `waived: false` |
| Pago a mais | – | `remaining < 0` | Só se um pedido é cancelado depois de pago; a conta não fecha |
| Contas fechadas | – | `listTabs` (`closedSummary`) | Por dia local do fechamento (`closed_day`) e mesa |
| Reabrir conta | – | `reopenTab` | Só gerente, com motivo |
| Caixa (papel) | – | `Role.CASHIER` | Vê Caixa, Contas e Pedidos |
| Permissões da conta | – | `tab.read`, `tab.pay`, `tab.history`, `tab.reopen`, `tab.settings` | Ver spec 011, FR-010 |
| Seção do cardápio | – | `menu_section` | Grupo do cardápio do cliente ("Lanches", "Bebidas"), na ordem escolhida. Feature 013 |
| Outros (sem seção) | – | `menu_section_id = null` | Produtos sem seção; aparecem no fim |
| Posição no cardápio | – | `menu_position` | Ordem do produto dentro da seção |
| Descrição do produto no cardápio | – | `description` | Até 300 caracteres, texto simples |
| Foto do produto | – | `photo` (`photo_base`, `photo_widths`) | 4:3, WebP em até 4 larguras |
| Tela Cardápio da equipe | – | `menu board` | Onde gerente e chef editam o cardápio |
| Pré-visualização ("Ver como o cliente") | – | `preview` | O cardápio do cliente sem mesa, tempo ou envio |
| Matriz de telas | – | `screen matrix` (`tests/screens/matrix.ts`) | Tamanhos em que as telas do cardápio são testadas |
| Permissão do cardápio | – | `menu.write` | Gerente e chef |
| Turno do caixa | – | `cash_session` (`CashSessionStatus`: `OPEN`, `CLOSED`) | Abre com o troco inicial, fecha com a contagem; um aberto por restaurante. Feature 014 |
| Troco inicial | – | `openingFloat` | Dinheiro na gaveta ao abrir o caixa |
| Sangria / reforço | – | `cash_entry` (`CashEntryKind`: `WITHDRAWAL`, `SUPPLY`) | Dinheiro tirado da gaveta / posto na gaveta; só inserção, "tirar" é `cash_entry_removal` |
| Motivo da sangria | – | `CashWithdrawalReason`: `SAFE`, `SUPPLIER_PAYMENT`, `DAILY_EXPENSE`, `OTHER` | Cofre, pagamento a fornecedor, despesa do dia, outro |
| Contagem da gaveta | – | `cash_count` | Só inserção; o fechamento usa a última. Não confundir com a contagem de estoque, retirada na 002 |
| Esperado / contado / diferença | – | `expected`, `counted`, `difference` (`BALANCED`, `OVER`, `SHORT`) | Bateu, sobra, falta |
| Fica na gaveta | – | `kept` | Troco para o próximo turno; o resto é a retirada do fechamento |
| Vendas | – | `salesReport` | Recebido por forma (soma dos turnos), vendas por produto e adicional. Feature 014 |
| Permissões do caixa | – | `cash.operate`, `cash.close_any`, `cash.expected`, `cash.history`, `sales.report` | Ver spec 014, FR-008 |
| Lançar pedido | – | `placeStaffOrder` | Pedido da mesa lançado pela equipe (garçom, caixa, gerente). Feature 015 |
| Origem do pedido | – | `order_source` (`OrderSource`: `QR`, `STAFF`, `TABLET`) | "QR code", "Equipe" ou "tablet" (016); nunca muda depois do envio |
| Lançado por | – | `placed_by` | Usuário que lançou; só na origem Equipe. O nome é lido na consulta |
| Observação para a cozinha | – | `kitchen_note` | Texto livre até 140 por linha, só em pedido da equipe; não muda preço nem estoque |
| Lançado errado (motivo) | – | `ENTERED_BY_MISTAKE` | Motivo de cancelamento do pedido lançado pela equipe |
| Pedidos da mesa | – | `listTableOrders` | Pedidos da conta aberta, de todas as origens |
| Carrinho do garçom | – | `garcom:v1:*` (`localStorage`) | Um por mesa no aparelho; não vai para o banco |
| Permissões do lançamento | – | `order.place`, `order.cancel_own` | Gerente, caixa e garçom. Ver spec 015, FR-001 e FR-010 |
| Aparência do restaurante | – | `appearance` (`logo`, `cover`) | Logo (1:1) e foto de capa (3:1) no topo do cardápio do cliente. Feature 016 |
| Formato da foto | – | `PhotoShape`: `PRODUCT`, `LOGO`, `COVER` | Recorte, tamanho mínimo e larguras de cada tipo de foto |
| Tablet da mesa | – | acesso `TABLET` (`menu_access_kind`) | Aparelho fixo na mesa com o cardápio aberto sem prazo; um por mesa |
| Link do tablet | – | `tablet_token` (`/t/{token}`) | Liga o primeiro aparelho que o abre; diferente do QR code |
| Liberar / Trocar link | – | `RELEASED`, `LINK_ROTATED` (`menu_access_end_reason`) | Desliga o tablet ligado; trocar também invalida o link antigo |
| Visto há / Sem sinal | – | `last_seen_at`, `tabletSignal` | Última checagem do tablet; acima de 10 min, "Sem sinal" |
| Boas-vindas do tablet | – | `TabletScreen`: `WELCOME`, `MENU`, `STILL_THERE`, `SENT` | Telas do tablet; volta às boas-vindas sozinho |
| Layout do cardápio | – | `MenuLayout`: `list`, `grid3`, `grid3side`, `grid4side` | Linhas no celular, 3 ou 4 colunas, carrinho ao lado ou barra no pé |
| Permissão da aparência | – | `menu.appearance` | Só gerente. O tablet da mesa usa `table.manage` |
| Auditoria (relatório) | – | `searchAudit`, `audit.read` | Tela `/equipe/auditoria` sobre `audit_log`. Feature 019 |
| Tipo de operação | – | `OperationType` (`src/domain/audit/operation-types.ts`) | Grupo de entidades da trilha para o filtro |
| Modo operação pequena | – | `restaurants.small_operation`, `restaurant.small_operation` | Deixa o gerente decidir o próprio acerto |
| Exceção da operação pequena | – | `adjustment_requests.self_decided` + `APPROVED`; na trilha, `selfApproved` | Acerto aprovado por quem pediu |
| Revisão da semana | – | `exception_review` (`week_start` = segunda) | Só inserção; uma por semana |
| Comanda | – | `tab_card` (`tab_cards`, `TabCardRow`) | Cartão com número (1 a 9999, único no restaurante) e QR code; ativa ou inativa, nunca apagada. Feature 021 |
| "Comanda 045" | – | `cardLabel(n)`, `formatCardNumber(n)` | O número com pelo menos 3 dígitos |
| Código do QR code da comanda | – | `qr_token` (`/c/{código}`), `qr_rotated_at` | 32 bytes aleatórios em base64url, em texto (ADR 0007); nunca na auditoria nem nos logs do sistema. Como o `/m/{token}` da mesa, está no caminho da URL e aparece no log de acesso da hospedagem e de proxies |
| Trocar QR code da comanda | – | `rotateCardQr`; acessos acabam com `CARD_ROTATED` | O cartão impresso antigo para de funcionar |
| Inativar / Reativar comanda | – | `setCardActive` | Inativa não aceita pedido; a conta aberta continua no Caixa |
| Criar comandas | – | `createCards` (`cardRange`, até 500) | Cria as que faltam e diz quais já existiam (`numberRanges`) |
| Modo de conta | – | `tab_mode` (`TabMode`: `TABLE`, `CARD`) | "Comanda" (padrão do restaurante novo) ou "Conta por mesa"; troca só sem conta aberta (`checkModeChange`) e encerra os acessos de celular (`MODE_CHANGED`) |
| Conta da comanda | – | `table_tabs.card_id` (`table_tab` com dono comanda) | Uma conta aberta por comanda (`table_tabs_one_open_card`); dono é a mesa **ou** a comanda |
| Comanda do pedido | – | `orders.card_id` | Pedido do celular pela comanda não tem mesa (`orders_owner_shape`) |
| De onde veio o pedido | – | `orderPlace`, `tabOwnerLabel` | "Mesa 12 · Comanda 045", "Mesa 12 · tablet · Comanda 045", "Comanda 045 · celular" |
| Ler comanda | – | `cardCodeFromScan`, `readCardInput` (`CardInput`: `{ code }` ou `{ number }`) | O que a câmera ou o leitor USB leu, ou o número digitado |
| Conferir a comanda | – | `peekCard` (garçom), `peekTabletCard` (tablet), `openCardTab` (caixa), `usableCard` | Comanda que pode receber pedido, ou o motivo da recusa |
| Leitor de QR code | – | `QrReader`, `LazyQrReader`, `loadDecoder` (`decode-frame.ts`) | Um componente para garçom, tablet e caixa; `BarcodeDetector` ou jsQR, carregado só quando a câmera abre |
| Celular pela comanda | – | `openCardAccess` (acesso `QR` com `card_id`) | As regras do acesso de 20 minutos da 009, sem mesa |
| Permissões da comanda | – | `card.manage`, `tab.mode` | Só gerente. Lançar na comanda segue `order.place`; receber, as permissões da conta |
| Recusas da comanda | – | `CARD_INVALID`, `CARD_NOT_FOUND`, `CARD_INACTIVE`, `CARD_FREE`, `CARD_HAS_OPEN_TAB`, `CARD_TAB_CLOSED`, `NOT_A_CARD`, `INVALID_CARD_RANGE`, `INVALID_CARD_NUMBER` | Mensagens em `src/components/forms/error-messages.ts`; `NOT_A_CARD` e `INVALID_CARD_NUMBER`, que o navegador confere, em `forms/messages/card-reading.ts` |
| Recusas do modo | – | `OPEN_TABS_EXIST`, `TAB_MODE_CHANGED`, `CARD_MODE` (QR code da mesa no modo Comanda), `CARD_MODE_OFF` (QR code da comanda no modo mesa) | |
| Recusas do celular pela comanda | – | `CARD_QR_INVALID`, `CARD_QR_INACTIVE`, `CARD_QR_EXPIRED` | As mesmas situações com o texto para quem está com o cartão na mão ("Chame um garçom.") |
| Monitoramento de erros | – | `ErrorReport`, `ErrorReporter`, `reportRequestError`, `reportClientError` | Spec 027: erro do servidor e do navegador vai limpo para o Sentry; `kind` é o tipo (`action`, `route`, `render`, `proxy`, `browser`) e `screen` a tela |
| Limpeza de dados pessoais | – | `scrubPath`, `scrubText`, `scrubEvent` | Tira código do QR, ids, e-mails, valores digitados, números longos e tokens antes de qualquer envio |
| Erro de teste | – | `MonitoringTestError`, `triggerTestError`, `monitoring.test_error` | Botão do gerente em Equipe → Monitoramento |

Termos retirados na feature 002 (não usar em código novo): unidade de receita (`recipeUnit`),
conversão do item, quarentena, conferência cega, contagem/inventário (`stock_count`), leitura de
temperatura, PVPS/FEFO, etiqueta de validade.
