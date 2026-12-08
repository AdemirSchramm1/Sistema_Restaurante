# Tarefas — 021 Comanda individual

**Entrada**: [spec.md](spec.md), [plan.md](plan.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/use-cases.md](contracts/use-cases.md),
[quickstart.md](quickstart.md). Plano aprovado pelo dono em 2026-12-03, com o código do QR code em
texto (clarify Q3).

## Regras

- Toda tarefa de código vem **depois** da tarefa `[teste]` que a exige. O teste é escrito, rodado e
  visto falhar na asserção (esqueleto vazio antes, se preciso). Depois, o mínimo para passar.
- Commits `test(021): … (vermelho)` antes de `feat(021): …` do mesmo assunto.
- Nenhum `.skip`, `.only` ou teste apagado. **Nenhuma asserção dos testes das specs 009 a 020 muda
  por causa da comanda** (FR-002, SC-004): o modo "Conta por mesa" continua idêntico. Se um teste
  antigo ficar vermelho, o código está errado. Desde a revisão de 2026-12-04, os testes antigos só
  ganham o preparo que põe o restaurante em "Conta por mesa"; as outras exceções estão na FR-002.
- Dinheiro em `Decimal`. Textos em pt-BR; termos do código no glossário.
- `[P]` = pode andar em paralelo. `[USn]` = história da spec.
- Números dos testes: Mesa 12 e 14; Comandas 045, 046, 047 e 048; X-Burger R$ 30,00, Suco R$ 9,00;
  taxa de 10%.

## Fase 1: Ferramentas

- [X] T001 `vitest.config.mts`: modo `comandas` com cobertura 100% em `src/domain/ordering/{tab-card,tab-mode,order-origin}.ts`, `src/application/ordering/{tab-cards,tab-mode}.ts`, `src/components/{tab-cards,qr-reader}/**` e `src/infra/db/repositories/tab-card-repository.ts`; script `test:comandas` no `package.json`
- [X] T002 `.github/workflows/ci.yml`: parte `comandas` na matriz `integracao` (`pnpm test:comandas`); `docs/sistema/06-ci-cd.md` cita a parte nova
- [X] T003 [P] `stryker.config.json`: nada a mudar (`src/domain/**` já entra); conferir que `tab-card.ts`, `tab-mode.ts` e `order-origin.ts` caem na parte `resto`
- [X] T004 [P] Dependência `jsqr@1.4.0` (só `import()` no leitor)
- [X] T005 [P] `tests/support/qr-video.ts`: gera `.y4m` (YUV 4:2:0, sem ffmpeg) com o QR code de um texto, para a câmera falsa do Chromium; teste do próprio gerador decodificando o primeiro quadro com o jsQR

## Fase 2: Base (bloqueia todas as histórias)

- [X] T006 [P] [teste] `src/domain/access/permissions.test.ts`: `card.manage` e `tab.mode` só do gerente
- [X] T007 [P] Ações `card.manage` e `tab.mode` em `src/domain/access/permissions.ts`
- [X] T008 [P] [teste] `src/domain/ordering/tab-card.test.ts`: `cardRange` (1 a 9999, até 500, `INVALID_CARD_RANGE`); `formatCardNumber` ("045", "1234"); `cardLabel` ("Comanda 045"); `parseCardNumber` ("45", "045", " 45 " → 45; "0", "10000", "4a", "" → nulo); `readCardInput` (endereço `/c/{código}` de qualquer host, código sozinho de 43 letras, número digitado, e "Este QR code não é de uma comanda." para o resto, inclusive `/m/{código}` da mesa); `numberRanges` ("45 a 50, 52")
- [X] T009 [P] `src/domain/ordering/tab-card.ts` (verde o T008)
- [X] T010 [P] [teste] `src/domain/ordering/tab-mode.test.ts`: `checkModeChange` (mesmo modo `NO_CHANGE`; conta aberta `OPEN_TABS_EXIST`); `ownerFits(mode, owner)`; `TAB_MODES` e rótulos ("Conta por mesa", "Comanda")
- [X] T011 [P] `src/domain/ordering/tab-mode.ts` (verde o T010)
- [X] T012 [P] [teste] `src/domain/ordering/order-origin.test.ts`: `orderPlace` = "Mesa 12", "Mesa 12 · tablet" (igual à 016), "Mesa 12 · Comanda 045", "Mesa 12 · tablet · Comanda 045", "Comanda 045 · celular"; `tabOwnerLabel` = "Mesa 12" ou "Comanda 045"
- [X] T013 [P] `src/domain/ordering/order-origin.ts` (verde o T012)
- [X] T014 [P] Códigos novos em `src/domain/shared/result.ts` e textos em `src/components/forms/error-messages.ts` com teste antes em `error-messages.test.ts`: `INVALID_CARD_RANGE`, `OPEN_TABS_EXIST`, `CARD_INVALID`, `CARD_NOT_FOUND` (com o número), `CARD_INACTIVE` (com o número), `CARD_REQUIRED`, `CARD_MODE_OFF`, `CARD_MODE`, `CARD_FREE` (com o número), `CARD_HAS_OPEN_TAB`, `CARD_TAB_CLOSED`, `TAB_MODE_CHANGED`, `NOT_A_CARD`
- [X] T015 [teste] `tests/integration/comandas/schema.test.ts`, cada regra do [data-model](data-model.md): `tab_cards` (número 1 a 9999, único no restaurante e não entre restaurantes, `qr_token` único, gatilho não troca número nem apaga); `restaurants.tab_mode` padrão `TABLE`; `table_tabs_one_owner`, `table_tabs_one_open` (mesa, sem mudança) e `table_tabs_one_open_card`; gatilho da conta não troca `card_id`; `orders_owner_shape` (mesa; comanda sem mesa só com `QR`; sem os dois recusado) e gatilho não troca `card_id`; `menu_accesses_owner` (QR com mesa ou comanda, nunca os dois; tablet só com mesa) e gatilho não troca `card_id`; `MODE_CHANGED` e `CARD_ROTATED`; `app_tab_card_by_qr_token`; RLS de `tab_cards`; linhas de antes da migração continuam válidas
- [X] T016 Schema (`src/infra/db/schema/ordering.ts`, `billing.ts`, `access.ts`) e migração `0018_tab_cards` (gerada pelo drizzle-kit e completada com RLS, `GRANT`, gatilhos e a função `SECURITY DEFINER`) (verde o T015); `tests/integration/harness.ts` limpa `tab_cards`
- [X] T017 [teste] `tests/integration/comandas/repository.test.ts`: `tabCards.insertMany` (as que faltam, devolve as criadas), `list` com a conta aberta e o total numa consulta, `byToken`, `byNumber`, `setActive`, `rotateQr` com trava otimista; `tabs.openForOrder` com dono comanda (dois ao mesmo tempo abrem uma conta só); `tabs.openForCard` lê comanda e conta numa consulta; `menuAccesses.endOpenForCard`; `orders.insert` com `cardId` e mesa nula; `orders` e `tabs` devolvem o número da comanda
- [X] T018 Repositórios (`tab-card-repository.ts` novo; `ordering-repository.ts`, `billing-repository.ts`, `public-ordering.ts`), portas e `src/infra/deps.ts` (verde o T017)
- [X] T019 Medir antes (`main` em `22bb69f`, mesmo banco): `scripts/perf/statements.mjs` no Caixa, Lançar pedido, mesa do Lançar pedido, Cozinha e Garçom; anotar em `research.md` (seção Medição)

**Ponto de controle**: `pnpm test` e `pnpm test:integration` verdes sem mexer em teste antigo.

## Fase 3: US1 — Modo de conta (P1)

- [X] T020 [teste] `tests/integration/comandas/tab-mode.test.ts`: só o gerente troca (`FORBIDDEN` com auditoria `DENIED`); recusa com conta de mesa aberta (`OPEN_TABS_EXIST`); troca encerra acessos `QR` abertos (`MODE_CHANGED`) e não os tablets; auditoria `tabMode: [TABLE, CARD]`; `STALE_RECORD`; corrida troca × primeiro pedido (as duas ordens: ou a troca é recusada, ou o pedido de mesa é recusado com `TAB_MODE_CHANGED`, e nunca fica conta de mesa aberta no modo Comanda)
- [X] T021 `src/application/ordering/tab-mode.ts` (`getTabMode`, `setTabMode`) e o modo travado (`for key share`) no envio do pedido (`saveOrder`) (verde o T020)
- [X] T022 [teste] Componente `src/components/tab-cards/mode-switch.test.tsx`: mostra o modo, pede confirmação, mostra a recusa
- [X] T023 `mode-switch.tsx` e a ação em `src/actions/tab-cards.ts` (verde o T022)

## Fase 4: US2 — Cadastro e impressão das comandas (P1)

- [X] T024 [teste] `tests/integration/comandas/tab-cards.test.ts`: `createCards` (faixa, as que já existiam, auditoria uma linha por lote sem código); `listCards` (Livre e Em uso com total, filtro e busca); `rotateCardQr` (código novo, o antigo vira "Comanda inválida", acessos do cartão antigo encerrados com `CARD_ROTATED`, auditoria só com a hora); `setCardActive` (inativa com conta aberta continua no Caixa); `cardQrCodes` (endereço `/c/{código}`, SVG); só o gerente; varredura do `audit_log` sem nenhum código
- [X] T025 `src/application/ordering/tab-cards.ts` (verde o T024)
- [X] T026 [teste] Componentes `src/components/tab-cards/`: `card-range-form` ("50 comandas criadas", "Já existiam: 45 a 50."), `card-list` (situação, busca, Trocar QR code e Inativar com confirmação), `card-qr-card` (folha: QR code, "Comanda 045", restaurante)
- [X] T027 Componentes, ações e páginas `app/(app)/pedidos/comandas/page.tsx` e `imprimir/page.tsx`; entrada "Comandas" no menu (`card.manage`) (verde o T026)

## Fase 5: Leitor de QR code

- [X] T028 [teste] `src/components/qr-reader/decode-frame.test.ts`: decodifica um quadro gerado do QR code pelo jsQR quando não há `BarcodeDetector`; usa o `BarcodeDetector` quando ele tem `qr_code`; carrega o jsQR só quando precisa
- [X] T029 `decode-frame.ts` (verde o T028)
- [X] T030 [teste] `src/components/qr-reader/qr-reader.test.tsx`: pede a câmera com `facingMode`; entrega o texto lido uma vez e para a câmera; mensagens para permissão negada, sem câmera, sem HTTPS e câmera ocupada; para a câmera ao desmontar
- [X] T031 `qr-reader.tsx` e `lazy-qr-reader.tsx` (carregado com `import()`) (verde o T030)

## Fase 6: US3 — Garçom lança na comanda (P1)

- [X] T032 [teste] `tests/integration/comandas/staff.test.ts`: `peekCard` por código e por número (inválida, outro restaurante, não existe, inativa, livre, em uso com total); `placeStaffOrder` com comanda (abre a conta da comanda, segunda mesa entra na mesma conta, `TAB_MODE_CHANGED` sem comanda no modo Comanda e com comanda no modo mesa (research R4), toque duplo, `previousTabClosed`); `listTablesForStaff` ("2 comandas · R$ 120,00" sem contar duas vezes a comanda de duas mesas) e `listTableOrders` (pedidos desta mesa nas comandas abertas, com a comanda); mesmas idas ao banco que no modo mesa e por índice (`tests/integration/comandas/staff.test.ts` e `indexes.test.ts`, sem mexer nos testes da 020)
- [X] T033 `staff-orders.ts`, `staff-order-input.ts`, `save-order.ts` com o dono da conta (verde o T032)
- [X] T034 [teste] `src/components/staff-ordering/card-step.test.tsx`: abre a câmera traseira, número digitado, lista das comandas da mesa, recusa com a mensagem e o carrinho intacto; `table-screen.test.tsx` ganha casos só do modo Comanda (conferência "Mesa 12 · Comanda 045", aviso de conta nova da comanda); `table-grid.test.tsx` ("2 comandas · R$ 120,00")
- [X] T035 `card-step.tsx`, `table-screen.tsx`, `table-grid.tsx`, `table-orders.tsx` e ações (verde o T034)
- [X] T036 [teste] Origem nas telas: `kitchen-board`, `ready-list`, `tab-detail`, consulta de Pedidos e Lançamentos do estoque mostram "Mesa 12 · Comanda 045" / "Comanda 045 · celular"; o modo mesa continua igual
- [X] T037 Origem nas telas e nos repositórios (verde o T036)

## Fase 7: US4 — Caixa recebe pela comanda (P1)

- [X] T038 [teste] `tests/integration/comandas/caixa.test.ts`: `openCardTab` por leitura e por número (conta aberta, "sem consumo", inválida, outro restaurante); uma consulta coberta por índice (`indexes.test.ts` e contagem de idas); `listOpenTabs` com comanda, mesas e celular; `closeTab` libera a comanda (o fim dos acessos do celular dela fica no T046, com o acesso pela comanda); pedido no instante do fechamento; `reopenTab` com `CARD_HAS_OPEN_TAB`; `listTabs` filtra por comanda; Vendas por comanda; fechar caixa conta comandas; SC-003 (total do turno = soma das comandas fechadas)
- [X] T039 `src/application/billing/tabs.ts`, `cash/closing.ts`, `cash/sales.ts` e repositórios (verde o T038)
- [X] T040 [teste] Componentes do caixa: `card-scan-field` (leitor USB com Enter, número, câmera, mensagens), `open-tabs` (comanda, mesas, celular, busca), `tabs-report` (filtro e coluna Comanda), `close-result` (comandas), `tab-detail` e `tab-print` ("Comanda 045")
- [X] T041 Componentes, ações e páginas do Caixa, Contas fechadas, Vendas e Fechar caixa (verde o T040)

**Ponto de controle (MVP P1)**: modo, cadastro, garçom e caixa funcionando de ponta a ponta.

## Fase 8: US5 — Tablet com a comanda (P2)

- [X] T042 [teste] `tests/integration/comandas/tablet.test.ts`: `peekTabletCard` (só tablet ligado, modo Comanda; recusas); `submitOrder` do tablet com `cardCode` (pedido `TABLET` com mesa e comanda; `TAB_MODE_CHANGED` sem código, research R4; mesmo envio não duplica, e com outra comanda `REQUEST_REUSED`); `listTabletCardOrders` (só a conta aberta da comanda); fechar a comanda não muda a conta do tablet
- [X] T043 `submit-order.ts`, `menu.ts`, `menu-access.ts` e ações do tablet (verde o T042)
- [X] T044 [teste] `src/components/ordering/tablet-card-step.test.tsx` (câmera frontal, "Enviar para a Comanda 045?", 60 s volta ao carrinho, câmera negada, sem número digitado) e `cart.test.tsx`/`tablet-shell.test.tsx` só com casos novos do modo Comanda; "Pedidos enviados" pela leitura
- [X] T045 `tablet-card-step.tsx`, `cart.tsx`, `cart-panel.tsx`, `menu-app.tsx`, `tablet-shell.tsx` (verde o T044)

## Fase 9: US6 — Celular pelo QR code da comanda (P3)

- [X] T046 [teste] `tests/integration/comandas/public-route.test.ts`: `/c/{código}` → `/cardapio/comanda/{código}`; `openCardAccess` (inválida, modo mesa, inativa, chave desligada, `RESCAN`); QR da mesa no modo Comanda; `getMenu` com "Comanda 045"; `submitOrder` sem mesa; 10 pedidos por acesso; fechar a comanda encerra o acesso (`CARD_TAB_CLOSED`); troca de QR code encerra (`CARD_ROTATED`)
- [X] T047 Rotas `app/c/[code]/route.ts`, `app/(cardapio)/cardapio/comanda/[code]/route.ts`, `openCardAccess`, `getMenu`, `submitOrder`, `menu-app.tsx` (verde o T046)

## Fase 10: Ponta a ponta, telas, desempenho e docs

- [X] T048 [teste] `tests/e2e/comandas.spec.ts` (projeto `chromium`, um Chromium por câmera, research R14): SC-001 — quatro comandas na Mesa 12 pelos três canais (garçom com câmera, garçom com número, tablet com câmera, celular), cozinha entrega, caixa lê cada uma e recebe em formas e momentos diferentes; cada conta só com os próprios pedidos; axe nas telas novas
- [X] T049 Seed do e2e com as Comandas 045 a 048 e os códigos dos cartões (`seedMenu(..., "comandas")`); o vídeo de cada câmera sai do código (verde o T048)
- [X] T050 [teste] `tests/screens/comandas.spec.ts`: Comandas, folha, etapa da comanda do garçom, tablet e caixa nos tamanhos de uso (mais a Cozinha com o pedido da comanda e o celular pela comanda); entra na parte `operacoes`
- [X] T051 Ajustes de layout que os testes de tela pedirem (verde o T050): botões e campos de 44 px na tela Comandas e na folha
- [X] T052 Medir depois (`scripts/perf/comandas.mjs` prepara os dois restaurantes; `card-read.mjs` mede a leitura no caixa): `statements.mjs` (SC-005), `latency-proxy.mjs` a 5 ms na leitura do caixa (SC-002), `js-weight.mjs` (SC-006); números em `research.md` e `docs/sistema/04-desempenho.md`
- [X] T053 Docs: `docs/produto/pedidos/10-comandas.md` (novo); 00, 01, 02, 03, 05, 07, 08 e 09; `docs/produto/estoque/09-controles-e-permissoes.md`; `docs/sistema/glossario.md`, `pedidos/01-modelo-de-dados.md`, `02-regras.md`, `03-rota-publica.md`, `04-plano-de-testes.md`, `05-testes-de-tela.md`; ADR `0007-qr-code-da-comanda.md`
- [X] T054 Checagens de `docs/sistema/06-ci-cd.md`: formato, lint e tipos locais; unidade, integração, portões, mutação, e2e e telas no CI do GitHub (decisão do dono para as rodadas longas); e o PR com a descrição pedida na seção 5
