# Pesquisa: 021 — Comanda individual

Decisões técnicas do [plano](plan.md). Cada uma com a escolha, o porquê e as alternativas.

## R1. Conta da comanda: estender `table_tabs` ou criar uma tabela nova

**Escolha**: estender `table_tabs`. A conta passa a ter como dono a mesa **ou** a comanda:
`table_id` fica nulo na conta da comanda, entra `card_id`, e o check `table_tabs_one_owner` exige
exatamente um (`num_nonnulls(table_id, card_id) = 1`). O índice `table_tabs_one_open
(restaurant_id, table_id) where status = 'OPEN'` continua como está (na conta da comanda o
`table_id` é nulo, e nulo não repete no índice único); entra `table_tabs_one_open_card
(restaurant_id, card_id) where status = 'OPEN' and card_id is not null`. O `card_id is not null` deixa
o índice só com as contas de comanda: com `where status = 'OPEN'` apenas, ele também servia para "as
contas abertas do restaurante", o PostgreSQL passou a escolhê-lo nessa consulta, a ordem das linhas
mudou e o dia sorteado de `cash/reconciliation-random.test.ts` (semente 3) ficou sem cancelamento.
No modo mesa, nenhuma consulta ganha índice novo para escolher.

**Por quê** (o critério do dono: menor impacto em pagamentos, `cash_session_id`, relatórios e
testes da 011 e da 014):

| Ponto | Estender `table_tabs` | Tabela nova `card_tabs` |
|---|---|---|
| `tab_payments`, `tab_payment_removals`, `tab_events` (chave `tab_id` → `table_tabs`) | Nada muda | Cada uma precisaria de uma segunda chave (`card_tab_id`) com check de exatamente um, ou ser duplicada |
| `cash_session_id` (turno) em pagamento, remoção e conta | Nada muda | Duplicar a coluna e os gatilhos `app_cash_session_must_be_open` |
| Vendas, Turnos, Fechar caixa (somam `tab_payments` por `cash_session_id`) | Nada muda: as somas não olham o dono da conta | Toda soma vira `union` de duas tabelas |
| `orders.tab_id` | Nada muda | Segunda chave no pedido |
| Casos de uso da 011 (pagar, tirar, taxa, fechar, reabrir, imprimir) | Os mesmos, recebendo o dono da conta (mesa ou comanda) | Cópia de cada caso de uso ou abstração nova sobre as duas tabelas |
| Testes da 011 e da 014 | Passam sem edição (só criam contas de mesa) | Passam, mas o código que eles exercitam ganha ramos |
| O que muda | `table_id` aceita nulo; 2 junções `inner` viram `left`; `TabRecord` ganha o dono; gatilho `app_tab_fixed` protege também `card_id` | — |

A troca de `table_id` para nulo só vale para linhas novas: a migração não toca linha nenhuma e o
check novo é verdadeiro para todas as contas de hoje (todas têm mesa).

**Alternativa recusada**: tabela nova (acima). Também recusado: `owner_kind` + `owner_id` sem chave
estrangeira (perde a integridade que o banco dá hoje).

## R2. Comanda no pedido e no acesso

- `orders` ganha `card_id` (chave para `tab_cards`), igual ao `card_id` da conta, gravado no envio
  e protegido pelo gatilho `orders_status_only` (não muda depois). `orders.table_id` aceita nulo; o
  check `orders_owner_shape` exige `table_id is not null or (card_id is not null and source = 'QR')`:
  só o pedido do celular pela comanda fica sem mesa. Guardar a comanda no pedido evita uma junção
  pela conta em toda tela que mostra "Comanda 045" (cozinha, garçom, consulta) e permite o check.
- `menu_accesses.table_id` aceita nulo e ganha `card_id`. Check novo `menu_accesses_owner`:
  `(kind = 'QR' and num_nonnulls(table_id, card_id) = 1) or (kind = 'TABLET' and table_id is not
  null and card_id is null)`. O check `menu_accesses_expiry_by_kind` não muda: o acesso pela comanda
  é um acesso `QR` comum (20 minutos). O gatilho `menu_accesses_frozen` passa a proteger `card_id`.
- Índice `menu_accesses_card (restaurant_id, card_id, expires_at) where card_id is not null`: fechar
  a conta da comanda encerra os acessos abertos dela, como `menu_accesses_table` faz para a mesa.
- `menu_access_end_reason` ganha `MODE_CHANGED` (troca do modo, clarify Q4) e `CARD_ROTATED`
  (**Trocar QR code** da comanda encerra os acessos abertos com o cartão antigo; decisão 2 do dono).

## R3. Código do QR code da comanda

**Escolha**: `tab_cards.qr_token` em texto, 32 bytes aleatórios em base64url (43 caracteres), único
no banco, gerado por `deps.tokens.create()` como o da mesa. `qr_rotated_at` guarda a hora; a
auditoria grava só a hora.

**Por quê**: o pedido do dono diz "hash do código do QR (mesmo padrão dos tokens existentes)". Os
tokens existentes têm dois padrões:

| Token | Como fica no banco | Motivo |
|---|---|---|
| `menu_accesses.token_hash` (cookie do celular) | SHA-256 | Ninguém precisa ver de novo |
| `dining_tables.qr_token` (QR code impresso da mesa) | Texto | O gerente reimprime a qualquer hora (ADR 0005) |
| `dining_tables.tablet_token` (link do tablet) | Texto | O gerente copia o link |

O código da comanda é impresso no cartão, e a spec pede **Imprimir** e **Baixar imagem** a qualquer
hora (cartão perdido, folha nova). Com só o hash, o sistema não consegue redesenhar o QR code: cada
reimpressão teria de trocar o código, e os cartões já impressos parariam de funcionar. Por isso o
padrão que serve é o do QR code da mesa. A proteção que o hash daria (um vazamento do banco
revelar os códigos) não se aplica de forma diferente da mesa: quem lê o banco já lê os QR codes das
mesas. O código nunca vai para auditoria, log nem resposta de outra tela.

**Alternativa** (se o dono preferir o hash): guardar `qr_token_hash` (SHA-256) e mostrar o código só
na criação e na troca; **Imprimir** passa a existir só logo depois de criar ou trocar. Recusada pela
perda da reimpressão. Outra alternativa, derivar o código de um segredo do servidor (HMAC do id),
foi recusada: girar o segredo invalida todos os cartões e é mais uma chave para guardar.

**Aprovado pelo dono em 2026-12-03** ("Aprovo, código em texto"; clarify Q3).

## R4. Modo de conta e corrida com o pedido

- `restaurants.tab_mode` (enum `tab_mode`: `TABLE`, `CARD`), `not null default 'TABLE'`. **Revisto
  em 2026-12-04**: o padrão passou a `'CARD'` (migração `0019_card_mode_default`), por decisão do dono.
- O pedido lê o modo **na mesma consulta** que já lê a taxa de serviço (`billingSettings.forOrder()`),
  agora com `for key share` na linha do restaurante: nenhuma ida a mais.
- A troca faz `select … for update` na linha do restaurante, conta as contas abertas, grava o modo
  e encerra os acessos `QR` abertos (`MODE_CHANGED`), numa transação. Como o pedido segura a linha
  em `for key share` até o fim, a troca espera o pedido terminar e então vê a conta aberta (recusa), ou
  o pedido espera a troca e lê o modo novo (segue a regra nova). Teste de integração com as duas
  ordens.
- Por que não só checar no gatilho da conta: o gatilho também precisaria travar o restaurante; o
  `for key share` no caminho que já existe é o mesmo efeito sem lógica escondida no banco.
- Pedido que não cabe no modo (tela aberta antes da troca: garçom ou tablet sem comanda no modo
  Comanda, ou com comanda no modo mesa) é recusado com `TAB_MODE_CHANGED` ("O restaurante trocou o
  modo de conta. Atualize a tela e envie de novo."), sem gravar nada. O carimbo do Lançar pedido e do
  Caixa inclui o modo, então as telas abertas se atualizam sozinhas depois da troca.

## R5. Abrir a conta da comanda sob concorrência

Igual à mesa (011): `insert … on conflict (restaurant_id, card_id) where status = 'OPEN' do update
set version = version + 1 returning id`. Dois primeiros pedidos ao mesmo tempo abrem uma conta só;
pedido no instante do fechamento entra na conta antes (o fechamento vê a versão mudada e recusa com
"A conta mudou. Confira de novo.") ou abre a conta nova. `TabRepo.openForOrder` recebe o dono
(`{ tableId } | { cardId }`). Testes: os de `tab-open.test.ts` repetidos para a comanda.

## R6. Biblioteca de leitura de QR code

Pedido: `BarcodeDetector` quando o navegador tem e uma biblioteca leve quando não tem (o Safari do
iPad não tem), escolhida pelo tamanho e pela manutenção. Medido em 2026-12-03 com `npm pack`:

| Biblioteca | Versão / último lançamento | Tamanho baixado (gzip) | Como roda | Manutenção |
|---|---|---|---|---|
| **jsQR** | 1.4.0 / abr. 2021 | ~46 KB minificado (esbuild) | JavaScript puro, sem dependências | Parada desde 2021; só QR code, formato estável |
| qr-scanner (Nimiq) | 1.4.2 / nov. 2022 | ~10 KB do worker + ~5 KB | Worker com cópia do jsQR; usa `BarcodeDetector` quando há | Parada desde 2022; controla a câmera do jeito dela |
| barcode-detector (ponyfill) | 3.2.5 / nov. 2026 | ~410 KB (WASM `zxing_reader`) + JS | WebAssembly do ZXing-C++; mesma API do `BarcodeDetector` | Ativa |
| zxing-wasm | 3.1.8 / nov. 2026 | ~410 KB (reader) | WebAssembly | Ativa (base do ponyfill) |
| @zxing/browser | 0.2.1 | maior (5,8 MB desempacotado) | JavaScript | Em modo de manutenção |

**Escolha: jsQR**, carregado com `import()` só quando o navegador não tem `BarcodeDetector` com
`qr_code`, e só na etapa de leitura. É cerca de 9 vezes menor que a alternativa mantida, não pede
WASM nem arquivo servido de CDN (o `barcode-detector` busca o `.wasm` no jsDelivr por padrão, o que
pediria hospedar o arquivo e liberar `wasm-unsafe-eval`), e o QR code do cartão é grande, de alto
contraste e lido de perto, o caso fácil em que o jsQR acerta. O risco de manutenção fica contido:
a decodificação mora atrás de uma interface de uma função (`decodeFrame(imageData) → string | null`),
e trocar pelo `barcode-detector` é mudar um arquivo. Licença Apache-2.0 (compatível).

**Alternativa recomendada se o dono preferir manutenção ativa a tamanho**: `barcode-detector`
(ponyfill), com o `.wasm` servido do próprio app. Fica atrás da mesma interface.

## R7. Componente de leitura

- `src/components/qr-reader/qr-reader.tsx` (cliente): pede a câmera com `getUserMedia({ video: {
  facingMode } })` (`environment` no garçom e no caixa, `user` no tablet), mostra o vídeo e lê um
  quadro a cada ~150 ms; para a câmera ao desmontar, ao ler e quando a aba some.
- `src/components/qr-reader/load.ts`: `BarcodeDetector` se `getSupportedFormats()` tem `qr_code`;
  senão `import("jsqr")`. As telas carregam o componente com `import()` (React `lazy`) só quando a
  etapa de leitura abre: o JS inicial não muda (`scripts/perf/js-weight.mjs` antes e depois).
- Erros com mensagem: permissão negada (`NotAllowedError`), sem câmera (`NotFoundError`,
  `OverconstrainedError`), sem HTTPS (`navigator.mediaDevices` ausente), câmera ocupada
  (`NotReadableError`) e decodificador com erro em todos os quadros por 3 s (20 seguidos). Um erro
  solto num quadro só pula para o próximo (validação da 021, achado 10).
- `src/domain/ordering/tab-card.ts` (puro): `cardCodeFromScan(text)` aceita o endereço `/c/{código}`
  de qualquer host ou o código sozinho (o que o leitor USB digita) e recusa o resto ("Este QR code
  não é de uma comanda."); `formatCardNumber(45) → "045"`; `parseCardNumber("045") → 45`; faixa de
  criação (1 a 9999, até 500). O servidor sempre confere que a comanda é do restaurante e está ativa.
- Leitor USB no caixa: campo `input` com foco que, no Enter, manda o texto para o mesmo
  `cardCodeFromScan`. ~~Nada de escutar teclado na página inteira.~~
- **Revisto em 2026-12-04** (validação da 021, achado 1): só o campo não bastava. Depois de um clique
  fora dele a leitura se perdia, e na conta da comanda o leitor escrevia o endereço dentro do Valor
  do pagamento. Agora `useCardScanner` (`src/components/billing/card-scanner.tsx`) ouve o teclado na
  página do Caixa e da conta da comanda e reconhece a rajada do leitor (`scan-burst.ts`: no máximo
  50 ms entre as teclas, 20 caracteres ou mais, terminando em Enter, com o endereço do cartão). Uma
  pessoa digitando não chega perto desse ritmo. Na leitura, o Enter não envia o formulário do foco,
  o campo volta ao valor de antes da rajada e a conta da comanda abre. O campo Ler comanda continua
  cuidando das próprias leituras.

## R8. Rota pública da comanda

- `/c/{código}` redireciona (307) para `/cardapio/comanda/{código}`, como `/m/{token}` →
  `/cardapio/qr/{token}` (ADR 0005: o cookie só vai para `/cardapio`, e a rota precisa dele para
  encerrar o acesso anterior).
- Função `app_tab_card_by_qr_token(p_token)` `SECURITY DEFINER` devolve só `restaurant_id`, `card_id`,
  `active`, como `app_table_by_qr_token`. `EXECUTE` só para `app_user`. Porta `GlobalLookups.cardByQrToken`.
- `openMenuAccess` ganha o dono do acesso; a ordem das conferências: código → modo do restaurante
  (`CARD`, senão "O restaurante não usa comandas agora.") → comanda ativa → chave do QR code → encerra
  o acesso anterior → abre o acesso de 20 minutos com `card_id`.
- QR code da mesa no modo Comanda: `openMenuAccess` da mesa responde `CARD_MODE` ("Use o QR code da
  sua comanda para pedir.") sem abrir acesso.

## R9. Tablet com comanda

O tablet continua com o acesso `TABLET` da mesa. No modo Comanda, o envio (`submitOrder`) recebe o
código lido; o servidor, dentro da transação do restaurante do tablet, acha a comanda pelo código
(`select` por `qr_token` com RLS: comanda de outro restaurante não aparece → "Comanda inválida"),
confere ativa e grava o pedido com `source = 'TABLET'`, `table_id` do tablet e `card_id`. Um passo
`peekCard` (só leitura, uma transação) devolve "Comanda 045" para a pergunta "Enviar para a Comanda
045?" antes do envio. "Pedidos enviados" no modo Comanda é a mesma leitura + a lista da conta
aberta da comanda.

## R10. Garçom com comanda

`placeStaffOrder` recebe `card` = `{ code }` ou `{ number }`. A tela da comanda lista as "comandas
abertas com pedido nesta mesa" a partir da consulta única das contas abertas que a 020 já faz
(`readOpenTabs`), que passa a trazer `table_id` de cada pedido: nenhuma consulta nova. O
`previousTabClosed` da 015 compara a conta vista com a conta do pedido, como hoje.

## R11. Caixa com comanda

- Leitura → `openCardTab(code | number)`: uma transação com **uma** consulta: a de
  `readOpenTabs` com `where t.card_id = (select id from tab_cards where qr_token = $1)` (ou
  `number = $1`). Índices: `tab_cards_qr_token` (único) e `tab_cards_number` (único com o
  restaurante), e `table_tabs_one_open_card` para a conta aberta. Sem conta: a mesma consulta diz se
  a comanda existe ("Comanda 045 sem consumo.") ou não ("Comanda inválida."). Entra em
  `tests/integration/performance/indexes.test.ts` e num teste que conta as consultas (3 idas: begin
  + set_config, a consulta, commit).
- A conta aberta e a fechada usam a página `caixa/[id]` de hoje (o id é o da conta).
- Lista do Caixa: a mesma consulta única de hoje, com o dono e as mesas dos pedidos.

## R12. Permissões

- `card.manage` (novo): criar, imprimir, trocar QR code, inativar e reativar comandas. Só o gerente.
- `tab.mode` (novo): trocar o modo de conta. Só o gerente.
- Lançar pedido na comanda: `order.place`. Ler a comanda no caixa e receber: `tab.read` e `tab.pay`
  (011). O garçom vê a conta da comanda como vê a da mesa (`tab.read`).

## R13. Auditoria

Entidades `TAB_CARD` e `RESTAURANT` (modo): criar (`CREATE` com a faixa e os números criados),
trocar QR code (só `qrRotatedAt`), inativar, reativar, trocar o modo (`tabMode: [de, para]`). Um
teste varre o `audit_log` atrás de qualquer `qr_token` de comanda.

## R14. Testes da câmera no Playwright

O Chromium aceita `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream
--use-file-for-fake-video-capture=<arquivo.y4m>`. O `.y4m` é gerado por `qrVideo(texto)` em
`tests/support/qr-video.ts`, em Node puro (cabeçalho Y4M + quadros YUV 4:2:0 desenhados a partir da
matriz do `qrcode`), sem ffmpeg. O vídeo de um navegador é escolhido quando ele abre e o SC-001 lê
comandas diferentes (garçom 045, tablet 046, caixa 046), então o e2e abre um Chromium por câmera,
cada um com o vídeo do endereço `/c/{código}` do cartão, e o código vem do seed (`seedMenu(...,
"comandas")`), não fixo. Tudo roda no projeto comum `chromium` (`pnpm test:e2e`): não há projeto
`chromium-camera`. O caminho do número digitado está no mesmo roteiro (garçom digita 48; caixa digita
47 e 50). O WebKit (iPad) não tem câmera falsa: o caminho do jsQR é coberto por teste de componente
que decodifica um quadro gerado do QR code.

## R15. Medição de desempenho

`scripts/perf/statements.mjs` antes e depois (Caixa, Lançar pedido, mesa do Lançar pedido, Cozinha,
Garçom) nos dois modos; `latency-proxy.mjs` a 5 ms para a leitura no caixa (SC-002);
`js-weight.mjs` para as telas com leitura (SC-006). Os números entram em `research.md` (seção
"Medição") e em `docs/sistema/04-desempenho.md`.

## Medição

Medido em 2026-12-03 na mesma máquina (4 núcleos; app de produção, banco do Docker e navegador
juntos). Antes: `main` em `22bb69f`. Depois: este ramo. `scripts/perf/comandas.mjs` prepara dois
restaurantes de exemplo (cenário `board` dos testes de tela), um na Conta por mesa e um no modo
Comanda, cada um com o caixa aberto e dois pedidos da Mesa 12 lançados pelo garçom (no modo
Comanda, nas Comandas 045 e 046), o primeiro pronto na Cozinha. A `main` lê o mesmo banco (a
migração da 021 só acrescenta colunas que ela não usa).

Consultas por carregamento (`statements.mjs`, 3 carregamentos de cada, sempre iguais), SC-005:

| Tela | `main`, Conta por mesa | Ramo, Conta por mesa | Ramo, Comanda |
|---|---|---|---|
| `/caixa` | 18 | 18 | 18 |
| `/pedidos/lancar` | 12 | 12 | 12 |
| `/pedidos/lancar/[mesa]` | 27 | 27 | 26 |
| `/pedidos/cozinha` | 13 | 13 | 13 |
| `/pedidos/garcom` | 9 | 9 | 9 |
| `/cardapio` (tablet da Mesa 12) | 20 | 20 | 18 |

Ler a comanda no caixa (`card-read.mjs`: o endereço do cartão e o Enter, como o leitor USB, até
"Comanda 045 · conta aberta" na tela), com o banco a 5 ms pelo `latency-proxy.mjs`, mediana de 10,
SC-002: **200 ms** (196 a 204) e **291 ms** com a CPU 4x mais lenta (233 a 329). Meta: menos de 1 s.

JS da carga inicial (`js-weight.mjs`, sem compressão / transferido), SC-006:

| Tela | `main` | Ramo |
|---|---|---|
| Mesa do Lançar pedido | 574 kB / 181 kB | 593 kB / 188 kB |
| `/caixa` | 557 kB | 580 kB |
| Tablet (`/cardapio`) | 576 kB / 183 kB | 582 kB / 186 kB |

O que cresce é a tela da comanda (a etapa do garçom, o Ler comanda do caixa, a etapa do tablet),
igual nos dois modos. O leitor (2,5 kB) e o jsQR (130 kB) não estão na carga inicial de nenhuma das
três telas: chegam só quando a câmera abre (`import()` em `lazy-qr-reader.tsx` e
`decode-frame.ts`). O caixa mostra só o JS sem compressão: as outras telas da mesma medição já
deixaram os arquivos em cache.

Fontes consultadas: [barcode-detector](https://npmjs.com/package/barcode-detector),
[zxing-wasm](https://npmjs.com/package/zxing-wasm),
[comparação de bibliotecas](https://github.com/TomasHubelbauer/js-qr-scanner-library-comparison),
[jsQR](https://best-of-web.builder.io/library/cozmo/jsQR), registro do npm (`npm view`, `npm pack`).
