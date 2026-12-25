# Desempenho

> Criado na spec 012; revisto na 020. Números e decisões em
> [specs/012-nova-cara-e-desempenho/research.md](../../specs/012-nova-cara-e-desempenho/research.md) e
> [specs/020-acelerar-telas-e-acoes/research.md](../../specs/020-acelerar-telas-e-acoes/research.md).

## O que pesa

Em produção o app vai rodar na Vercel e o banco no Neon. Cada ida e volta ao banco custa de 1 a
5 ms na mesma região, e mais de 100 ms em regiões diferentes (ainda sem deploy: a latência real é
premissa a conferir). Então **o tempo de uma tela é, quase todo, a profundidade: o número de idas
ao banco feitas em série** no caminho mais longo. Código mais esperto no servidor muda pouco;
consulta a menos no caminho mais longo muda muito. A profundidade se mede como (tempo a 20 ms −
tempo local) ÷ 20 e é o número principal de toda medição (abaixo). Antes de otimizar, meça.

## Regras do código

1. **Sessão e contexto uma vez por carregamento.** `currentSession()` e `currentContext()`
   (`src/actions/_session.ts`) usam o `cache()` do React: layouts e página do mesmo carregamento
   leem a sessão uma vez só. Chame `requireContext()` à vontade. A sessão e o usuário vêm numa
   consulta (`advanced.database.joins` do Better Auth com as relações do Drizzle em
   `schema/auth.ts`; `tests/integration/performance/session.test.ts`). A renovação da sessão (um
   `update sessions`) acontece uma vez por dia por sessão, fora da renderização: na chamada a
   `/api/auth/get-session` que o casco faz depois de abrir a tela, ou numa Server Action
   (`tests/integration/access/session-renewal.test.ts`, ADR 0003).
2. **Contexto numa consulta.** `app_membership_for_user` devolve restaurante, situação do membro e
   papéis de uma vez (`tests/integration/access/context.test.ts`).
3. **Uma transação por caso de uso, e o mínimo de consultas em série dentro dela.** O casco
   (`getShellInfo`) lê nome, Repor, saldo negativo, semanas sem revisão e o modo Comanda sem
   comandas numa consulta só
   (`ShellRepo`, `tests/integration/performance/shell.test.ts`). A transação do restaurante manda
   `begin` e o `set_config` do RLS numa ida (`withTenantTx`, ADR 0004): uma leitura = 3 idas
   (`tenant-tx.test.ts`). Leitura de lista com filhos usa subconsulta com `json_agg` em vez de uma
   consulta por tabela filha: pedidos com linhas, adicionais e retiradas em 2 consultas
   (`order-load.test.ts`); contas abertas com pedidos e pagamentos em 1 (`open-tabs.test.ts`).
4. **Leituras independentes em paralelo.** Na página, use `Promise.all` para casos de uso que não
   dependem um do outro (caixa: contas e taxa; cardápio: pratos e pedidos da mesa; detalhe do item:
   árvore, histórico, lançamentos, fornecedores…). Primeiro o que decide o 404, depois o resto junto.
5. **Gravar em lote.** O envio do pedido grava linhas, adicionais e retiradas com um `insert` cada,
   qualquer que seja o tamanho do pedido (`tests/integration/performance/submit-order.test.ts` conta
   as consultas). A baixa do estoque no "Começar preparo" e o estorno no cancelamento também (020):
   `lockItems` trava todos os itens por id, e lançamentos, saldos, unidades e auditoria saem com uma
   consulta cada (`order-sale.test.ts`: 1 e 5 itens, mesmo número de consultas).
6. **Junção em memória por mapa.** Para juntar listas (linhas por pedido, subgrupos por grupo…), use
   `groupBy` (`src/domain/shared/collections.ts`), nunca `filter` dentro de `map`.
7. **Toda consulta de tela usa índice.** `tests/integration/performance/indexes.test.ts` roda as
   consultas das telas com `enable_seqscan = off` e `auto_explain`, e falha se aparecer leitura da
   tabela inteira numa tabela do restaurante. Tela nova com consulta nova: inclua no teste; se ficar
   vermelho, crie o índice na migração. Esse teste não pega estimativa errada: com RLS o Postgres
   ignora a estatística da coluna quando o operador não é `leakproof` (`status = 'OPEN'`, enum), e
   chuta a seletividade. Com histórico real, o filtro por status virava leitura da tabela inteira.
   Por isso `stamp-volume.test.ts` põe 3 mil contas fechadas e 6 mil pedidos entregues e roda os
   carimbos com o planejador normal (`explainingEnv(env, { realPlanner: true })`). Pedido em aberto
   tem o índice parcial `orders_active (restaurant_id) where status in ('RECEIVED','PREPARING','READY')`.
   **Com volume e o planejador real, em toda tela principal:** `indexes-volume.test.ts` em
   `tests/integration/performance/` (modo mesa) e em `tests/integration/comandas/` (modo Comanda) põem
   um ano de movimento encerrado (`history.ts`: 365 turnos, 7.300 contas, 14.600 pedidos, 36.500
   registros de auditoria) e falham se uma tabela que cresce com o uso (`GROWING_TABLES`) for lida
   inteira. Tela nova com consulta nova entra no `indexes.test.ts` e no `indexes-volume.test.ts` do
   modo dela. Os pagamentos e as sangrias tirados ficam de fora: são raros, e o planejador os lê
   inteiros só enquanto custa menos que o índice (troca sozinho com uns 2.700). O que esses testes
   acharam em 2026-12-25, e os dois jeitos de dar ao planejador a estimativa certa com o RLS:
   - **Conta aberta: `closed_at is null` junto de `status = 'OPEN'`.** As duas dizem o mesmo
     (`table_tabs_closed`), mas a estatística do `is null` o Postgres usa com o RLS. Sem ela, ele
     achava metade das contas do histórico aberta e a mesa do Lançar pedido lia todos os pedidos da
     mesa (3 a 6 ms com um ano, crescendo; 0,05 a 0,1 ms com a estimativa certa).
   - **Função fora do filtro.** `at time zone` não é `leakproof`: com o fuso lido numa subconsulta e
     convertido no filtro, a Auditoria não usava `audit_log_period` nem com a leitura sequencial
     desligada (lia todos os registros do restaurante, 14 ms com um ano). A meia-noite local sai
     pronta de uma subconsulta, e o filtro só compara datas (0,3 ms).
   `stamp-statuses.test.ts` amarra o enum `order_status`, o domínio, o índice e o carimbo: situação
   nova no enum tem de ser classificada como em aberto ou encerrada no teste, e as em aberto têm de
   estar no índice e no carimbo.
   O JIT fica desligado no banco (`ALTER DATABASE … SET jit = off`, migração 0021): o custo
   estimado alto fazia o Postgres compilar a consulta (~25 ms) para ler poucas linhas.
8. **Relatório não cresce com o volume.** Vendas (014) lê turnos, somas por forma, produtos,
   adicionais, taxa e pendentes com um número fixo de consultas numa transação;
   `tests/integration/performance/sales-report.test.ts` compara 10 e 500 pedidos (mesmas idas ao
   banco, menos de 2 s).
9. **Auditoria com 100 mil registros (019, SC-004).** A trilha (`audit_log`) só cresce. A
   Auditoria lê por `audit_log_period (restaurant_id, occurred_at, id)` ou, com pessoa,
   `audit_log_user_period (restaurant_id, user_id, occurred_at, id)`, de trás para frente (mais
   novo primeiro), com o total na mesma transação. `tests/integration/performance/audit-report.test.ts`
   põe 100 mil registros no restaurante e outros 100 mil noutro e exige menos de 1 s em cada
   filtro; medido em 2026-11-28 no banco local: hoje 75 ms, 31 dias 58 ms, por pessoa 41 ms, por
   tipo 48 ms, só negadas na página 5 94 ms. O aviso de revisão do gerente usa o índice parcial
   `adjustment_requests_exceptions (restaurant_id, decided_at) where self_decided and status = 'APPROVED'`.

10. **Link sem pré-carga e sem `loading.tsx`.** Todo link interno usa `Link` de
    `src/components/ui/link.tsx` (o lint recusa `next/link`), que desliga a pré-carga do Next. As
    telas que se atualizam sozinhas (cozinha e garçom a cada 5 s; caixa, conta aberta e Lançar
    pedido a cada 10 s) renderizam de novo, o que apaga a pré-carga; com ela ligada, cada link
    visível pedia a página de novo a cada atualização. O retorno do clique é o ícone do item do menu
    girando (`NavIcon` com `useLinkStatus`, 1 a 6 ms depois do clique). `loading.tsx` foi medido na
    020 e saiu: o React segura o conteúdo 300 ms depois de mostrar o esqueleto, e as telas que
    ficavam prontas em 64 a 122 ms passaram a 324 a 340 ms (banco a 5 ms). Veja "Carga real".
    **Sem internet, o clique não troca de tela** (validação da 020, A6.1): quando a busca da tela
    falha, o Next desiste da navegação no cliente e carrega o endereço pelo navegador, que mostra a
    página de erro dele (`error.tsx` não pega esse caso). Com `navigator.onLine` falso, o `Link`
    recusa o clique comum (botão principal, sem tecla, na mesma aba; abrir em outra aba fica com o
    navegador) e o `OfflineNavigationNotice` do layout raiz mostra embaixo "Sem conexão. A tela não
    foi trocada; tente de novo quando a internet voltar.", que some com a internet de volta ou 8 s
    depois. O `onClick` de quem usa o link (fechar o menu) só roda quando a tela vai trocar. Limite:
    Wi-Fi ligado sem internet deixa `navigator.onLine` verdadeiro, e aí o Next ainda cai na página
    de erro; conferir a rede antes de cada clique custaria uma ida e volta a mais em toda troca de
    tela. Não ligue `experimental.useOffline` para isso: ele reenvia sozinho as Server Actions que
    falharam e quebra o envio incerto do garçom (validação de 2026-11-29, item 6).
11. **Botão de operação responde no toque.** Os passos da cozinha e do garçom ("Começar preparo",
    "Pronto", "Entregue") usam `useOptimisticSteps` (`src/components/ordering/optimistic-step.tsx`):
    o pedido muda de coluna (ou some) no toque; com erro, volta e mostra o aviso. A ação que nem
    responde (sem internet, conexão caída, erro 500) também é erro: o cartão volta com "Sem resposta
    do servidor: o pedido não mudou. Toque de novo." (validação da 020, A4.1); esse aviso sai quando
    a tela mostra o pedido em outra versão (mudou em outra tela). O aviso de um pedido que saiu da
    tela depois da recusa fica no topo, com o número e um "OK", e diz o que houve quando o servidor
    conta a situação atual ("Este pedido foi cancelado em outra tela.", "… já foi entregue em outra
    tela."; a recusa por versão velha leva `details.status`). O aviso entra na mesma transição que
    devolve o cartão: aparece uma vez só, já no lugar certo, e o novo toque tira o aviso anterior na
    hora. O próximo botão do mesmo pedido espera o servidor. **Limite de 15 s** (`STEP_TIMEOUT_MS`,
    validação do PR #62): o Next manda uma Server Action por vez, e uma sem resposta segurava o
    cartão na coluna nova, os outros toques e a atualização da tela. No limite, o cartão volta com
    "Sem resposta do servidor. O pedido pode ter mudado: a tela vai se atualizar. Confira antes de
    tocar de novo." (a ação pode ter chegado ao servidor) e a resposta que chegar depois é ignorada.
    A `AutoRefresh` ouve esse pedido (`SCREEN_STALE_EVENT`, num arquivo só dele pela regra 13) e também se destrava sozinha quando a
    atualização passa de 15 s: confere a rede por fora da fila (`fetch` do carimbo, 5 s) e, com
    resposta, recarrega com `router.replace` do próprio endereço, porque a navegação passa na frente
    da ação presa e a descarta (`router.refresh()` ficaria na fila atrás dela). Sem resposta, não
    navega (a navegação que falha vira a página de erro do navegador) e mostra "Sem conexão". Ação
    nova que muda a tela da operação segue o mesmo padrão. No e2e, ver o cartão na coluna nova não
    prova que o servidor gravou: antes de sair da tela, toque com `tapAndSave`
    (`tests/e2e/ordering-helpers.ts`), que espera a resposta da Server Action (validação D1.4: o
    garçom carregava antes de o pedido ficar pronto no banco). Espere o começo da resposta, não o fim
    do corpo: o Next responde depois da ação, e o corpo pode ficar aberto.
12. **Carimbo antes de buscar.** A atualização automática da equipe pergunta primeiro "mudou
    algo?" (`GET /api/tela/carimbo?tela=…`, `screenStamp`): uma transação com uma consulta, 44 bytes.
    O que cresce com o histórico (pedidos, contas, pagamentos, turnos, sangrias e reforços e os
    tirados) é lido por índice, só o que está em aberto; o cadastro do restaurante (mesas, produtos,
    seções, adicionais e os itens e preparos deles) pode ser lido inteiro, porque só cresce com o
    cadastro. Busca a tela inteira só quando o carimbo muda, quando a resposta não traz
    carimbo ou a cada 60 s, contados do começo de um tique ao do outro (`AutoRefresh`): contados da
    resposta, o tique dos 60 s via 59,x s e passava a vez, e o Caixa ia a 70 s e a Cozinha a 65 s
    (validação de 2026-12-06, A3.4). O carimbo soma contagens e versões do que está em aberto (não
    o maior horário: uma transação que confirma depois de outra ainda muda a contagem). Tela nova que se
    atualiza sozinha ganha um carimbo em `screen-stamp-repository.ts`, um caso em
    `screen-stamp.test.ts` para cada coisa que muda a tela e uma linha em `indexes.test.ts`. O
    tablet da mesa (016) já fazia assim. O carimbo cobre também o que a tela mostra sem estar em
    aberto (validação 020, A3.3): mesas (nome, criada, inativada) em todas as telas; versão do
    restaurante (taxa de serviço, modo de conta, pedidos pelo QR) no Caixa, na conta e no Lançar;
    turno aberto ou não na conta; cardápio no Lançar (produtos com versão, ativo, seção, posição e
    foto, que mudam sem subir a versão; seções; adicionais, e os que saíram porque o item ou o preparo
    deles foi inativado). Coluna nova que aparece numa tela e muda sem subir a `version` entra no
    carimbo dessa tela. Ficam de fora, de propósito, e aparecem na atualização inteira (até
    60 s): o nome do produto nas linhas dos pedidos da Cozinha, do Garçom e da conta, e a lista
    "Esgotado hoje" da cozinha (nome, prato novo ou inativado). Revalidação de 2026-12-07:
    `020-desempenho/validacao-a33-pr64.md` nos arquivos do projeto.
13. **O navegador leva só o que a tela mostra** (validação da 021, B8.1). O Turbopack junta num
    grupo só todos os componentes de cliente que uma página ou um layout importa: desenhar qualquer
    um deles baixa todos, nos dois modos de conta. E só tira de um arquivo o que nenhum código do
    navegador usa: o export que um componente de cliente usa, em qualquer tela, vai junto para toda
    tela que importa o arquivo. Por isso:
    - **Mensagens de erro.** O catálogo inteiro (`forms/error-messages.ts`, 16 kB) fica no servidor:
      `messageFor` procura pelo código, então quem a importa leva todas. O componente de cliente
      importa as mensagens da área dele (`forms/messages/`: comanda, acesso ao cardápio, foto,
      conta) ou recebe do servidor a mensagem pronta (o envio da foto devolve `message`; o motivo do
      modo Comanda sem comandas chega ao Lançar pedido em `noCardsMessage`). A área leva só os
      códigos que o navegador mostra, e o texto é o mesmo do servidor (`messages.test.ts`).
    - **O que o servidor pode desenhar, ele desenha.** A lista de contas abertas do Caixa vem pronta
      nos dois modos: no modo Comanda, o Ler comanda recebe os cartões desenhados (`OpenTabLink`) e
      só escolhe quais mostrar. Também as comandas da mesa no Lançar pedido (`TableCards`) e o aviso
      de modo Comanda sem comandas, que o navegador só esconde na tela Comandas (`HiddenOn`).
    - **O que só um modo ou um toque mostra chega por `onDemand`** (`ui/on-demand.ts`), não por
      `next/dynamic`, cujo código (uns 4,5 kB) iria para toda tela que importa o arquivo, mesmo a que
      nunca mostra o componente. No modo Comanda: o Ler comanda do Caixa, a leitura da comanda no
      Lançar pedido e no tablet e os Pedidos enviados do tablet. O que o servidor desenha (o Ler
      comanda, os Pedidos enviados) vem pronto no HTML: o servidor espera o componente, e o navegador
      baixa o arquivo dele ao ligar a tela (uma ida e volta a mais só na primeira visita; depois, do
      cache). O que aparece depois de um toque começa a baixar antes dele, com `preload()` (a leitura
      da comanda, quando o carrinho ganha o primeiro item), e abre numa transição
      (`startTransition`): já baixado, aparece no mesmo toque, sem `fallback` e sem a espera da regra
      10; ainda a caminho, a tela fica como está até ele chegar.
    - **Arquivo comum não guarda peça que outra tela usa.** Peça que um componente de cliente usa
      mora num arquivo só dela quando o arquivo de origem vai para outras telas: o aviso do
      fechamento com comanda aberta (`cash/close-warnings.ts`; `cash/format.ts` vai para o Caixa nos
      dois modos), o evento da tela desatualizada (`screen-stale-event.ts`; a atualização automática
      levava os passos da cozinha, 2 kB) e o limite de desconto do Caixa (`cashier-limit-form.tsx`;
      levava o desconto da conta aberta, 6 kB). Texto que só o servidor usa pode ficar no arquivo
      comum: ele não vai ao navegador (`billing/format.ts`).
    - **Guardas.** `src/components/browser-code.test.ts` segue os `import` de cada arquivo
      `"use client"`, como o empacotador, e falha se algum chega ao catálogo, usa `next/dynamic` ou
      leva ao navegador a lista de contas abertas ou o aviso sem comandas.
      `tests/e2e/initial-js.spec.ts` abre o Caixa, a mesa do Lançar pedido e o tablet nos dois modos,
      cada um num navegador limpo, e procura no JS baixado textos que só a comanda, a lista de contas,
      o catálogo ou outras telas têm. Texto de template (`${n} comandas…`) sai no JS com os acentos
      escapados (`t\xeam`): o teste procura um trecho sem acento. Números em "JS inicial por modo de
      conta", abaixo.
14. **Trabalho pesado e repetido sai da thread principal** (validação da 021, B3.2). Sem
    BarcodeDetector (Safari e iPad), o jsQR lia cada quadro da câmera na thread principal: uns 100 ms
    a cada 150 ms com a CPU 4x mais lenta, e os toques esperavam. Agora ele roda num Web Worker
    (`qr-reader/qr-worker.ts`); a thread principal só desenha o quadro no canvas, lê os pixels e
    manda o buffer ao worker na lista de transferência (sem cópia). O BarcodeDetector, quando existe,
    continua na thread principal: ele já é assíncrono e barato. Como fazer:
    - **Worker no Turbopack:** `new Worker(new URL("./arquivo.ts", import.meta.url))`, escrito assim,
      dentro do código que só carrega sob demanda: o worker e o que ele importa viram arquivos
      próprios, baixados só no `new Worker` (o jsQR, 127 kB, só quando a câmera abre). O Turbopack
      monta um worker clássico, que carrega os pedaços com `importScripts`, e descarta
      `type: "module"`; o arquivo de partida é `/_next/static/chunks/turbopack-worker-*.js`.
    - **Sem worker, a leitura volta ao caminho antigo**, sem o usuário notar: sem `Worker`, erro ao
      criar, evento `error` (o arquivo não carregou) ou `messageerror`, ou 3 s sem resposta. O worker
      é terminado e o jsQR carrega na thread principal com `import()`. Erro do jsQR num quadro não é
      quebra do worker: volta como erro daquele quadro, e o leitor conta como antes (desiste depois
      de 3 s de erros seguidos).
    - **Terminar o worker** quando a leitura acaba (leu, desistiu ou saiu da tela). Aba escondida só
      para a câmera; o worker fica para quando ela voltar.
    - **Safari do iPadOS 15:** o worker e o jsQR usam só o que o Safari 15 tem (worker clássico,
      `postMessage` com transferência, `ImageData` do canvas; nada de `OffscreenCanvas`, que só chegou
      no 16.4). O resto do app segue o alvo padrão do Next 16 (Safari 16.4): o JS das telas tem
      blocos `static {}` e `.at()`, que o Safari 15 não entende. Veja "Leitura do QR code no Web
      Worker", abaixo.
    - **Guardas:** `decode-frame.test.ts` (o quadro vai transferido, cada resposta volta ao seu
      quadro, as quatro quebras voltam à thread principal, o arquivo do worker responde com o jsQR),
      `qr-reader.test.tsx` (o leitor fecha o decodificador) e `tests/e2e/qr-worker.spec.ts` (no
      Chromium sem BarcodeDetector, o worker só aparece quando a câmera abre e lê o cartão; com o
      arquivo do worker bloqueado, o cartão ainda é lido).

## Carga real (2026-11-29, refeita em 2026-12-09 nos dois modos de conta)

Pergunta: com o salão cheio pedindo ao mesmo tempo e as telas da cozinha, do garçom e do caixa
abertas, alguma tela trava ou algum pedido se perde? Roteiro em `scripts/perf/carga.mjs`, app de
produção e banco local, numa máquina de 4 núcleos que roda o app, o banco e todos os navegadores ao
mesmo tempo.

O roteiro cria o próprio restaurante pelos casos de uso (`scripts/perf/carga-seed.mts`: 12 mesas,
cada uma com QR code e tablet, seis pratos com ficha técnica e a equipe) e roda os dois modos de
conta (spec 021), um restaurante para cada:

- **Conta por mesa**: celulares pelo QR code da mesa, o tablet de cada mesa e a garçonete no Lançar
  pedido.
- **Comanda**: três comandas por mesa (36), pelos mesmos três canais: o celular lê o QR code da
  comanda (pedido sem mesa), o tablet lê a comanda pela câmera da frente (a câmera falsa do
  Chromium mostra o cartão; os tablets só HTTP mandam o código lido) e a garçonete digita o número.

Em cada modo, no Chromium: o caixa abre o turno, dois cozinheiros começam e terminam pedidos (cada um
por uma ponta da coluna), o garçom marca entregue e a garçonete lança pedidos. Os celulares e tablets
no navegador montam o carrinho; os "só HTTP" leem o QR code (ou ligam o tablet) e mandam o mesmo
envio que a tela manda. A primeira rodada de todos sai no mesmo instante: no modo Comanda, a comanda
livre recebe o primeiro pedido pelo celular e pelo tablet juntos. Terminados os pedidos, a garçonete
também entrega; com tudo entregue, o caixa recebe cada conta (dinheiro, Pix, débito e crédito, em
rodízio), fecha todas e fecha o turno.

No fim, confere sozinho e sai com erro se algo falhar (`scripts/perf/carga-conferencia.mjs`, com
testes em `tests/support/carga-conferencia.test.ts`):

- cada pedido confirmado no aparelho existe com o mesmo número, total, mesa e comanda; nenhum número
  repetido; nenhum pedido no banco sem confirmação; todo pedido apareceu na tela da cozinha;
- uma conta só por comanda (ou mesa) em toda a rodada, e nenhuma vez duas contas abertas da mesma
  comanda (o roteiro olha o banco a cada segundo durante a carga);
- todas as contas fecharam, no turno, e o subtotal de cada uma é a soma dos pedidos dela;
- o **Total recebido** do relatório do turno (o número que o app mostra) é igual à soma das contas
  fechadas;
- todo pedido iniciado baixou o estoque uma vez só e o saldo de cada item é a soma dos lançamentos;
- nenhuma falha nos aparelhos, nenhum erro 500, nenhum erro nas telas.

Por que quebrou depois da comanda (o roteiro de 29/11 parou de rodar): (1) dependia do restaurante
de exemplo (`pnpm db:seed`, spec 017), que ficou fora da `main` e, desde o PR #49, nasce no modo
Comanda, onde o QR code da mesa não pede: o roteiro esperava para sempre o primeiro pedido; (2) o
celular "só HTTP" copiava o primeiro POST do celular para `/cardapio`, e desde a correção da
internet ruim (cd073e1, 29/11) esse POST pode ser a atualização da tela (`refreshScreenAction`, corpo
`[]`): o roteiro caía com `Cannot set properties of undefined`; (3) não conhecia comanda nem tablet.
Agora o restaurante é do próprio roteiro e os ids das Server Actions vêm do build
(`.next/server/server-reference-manifest.json`). O número e o total de cada envio confirmado na tela
vêm do banco pelo id do envio (`clientRequestId`, lido do pedido que a página manda), e o que a tela
mostrou tem de ser o mesmo pedido: ler o corpo da resposta no navegador falhou em 7 envios na CI.

| Rodada | Modo | Aparelhos (navegador + HTTP) | Pedidos | Perdidos ou repetidos | Erros 500 / erros nas telas | Envio p50 | Envio p95 | Até aparecer na cozinha p50 | p95 |
|---|---|---|---|---|---|---|---|---|---|
| 1 (29/11) | Mesa | 8 + 48 celulares | 285 | 0 | 0 / 0 | — | 451 ms | — | 1,5 s |
| 2 (29/11) | Mesa | 8 + 150 celulares | 790 | 0 | 0 / 0 | — | 1,1 s | — | 2,1 s |
| 3 (29/11, 2 cozinheiros) | Mesa | 8 + 100 celulares | 440 | 0 | 0 / 0 | — | 1,1 s | — | 2,0 s |
| 4 (29/11, depois da correção) | Mesa | 8 + 48 celulares | 290 | 0 | 0 / 0 | — | 513 ms | — | 3,4 s |
| 5 (09/12) | Mesa | 8 + 48 celulares, 2 + 10 tablets, garçonete | 350 | 0 | 0 / 0 | 24 ms | 353 ms | 448 ms | 3,3 s |
| 6 (09/12) | Comanda | 8 + 48 celulares, 2 + 10 tablets, garçonete | 350 | 0 | 0 / 0 | 25 ms | 333 ms | 462 ms | 3,1 s |
| 7 (09/12, repetição) | Mesa | igual à 5 | 350 | 0 | 0 / 0 | 35 ms | 374 ms | 510 ms | 3,2 s |
| 8 (09/12, repetição) | Comanda | igual à 6 | 350 | 0 | 0 / 0 | 26 ms | 346 ms | 463 ms | 3,1 s |

Rodadas 5 a 8: 12 mesas (e 36 comandas no modo Comanda), 5 pedidos por aparelho e 10 da garçonete.
Todas as conferências passaram: uma conta por mesa (12) ou por comanda (36), nenhuma vez duas
abertas, o total do turno igual à soma das contas fechadas (por exemplo R$ 26.611,86 na rodada 5) e o
estoque batendo. Por canal, na rodada 7: celular no navegador p95 478 ms (inclui desenhar o aviso),
celular só HTTP 357 ms, tablet 200 ms, garçonete 138 ms (do Confirmar à resposta). A primeira
rodada, com todos tocando juntos, é a que faz o p95; o p50 fica em 25 a 35 ms. Comparado com a
rodada 1 (mesma quantidade de celulares), o envio p95 caiu de 451 ms para 333 a 374 ms. O tempo até a
cozinha ficou como na rodada 4: o p50 é meio segundo (o toque do cozinheiro já traz a tela nova) e o
p95 fica abaixo dos 5 s da atualização automática, como esperado desde o carimbo (regra 12). As
atualizações da cozinha pediram o carimbo 38 vezes e buscaram a tela inteira em p50 de 40 a 48 ms.
Cada modo leva cerca de 100 s de carga, mais 15 s para a cozinha e o garçom terminarem e 5 s (mesa)
ou 12 s (comanda) para o caixa fechar as contas e o turno.

Nas rodadas de 29/11, nenhuma tela travou. A cozinha atualizou com mais de 1.100 pedidos em aberto (470 kB por
atualização, tarefas de 110 a 170 ms no navegador); a rodada 4 foi mais lenta para chegar à
cozinha porque a tela já tinha 1.700 pedidos acumulados das rodadas anteriores, coisa que um
restaurante de verdade não tem. A garçonete lançando junto com o QR code vê o aviso de pedido
parecido (spec 015) e confirma com "Lançar mesmo assim".

Achado e corrigido: cada atualização automática da tela da equipe pedia de novo todas as páginas
dos links visíveis (regra 10). Contado em 20 s com a tela aberta:

| Tela | Atualizações | Pré-cargas antes | Depois |
|---|---|---|---|
| Cozinha | 4 | 48 | 0 |
| Garçom | 4 | 52 | 0 |
| Caixa | 2 | 36 | 0 |
| Lançar pedido | 2 | 30 | 0 |
| Mesa no Lançar pedido | 2 | 8 | 0 |
| Cardápio do cliente | 2 | 0 | 0 |

Ou seja, cada tela da equipe aberta fazia de 13 a 19 chamadas ao servidor por atualização em vez de
uma. Na Vercel cada chamada é uma execução de função: três telas abertas num turno de 12 horas
passavam de 300 mil chamadas por dia; agora ficam perto de 22 mil.

```bash
pnpm build && MAILER=file pnpm start &
node scripts/perf/carga.mjs ambos 8 48 5  # modo (mesa, comanda ou ambos), celulares no navegador,
                                          # celulares só HTTP, pedidos por aparelho (até 10)
node scripts/perf/carga.mjs --curta       # a versão da CI: cerca de 1 minuto
```

`MESAS` (12), `COMANDAS_POR_MESA` (3) e `TABLETS_NAVEGADOR` (2) mudam o salão. O relatório sai na
tela e em `reports/carga-<hora>.json`, com a conferência, o envio por canal e as falhas.

**Na CI** (job `carga`, em paralelo com os outros): `--curta` roda os dois modos com 6 mesas, 2
comandas por mesa, 2 celulares no navegador e 12 só HTTP, 1 tablet no navegador e 2 pedidos por
aparelho (cerca de 45 pedidos por modo), com as mesmas conferências. Leva 75 s aqui; o job inteiro
(instalar, migrar, build, subir o app e a carga) fica perto de 3 minutos, abaixo dos jobs mais lentos
(integração e telas, 5 a 7 minutos), então não alonga a esteira.

## Como medir

Precisa do Docker com o banco do projeto (`pnpm db:up`), do restaurante de exemplo (`pnpm db:seed`)
e de um build de produção. O número principal é a **profundidade**; o total de consultas vem depois.

```bash
# Três apps iguais: banco direto, a 5 ms e a 20 ms de ida e volta
node scripts/perf/latency-proxy.mjs 5441 5432 2.5 &
node scripts/perf/latency-proxy.mjs 5442 5432 10 &
pnpm build
pnpm start &
DATABASE_URL=postgres://app_login:app_login@localhost:5441/restaurante pnpm start -p 3001 &
DATABASE_URL=postgres://app_login:app_login@localhost:5442/restaurante pnpm start -p 3002 &

# Cookie de alguém do restaurante de exemplo e 55 pedidos abertos
node scripts/perf/seed-cookie.mjs MANAGER > /tmp/cookie.txt
scripts/perf/open-orders.sh 50

# Profundidade: tela inteira local e a 20 ms; (20 ms − local) ÷ 20
for b in 3000 3002; do METRIC=time_total BASE_URL=http://localhost:$b \
  scripts/perf/ttfb.sh /tmp/cookie.txt /pedidos/cozinha /pedidos/garcom /caixa /estoque/itens; done
scripts/perf/serial-queries.sh /tmp/cookie.txt /caixa      # as consultas de cada conexão, em ordem

# Ações e navegação (o último número é a CPU: 4 = celular ou tablet barato)
node scripts/perf/action-start.mjs http://localhost:3002 /tmp/cookie.txt 4   # Começar preparo
node scripts/perf/action-ready.mjs http://localhost:3002 /tmp/cookie.txt 4   # Pronto
node scripts/perf/nav-click.mjs http://localhost:3002 /tmp/cookie.txt 4      # clique no menu
node scripts/perf/customer-submit.mjs http://localhost:3001 4                # envio pelo QR code

# Atualização automática: grava uma e refaz 15 vezes (tempo, kB, consultas)
node scripts/perf/refresh-tick.mjs http://localhost:3000 /tmp/cookie.txt /pedidos/cozinha /tmp/tick.json
node scripts/perf/refresh-replay.mjs /tmp/tick.json /tmp/cookie.txt /pedidos/cozinha http://localhost:3001
```

As ações, a navegação e as consultas pedem o log de todas as consultas (passo 1 abaixo).
`nav-queries.mjs` mostra que a navegação dentro de `(app)` não roda o casco; `js-weight.mjs` dá o
peso do JS por tela; `refresh-dump.mjs` grava uma resposta inteira da atualização.

O roteiro da 012 (restaurante novo, total de consultas e primeiro byte). O passo 1 liga o log de
consultas que os roteiros acima usam. Use `METRIC=time_total` na profundidade: com um `Suspense` na
página, o primeiro byte sai antes das consultas dela.

```bash
# 1. Log de todas as consultas no banco local (desligar no fim com "alter system reset log_statement")
docker exec sistema_restaurante-db-1 psql -U postgres \
  -c "alter system set log_statement = 'all'" -c "select pg_reload_conf()"

# 2. App de produção (MAILER=file: o passo 3 lê o link de confirmação do e-mail, spec 025)
pnpm build && MAILER=file MAIL_DIR=.mail pnpm start &

# 3. Um restaurante novo, com o e-mail confirmado pelo link, e o cookie do gerente
node scripts/perf/session-cookie.mjs > /tmp/cookie.txt

# 4. Consultas por tela (3 carregamentos de cada)
node scripts/perf/statements.mjs /tmp/cookie.txt /estoque/itens /estoque/repor /pedidos/cozinha /equipe /caixa

# 5. Tempo até o primeiro byte com o banco a 5 ms (ida e volta)
node scripts/perf/latency-proxy.mjs 5440 5432 2.5 &
DATABASE_URL=postgres://app_login:app_login@localhost:5440/restaurante pnpm start &   # no lugar do passo 2
scripts/perf/ttfb.sh /tmp/cookie.txt /estoque/itens /caixa /pedidos/cozinha /estoque/repor /equipe
```

- `statements.mjs` lê o log do contêiner (`DB_CONTAINER` muda o nome) e conta as linhas
  `statement`/`execute` de cada carregamento.
- `ttfb.sh` faz 2 pedidos de aquecimento e dá a mediana de 15.
- `latency-proxy.mjs` atrasa cada pacote nos dois sentidos; 2,5 ms em cada sentido = 5 ms de ida e
  volta, como Vercel → Neon na mesma região.

## Resultado da 012

Restaurante recém-criado, gerente logado, mesmo computador antes e depois.

| Tela | Consultas antes | Depois | 1º byte com o banco a 5 ms, antes | Depois |
|---|---|---|---|---|
| `/estoque/itens` | 44 | 18 | 111,9 ms | 58,2 ms |
| `/estoque/repor` | 38 | 12 | 106,7 ms | 53,5 ms |
| `/pedidos/cozinha` | 35 | 17 | 109,0 ms | 55,8 ms |
| `/equipe` | 35 | 17 | 109,5 ms | 55,7 ms |
| `/caixa` | 34 | 16 | 109,2 ms | 55,6 ms |

Detalhes, banco local e o que sobrou em [research.md](../../specs/012-nova-cara-e-desempenho/research.md#r12-depois).

## Resultado da 020

Restaurante de exemplo com 55 pedidos abertos, gerente logado, mesma máquina antes e depois (4
núcleos, app, banco e navegador juntos). Antes: `main` em `9c36187`. Detalhes em
[research.md](../../specs/020-acelerar-telas-e-acoes/research.md#6-depois-medido).

| Tela (tela inteira) | Profundidade antes | Depois | a 20 ms, antes | Depois |
|---|---|---|---|---|
| `/pedidos/cozinha` | 12,5 | 8,4 | 276 ms | 192 ms |
| `/pedidos/garcom` | 10,5 | 6,4 | 226 ms | 141 ms |
| `/pedidos/lancar` | 15,8 | 9,6 | 332 ms | 206 ms |
| `/pedidos/lancar/[mesa]` | 18,8 | 14,8 | 399 ms | 318 ms |
| `/caixa` | 10,4 | 8,6 | 224 ms | 187 ms |
| `/caixa/[id]` | 15,5 | 11,3 | 328 ms | 244 ms |
| `/estoque/itens` | 10,2 | 6,4 | 219 ms | 143 ms |

| Ação, banco a 20 ms | Antes | Depois |
|---|---|---|
| "Começar preparo": clique até a tela mudar | 1,9 a 3,9 s | 36 a 58 ms (82 a 124 ms com CPU 4x) |
| "Começar preparo": resposta do servidor | 1,9 a 3,9 s; 50 a 220 consultas | 0,70 a 0,90 s; 38 a 41 consultas |
| "Pronto": clique até a tela mudar (CPU 4x) | 0,9 a 1,4 s | 94 a 173 ms |
| "Pronto": resposta do servidor | 34 consultas | 0,41 a 0,51 s; 22 consultas |
| Clique no menu até a 1ª mudança (CPU 4x) | 248 a 426 ms | 5 a 6 ms |
| Atualização da cozinha sem novidade | 21 consultas, 51 kB | 5 consultas, 44 bytes |
| Atualização da cozinha com novidade (ou a cada 60 s) | 21 consultas, 51 kB | 13 consultas, 49 kB |

## Resultado da 021 (comanda individual)

Mesma máquina, antes (`main` em `22bb69f`) e depois, com os dois restaurantes de exemplo de
`scripts/perf/comandas.mjs` (Conta por mesa e Comanda, caixa aberto, pedidos da Mesa 12 em cada
situação). Detalhes em
[research.md](../../specs/021-comanda-individual/research.md#medição).

- **Consultas por carregamento** (`statements.mjs`): Caixa 18, Lançar pedido 12, mesa do Lançar
  pedido 27, Cozinha 13, Garçom 9 e tablet 20, iguais na `main` e no ramo na Conta por mesa; no modo
  Comanda, as mesmas ou menos (mesa 26, tablet 18).
- **Ler a comanda no caixa** (`card-read.mjs`, banco a 5 ms): 200 ms do Enter até a conta na tela;
  291 ms com a CPU 4x mais lenta. Meta: menos de 1 s.
- **JS inicial**: +19 kB sem compressão na mesa do Lançar pedido, +23 kB no Caixa e +6 kB no tablet
  (as telas da comanda, nos dois modos). O leitor de QR code e o jsQR (130 kB) só chegam quando a
  câmera abre. A validação (B8.1) achou mais e tirou: veja "JS inicial por modo de conta", no fim.

```bash
node scripts/perf/comandas.mjs /tmp/comandas      # os dois restaurantes, cookies e caminhos
node scripts/perf/statements.mjs /tmp/comandas/comanda.cookie /caixa /pedidos/lancar /pedidos/cozinha
node scripts/perf/card-read.mjs http://localhost:3001 /tmp/comandas/comanda.cookie 45 <código da 045> 4
```

- **Modo Comanda sem comandas** (validação B1.6, 2026-12-09): o motivo vai para garçom, caixa,
  tablet e celular sem consulta a mais. O "sem nenhuma comanda" é uma coluna da consulta que já lê o
  restaurante (`orderingSettings.get`, `tabletCheck` e o casco). `statements.mjs` antes (main 41f7946)
  e depois, iguais nos três restaurantes (mesa, comanda e comanda sem comandas): Caixa 18/18/17,
  Lançar pedido 12/12/11, mesa 27/26/24, Cozinha 13/13/12, Garçom 9/9/8, tablet 20/18/18 e
  checagem do tablet 4/4/4.

## Tablet da mesa (016)

60 tablets checam o restaurante a cada 10 s (60 s nas boas-vindas). A checagem lê o cookie e faz
uma transação curta com uma consulta só (`tabletCheck`): acesso, mesa, chave do restaurante e
carimbo, com o sinal de vida num `with … update` que grava no máximo uma vez por minuto por tablet
(`where last_seen_at <= now - 60 s`), então 60 tablets geram no máximo uma gravação por segundo. São
4 idas ao banco (cookie, `begin` com o restaurante, consulta, `commit`). Eram 8, com acesso, mesa,
chave, sinal de vida e carimbo em série: com 60 checagens juntas no pool de 5 conexões do teste, a
última esperava as outras e passou dos 200 ms na CI (validação da 021). No portão `test:menu`
(cobertura ligada, 4 CPUs), a mais lenta das 60 caiu de 86 a 173 ms para 60 a 110 ms.
`tests/integration/performance/tablet-status.test.ts` conta as 4 idas, roda 60 checagens em
paralelo e exige menos de 200 ms cada no banco do teste; `indexes.test.ts` confere que a checagem, o
cardápio do tablet, os pedidos da conta e a tela Mesas (`listTabletStatus`, uma consulta para todas
as mesas) não leem tabela inteira.

## Resultado da 027 (monitoramento de erros)

O ouvinte de erros do navegador (`instrumentation-client.ts`) entra em toda tela: 919 bytes. Nas
telas do salão o JS cresceu ~1,6 kB sem compressão e ~0,8 kB transferido (o resto é a renumeração
dos módulos do Turbopack), sem arquivo novo. O SDK do Sentry fica só no servidor. Tabela em
[plan.md](../../specs/027-avisar-erros/plan.md#6-peso-do-js-nfr-001); regra em
[09-monitoramento-de-erros.md](09-monitoramento-de-erros.md).

## Resultado da 028 (limite de requisições)

O limite das leituras de QR code ([ADR 0010](adr/0010-limite-de-requisicoes.md)) custa uma ida ao
banco, por chave primária, numa consulta que conta o código e o IP juntos e faz a limpeza
(`consumeAll`). Com o banco a 5 ms, a mediana da leitura subiu 6 a 7 ms (mesa 45 → 52 ms, comanda
45 → 51 ms, tablet 28 → 34 ms); o envio do pedido continua com 22 idas. A carga real com todos no mesmo
IP e releitura no meio do turno passou nos dois modos, 350 pedidos cada, sem leitura recusada. Tabelas
em [research.md](../../specs/028-limite-de-requisicoes/research.md).

```bash
node scripts/perf/latency-proxy.mjs 5440 5432 2.5 &
pnpm build && DATABASE_URL=postgres://app_login:app_login@localhost:5440/restaurante pnpm start &
node_modules/.bin/tsx scripts/perf/carga-seed.mts mesa 40 0 | tail -1 > /tmp/mesa.json
node_modules/.bin/tsx scripts/perf/carga-seed.mts comanda 2 40 | tail -1 > /tmp/comanda.json
node scripts/perf/scan-latency.mjs /tmp/mesa.json /tmp/comanda.json 3
```

- `tests/integration/ordering/menu-access-limits.test.ts` conta as idas (comanda e mesa 8, tablet 6, envio
  22) e falha se o limite ganhar outra.
- `tests/integration/access/attempt-limiter.test.ts` conta 1 ida por contagem, também a primeira da
  janela (antes da 028 ela fazia uma segunda, a limpeza, no login também).
- A carga (`carga.mjs`) manda todos os aparelhos pelo mesmo IP (`IP_DO_SALAO`, padrão
  `203.0.113.28`): o limite por IP é medido no pior caso, o Wi-Fi do restaurante.

## JS inicial por modo de conta (validação da 021, B8.1)

O JS inicial cresceu depois do 22bb69f (antes da 021) nos dois modos: o catálogo inteiro de
mensagens ia para o navegador (16 kB) e o código da comanda ia também para o modo Conta por mesa.
Na `main` em a8c6a0f, os dois modos baixavam o mesmo. Corrigido pela regra 13. Mesma máquina, os dois
restaurantes de `scripts/perf/comandas.mjs`, cada tela num navegador novo, sem cache
(`js-weight.mjs`); kB sem compressão / transferidos:

| Tela | 22bb69f | `main` a8c6a0f (os dois modos) | Conta por mesa, depois | Comanda, depois |
|---|---|---|---|---|
| Caixa | 557,3 / 176,2 | 595,9 / 193,2 | 562,1 / 182,3 | 567,5 / 185,6 |
| Mesa do Lançar pedido | 573,9 / 180,8 | 601,8 / 194,2 | 578,9 / 187,1 | 578,9 / 187,1 |
| Tablet da mesa | 575,7 / 182,9 | 586,9 / 191,9 | 565,1 / 183,0 | 567,3 / 184,6 |

- **O que saiu da `main`** (bundle analyzer): nas três telas, o catálogo (16,2 kB) e os passos da
  cozinha (2,1 kB, que a atualização automática levava). No Caixa, também o Ler comanda e o que ele
  traz (a lista das comandas, o campo, o leitor e as regras da comanda, 7,9 kB), o desconto da conta
  aberta (6,5 kB) e o aviso sem comandas (0,6 kB). Na mesa do Lançar pedido, a leitura da comanda
  (3,1 kB), as comandas da mesa (0,6 kB) e o aviso sem comandas com o link (0,9 kB). No tablet, a
  leitura da comanda e os Pedidos enviados da comanda (3,9 kB).
- **O que ainda pesa a mais que o 22bb69f no modo mesa** (pelo analyzer, 4,8 kB no Caixa e 5,0 kB na
  mesa do Lançar pedido). Da comanda ficam 0,9 kB no Caixa e 1,5 kB na mesa do Lançar pedido: o
  `onDemand` e o carregador de cada `import()` (0,6 a 0,7 kB), o esconder do aviso sem comandas
  (`HiddenOn`, 0,2 kB) e, no Lançar pedido, a ligação com a leitura (a comanda escolhida, "Mesa 12 ·
  Comanda 045", 0,8 kB). O resto entrou depois do 22bb69f e essas telas mostram: a marca e o menu
  da identidade OrderMenu (1,1 kB), o ouvinte de erros da 027 (0,9 kB), a atualização que se destrava
  sozinha (PR #74, 0,7 kB), o limite de desconto do caixa (024, 0,7 kB, só no Caixa) e a renumeração
  dos módulos do Next (0,5 kB). O tablet ficou 10,6 kB abaixo.
- **No modo Comanda**, o Caixa baixa também o Ler comanda (5,5 kB, arquivo próprio, durante o
  carregamento; a lista vem desenhada do servidor). A leitura da comanda chega quando o carrinho
  ganha o primeiro item: 4,0 kB no Lançar pedido e 2,9 kB no tablet. Os Pedidos enviados do tablet
  (2,2 kB) chegam com o tablet. A câmera, só quando abre (2,6 kB + jsQR 127 kB).
- **Transferidos** inclui o cabeçalho de cada arquivo: desde os cabeçalhos de segurança (PR #90), 690
  bytes em vez de 379. Com 12 ou 13 arquivos, são uns 4 kB a mais que no 22bb69f sem mudar o JS. No
  HTTP/2, como na Vercel, o cabeçalho repetido quase não pesa.

```bash
pnpm build && pnpm start &
node scripts/perf/comandas.mjs /tmp/comandas      # os dois restaurantes; caminhos em dados.json
# Uma tela por vez, cada uma num navegador novo (o cache de uma tela não ajuda a outra)
node scripts/perf/js-weight.mjs http://localhost:3000 /tmp/comandas/mesa.cookie /caixa
node scripts/perf/js-weight.mjs http://localhost:3000 /tmp/comandas/mesa.cookie /pedidos/lancar/<mesa>
node scripts/perf/js-weight.mjs http://localhost:3000 /tmp/comandas/mesa-tablet.cookie /cardapio
# (e o mesmo com comanda.cookie e comanda-tablet.cookie)
# Os módulos de cada tela: o que entra no JS inicial e o que chega por import()
pnpm next analyze --output --snapshot ramo
pnpm next analyze export --snapshot ramo > /tmp/ramo.jsonl
```

O `next analyze` compila de novo, com outros nomes de arquivo: compare os módulos (`source_path`),
não os arquivos, e deixe de fora os grupos que a tela não baixa (`not-found`, `global-error`).

## Leitura do QR code no Web Worker (validação da 021, B3.2)

Caixa do restaurante no modo Comanda (`scripts/perf/comandas.mjs`), Chromium com câmera falsa e sem
BarcodeDetector (o caminho do Safari e do iPad), CPU 1x, 4x e 6x mais lenta
(`scripts/perf/qr-camera.mjs`). Duas rodadas de cada lado, na mesma máquina de 4 núcleos; a tabela
mostra a primeira e, entre parênteses, a segunda.

- **Thread principal por quadro:** do `drawImage` até a leitura soltar a thread, mediana e p90.
  Antes, o jsQR inteiro; depois, desenhar, ler os pixels e mandar ao worker.
- **Ocupada:** fração do tempo em que a thread principal trabalhou, com a câmera aberta (4 s).
- **INP:** a pior interação ao clicar e digitar no campo Ler comanda, com a câmera aberta (fechada,
  a mesma nos dois lados: 24, 40 a 56 e 56 a 72 ms). Varia de uma rodada a outra.
- **Leitura do cartão:** do toque em Câmera até a conta da comanda na tela, mediana de 3. Quase
  todo o tempo de 1x é a câmera ligando.

| CPU | Thread por quadro, antes | Depois | Ocupada, antes → depois | INP câmera aberta, antes → depois | Leitura do cartão, antes → depois |
|---|---|---|---|---|---|
| 1x | 22,2 / 28,1 ms (24,6 / 29,3) | 2,6 / 3,0 ms (2,6 / 3,2) | 13% (14%) → 2% (2%) | 32 (24) → 24 (24) ms | 870 (864) → 868 (870) ms |
| 4x | 103,4 / 128,4 ms (91,8 / 111,8) | 12,5 / 15,9 ms (12,2 / 14,1) | 43% (37%) → 8% (8%) | 120 (88) → 48 (48) ms | 1.149 (1.126) → 1.096 (1.074) ms |
| 6x | 140,4 / 177,8 ms (171,3 / 188,4) | 18,9 / 22,2 ms (18,0 / 20,8) | 49% (52%) → 11% (11%) | 112 (192) → 88 (64) ms | 1.855 (1.757) → 1.241 (1.276) ms |

- Com a thread livre, a câmera lê mais quadros: com a CPU 4x, 16 a 17 quadros em 4 s antes e 22 a 23
  depois (o máximo, a cada 150 ms, é uns 26). Por isso a leitura do cartão a 6x caiu uns 500 ms.
- Nenhum quadro passa de 50 ms (tarefa longa) depois, nem com a CPU 6x: o maior foi 24,6 ms.
- **WebKit** (Playwright 1.63, WebKit 26.6, câmera simulada com `canvas.captureStream`): o worker
  carrega e lê o cartão; com o arquivo do worker bloqueado, lê pela thread principal. O WebKit não
  tem câmera falsa, então a medida de tempo fica para o iPad real (roteiro manual da validação,
  passo 2).
- **JS inicial:** igual. O `new Worker` mora no leitor, que já chegava só quando a câmera abre
  (`lazy-qr-reader.tsx`); o worker baixa o jsQR (127 kB, o mesmo arquivo que a
  thread principal usaria), o próprio código (0,5 kB), a partida (0,9 kB) e o runtime do Turbopack
  (11 kB, que a tela já baixou: vem do cache).
- **Safari 15:** os arquivos do worker passam num analisador de ES2021 e não usam `.at()`,
  `Object.hasOwn` nem `structuredClone` (Safari 15.4). Os arquivos das telas não: um pedaço do Next
  que toda tela baixa tem um bloco `static {}` (Safari 16.4). Com `"browserslist"` incluindo
  `safari 15` no `package.json`, o build troca o bloco por campo privado (Safari 15 entende), mas
  10 arquivos ainda chamam `.at(-1)` (Safari 15.4). Levar o app inteiro ao iPadOS 15 é decisão à
  parte (alvo do build, polyfill de `Array.prototype.at` e teste num Safari 15).

```bash
pnpm build && pnpm start &
node scripts/perf/comandas.mjs /tmp/comandas      # os códigos das comandas ficam em dados.json
node scripts/perf/qr-camera.mjs http://localhost:3000 /tmp/comandas/comanda.cookie 46 <código da 046>
```
