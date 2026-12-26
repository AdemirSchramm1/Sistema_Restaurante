# Plano técnico: 021 — Comanda individual

**Branch**: `claude/project-thread-r1ybe8` | **Data**: 2026-12-03 | **Spec**: [spec.md](spec.md)

## Resumo

O restaurante escolhe o **modo de conta**: "Conta por mesa" (como hoje) ou "Comanda" (padrão do restaurante novo desde a revisão de
2026-12-04). No
modo Comanda, a conta da 011 passa a ter como dono a **comanda** em vez da mesa, e os três canais
(garçom, tablet, celular) lançam o pedido nela. Pagamentos, turno do caixa, relatórios, cozinha e
garçom são os mesmos, porque tudo continua pendurado em `table_tabs.id`.

A comanda é uma tabela nova (`tab_cards`) com número e QR code. `table_tabs`, `orders` e
`menu_accesses` ganham `card_id` e passam a aceitar `table_id` nulo, com checks que dizem
exatamente quando. Um único parcial novo garante uma conta aberta por comanda, do mesmo jeito que o
da mesa. A leitura de QR code é um componente só, carregado sob demanda, que usa `BarcodeDetector` e
cai para o **jsQR** onde ele não existe.

## Contexto técnico

| Item | Valor |
|---|---|
| Linguagem / framework | TypeScript `strict`, Next.js 16.4.6 (App Router), React 19.3, Tailwind 4 |
| Dependência nova | `jsqr` 1.4.0 (Apache-2.0, ~46 KB gzip minificado), só com `import()` ([R6](research.md#r6-biblioteca-de-leitura-de-qr-code)) |
| Banco | PostgreSQL 17; migração `0018_tab_cards` |
| Testes | Vitest (unidade, componentes, integração com PostgreSQL em container), Playwright (e2e com câmera falsa do Chromium, telas em Chromium e WebKit) |
| Plataforma | Vercel; garçom no celular, tablet Android ou iPad, caixa no computador com leitor USB opcional |
| Desempenho | Leitura no caixa: 1 transação, 1 consulta, < 1 s a 5 ms (SC-002); Caixa, Lançar pedido, Cozinha, Garçom sem idas a mais (SC-005); JS inicial igual (SC-006) |
| Restrições | Dinheiro em decimal exato; pedido e movimentação só inserção; uma conta aberta por comanda pelo banco; o código do QR code fora da auditoria; nada cruza restaurantes |
| Escala | Até 9999 comandas por restaurante; centenas em uso ao mesmo tempo |

Sem pontos em aberto: o dono aprovou o código em texto em 2026-12-03 ([R3](research.md#r3-código-do-qr-code-da-comanda),
clarify Q3). As demais escolhas estão em [research.md](research.md).

## Constituição

| Princípio | Como a 021 cumpre |
|---|---|
| I. Testes primeiro | Cada tarefa de código vem depois do teste vermelho (`test(021): …` antes de `feat(021)`). Testes nomeados pelos FR e casos-limite: conta única sob concorrência, pedido no instante do fechamento, acesso encerrado ao fechar, troca de modo × pedido, RLS. Novo portão `test:comandas` |
| II. Domínio puro | `src/domain/ordering/tab-card.ts` (código lido, número, faixa), `tab-mode.ts` (o que cada canal faz em cada modo), `order-origin.ts` (texto "Mesa 12 · tablet · Comanda 045"); relógio e ids por parâmetro |
| III. Livro imutável | Pedido continua só inserção; os gatilhos de `orders`, `table_tabs` e `menu_accesses` passam a proteger `card_id`. Comanda não é apagada (inativa). Nada de estoque muda |
| IV. Precisão | Totais da comanda pelas mesmas funções `Decimal` da 011 (`tabTotals`); soma por mesa no Lançar pedido também em `Decimal` |
| V. Rastreabilidade | Auditoria de criar, trocar QR code, inativar, reativar e trocar o modo, sem o código; histórico da conta diz de onde veio o primeiro pedido; RLS em `tab_cards`; rota pública só por função `SECURITY DEFINER` estreita |
| VI. Docs vivas | No mesmo PR: `docs/produto/pedidos/10-comandas.md` (novo), 01, 02, 03, 05, 07, 08, 09, `docs/produto/estoque/09-controles-e-permissoes.md`, `docs/sistema/glossario.md`, `pedidos/01-modelo-de-dados.md`, `02-regras.md`, `03-rota-publica.md`, `04-plano-de-testes.md`, `04-desempenho.md`, `05-testes-de-tela.md`, `06-ci-cd.md` (portão novo), ADR 0007 (QR code da comanda) |
| VII. Simplicidade | Nenhuma tabela de conta nova (R1); comanda no celular é um acesso `QR` comum; sem tempo real; uma dependência leve e carregada sob demanda |

Sem violação; a tabela de complexidade fica vazia.

## Modelo de dados

Detalhe em [data-model.md](data-model.md).

```text
tab_cards        nova: number (1..9999, único no restaurante), qr_token (texto, único), qr_rotated_at, active
restaurants      + tab_mode (TABLE | CARD, padrão CARD desde a 0019; era TABLE)
table_tabs       table_id nulo; + card_id; check exatamente um dono;
                 único (restaurant_id, card_id) where status = 'OPEN'   (o da mesa não muda)
orders           table_id nulo; + card_id; check: mesa, ou comanda com source = 'QR'
menu_accesses    table_id nulo; + card_id; QR: mesa ou comanda; TABLET: só mesa
menu_access_end_reason + MODE_CHANGED, CARD_ROTATED
função pública   app_tab_card_by_qr_token
```

**Por que estender `table_tabs`** (pedido do dono: comparar e escolher pelo menor impacto em
pagamentos, `cash_session_id`, relatórios e testes da 011 e da 014): pagamentos, remoções,
histórico, turno e as somas de Vendas, Turnos e Fechar caixa todos apontam para `table_tabs.id`.
Estendendo, nada disso muda; os testes da 011 e da 014 continuam criando contas de mesa e passam sem
edição. Uma tabela nova obrigaria a duplicar ou ramificar as três tabelas filhas, o turno e cada
soma. Comparação completa em [R1](research.md#r1-conta-da-comanda-estender-table_tabs-ou-criar-uma-tabela-nova).

## Leitura de QR code

- **Biblioteca**: `BarcodeDetector` nativo quando o navegador tem `qr_code` (Chrome e Edge no
  Android e no computador); senão **jsQR** 1.4.0 (iPad, iPhone, Firefox). Escolhido pelo tamanho
  (~46 KB contra ~410 KB do ponyfill WASM mantido) e por não precisar de WASM nem de arquivo de CDN;
  o risco de manutenção (sem lançamento desde 2021) fica atrás de uma função `decodeFrame`, que troca
  pelo `barcode-detector` mudando um arquivo ([R6](research.md#r6-biblioteca-de-leitura-de-qr-code)).
- **Componente**: `src/components/qr-reader/` (câmera, quadro a cada ~150 ms, erros com mensagem),
  carregado por `import()` só quando a etapa de leitura abre ([R7](research.md#r7-componente-de-leitura)).
- **Código lido**: `cardCodeFromScan` (domínio puro) aceita `/c/{código}` de qualquer host ou o
  código sozinho; o servidor confere o restaurante e se a comanda está ativa.
- **Caixa**: campo com foco para o leitor USB (texto + Enter), botão Câmera e número.

## Casos de uso

Contrato em [contracts/use-cases.md](contracts/use-cases.md).

- Novos: `getTabMode`, `setTabMode`; `listCards`, `createCards`, `rotateCardQr`, `setCardActive`,
  `cardQrCodes` (imprimir e baixar); `openCardAccess` (rota `/c/{código}`); `peekCard` (tablet e
  garçom: "Comanda 045" antes de confirmar); `openCardTab` (caixa: leitura ou número);
  `listCardOrders` (tablet, "Pedidos enviados").
- Mudam: `saveOrder` (dono da conta), `placeStaffOrder` (comanda), `submitOrder` (comanda no
  tablet; acesso da comanda), `openMenuAccess` (QR da mesa no modo Comanda), `listTablesForStaff`
  e `listTableOrders` (comandas da mesa), `closeTab` (encerra acessos da comanda), `reopenTab`
  (`CARD_HAS_OPEN_TAB`), `listOpenTabs`, `listTabs` e Vendas (filtro e coluna comanda), Fechar caixa
  (aviso em comandas), cozinha, garçom e consulta (texto da origem).

## Estrutura

```text
src/domain/ordering/            tab-card.ts, tab-mode.ts, order-origin.ts, *.test.ts
src/domain/access/              permissions.ts (+ card.manage, tab.mode)
src/application/ordering/       tab-cards.ts (novo), tab-mode.ts (novo), save-order.ts,
                                staff-orders.ts, submit-order.ts, menu-access.ts, ports.ts
src/application/billing/        tabs.ts (dono da conta, openCardTab), ports.ts
src/infra/db/                   schema/ordering.ts (tab_cards), schema/billing.ts,
                                migrations/0018_tab_cards.sql, public-ordering.ts,
                                repositories/ordering-repository.ts, billing-repository.ts,
                                tab-card-repository.ts (novo), sales-repository.ts
src/actions/                    tab-cards.ts (novo), _card-scan.ts (rota pública), billing.ts,
                                staff-orders.ts, menu.ts
src/components/qr-reader/       qr-reader.tsx, load.ts, decode-frame.ts, *.test.tsx
src/components/tab-cards/       cards-page.tsx, create-range.tsx, card-row.tsx, mode-switch.tsx
src/components/staff-ordering/  card-step.tsx (ler, número, lista), confirm.tsx
src/components/ordering/        tablet-card-step.tsx, tablet-sent-orders.tsx
src/components/billing/         card-scan-field.tsx, open-tabs-list.tsx (comandas)
app/c/[code]/route.ts           → /cardapio/comanda/{code}
app/(cardapio)/cardapio/comanda/[code]/route.ts
app/(app)/pedidos/comandas/     page.tsx, imprimir/page.tsx
tests/integration/comandas/     schema, conta única (corrida), envio × fechamento, troca de modo ×
                                pedido, acessos encerrados, RLS, auditoria sem código, contagem de
                                consultas da leitura no caixa
tests/e2e/                      comandas.spec.ts (SC-001: 4 comandas, 3 canais, câmera e número,
                                pagamentos separados); um Chromium por câmera (research R14)
tests/support/qr-video.ts       vídeo .y4m do QR code para a câmera falsa
tests/screens/                  comandas.spec.ts (cadastro, folha, garçom, tablet, caixa)
```

## CI (`docs/sistema/06-ci-cd.md`)

- Script `test:comandas` (`vitest run --mode comandas --coverage tab-card tab-mode order-origin
  comandas qr-reader`) com portão de cobertura 100% como os outros, como parte nova `comandas` da
  matriz `integracao`.
- E2E da câmera no projeto comum `chromium` do job `e2e`, com um Chromium por câmera aberto pelo
  próprio teste (research R14); se passar de ~5 min, vira parte própria da matriz.
- Telas novas na parte `operacoes` de `telas`.

## Ordem de entrega (vira `tasks.md`)

1. **Base**: permissões, domínio (`tab-card`, `tab-mode`, `order-origin`), migração e repositórios,
   com testes de integração de schema, corrida e RLS. Medir `statements.mjs` antes.
2. **P1**: US1 modo → US2 cadastro e impressão → componente de leitura → US3 garçom → US4 caixa
   (lista, leitura, conta, fechar, Contas fechadas, Vendas, Fechar caixa). Já usável sozinho.
3. **P2**: US5 tablet.
4. **P3**: US6 celular (`/c/{código}`).
5. Docs, e2e dos três canais (SC-001), telas, medição depois (SC-002, SC-005, SC-006).

Tudo num PR só.

## Riscos

- **Regressão no modo "Conta por mesa"**: `table_id` nulo muda tipos em várias telas. Mitigação: os
  testes de 009 a 020 rodam sem mudar asserção por causa da comanda (exceções na FR-002 da spec); os
  tipos usam união (`{ kind: "TABLE" } | { kind: "CARD" }`) para o compilador apontar cada lugar.
- **Câmera em produção**: exige HTTPS e permissão. iPad com Safari pede permissão a cada carga da
  página em alguns casos; a mensagem do tablet orienta chamar um garçom. Conferir num iPad real
  antes de liberar o modo para clientes.
- **jsQR parado desde 2021**: risco aceito pelo tamanho; troca isolada em um arquivo.
- **Código do QR code em texto** (R3): aprovado pelo dono em 2026-12-03.
- **E2E com câmera falsa** só no Chromium; o WebKit cobre o caminho do jsQR por teste de componente.
