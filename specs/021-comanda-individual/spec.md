# Feature 021 — Comanda individual

**Branch**: `claude/project-thread-r1ybe8` · **Criada**: 2026-12-03 · **Status**: implementada (PR #46,
2026-12-03)

**Pedido do dono** (resumo): hoje a conta é da mesa. O restaurante quer a **opção** de conta por
pessoa: cada cliente recebe na entrada uma comanda física (cartão com número e QR code), todo pedido
é lançado na comanda e o cliente paga no caixa apresentando a comanda. O modo atual ("Conta por
mesa") continua igual. **Revisão de 2026-12-04**: o modo Comanda passou a ser o padrão do
restaurante novo (ver "Revisão de 2026-12-04" abaixo).

## Contexto

| Hoje | Spec |
|---|---|
| Uma conta aberta por mesa; abre no primeiro pedido e fecha no caixa | [011](../011-fechamento-conta-mesa/spec.md) |
| QR code da mesa abre um acesso de 20 minutos ao cardápio | [009](../009-pedidos-qr-mesa/spec.md) |
| Pagamentos entram no turno do caixa | [014](../014-fechamento-caixa/spec.md) |
| Garçom lança pedido para a mesa | [015](../015-pedido-pelo-garcom/spec.md) |
| Tablet fixo na mesa, sem prazo | [016](../016-cardapio-tablet-mesa/spec.md) |
| Telas e ações com número fixo de idas ao banco | [020](../020-acelerar-telas-e-acoes/spec.md) |

Esta feature **não muda nada** no modo "Conta por mesa". No modo "Comanda", a conta passa a ser da
comanda; cozinha, garçom, caixa, pagamentos, turno e relatórios continuam os mesmos.

## Decisões do dono (não reabrir)

1. O QR code é da comanda, não da mesa. No modo Comanda, o QR code impresso na mesa mostra "Use o
   QR code da sua comanda para pedir." e não abre o cardápio. O cliente nunca pede pela mesa.
2. Não há ativação da comanda pela equipe: qualquer comanda ativa aceita pedido. O risco de alguém
   pedir com a foto de um cartão foi aceito. A mitigação é o **Trocar QR code** e o fechamento da
   comanda encerrar os acessos abertos dela.
3. O pedido pelo celular não pergunta a mesa (poucos restaurantes usam este canal).
4. O tablet continua existindo no modo Comanda.

## Revisão de 2026-12-04 (decisão do dono)

O fluxo do restaurante é sempre o mesmo: o cliente entra, pega a comanda e senta na mesa, peça ele
pelo celular, pelo garçom ou pelo tablet ("isso é padrão do sistema"). Por isso:

- O restaurante **novo nasce no modo Comanda**. "Conta por mesa" continua como opção: o gerente
  troca em **Pedidos → Comandas**, com as mesmas regras de antes.
- O restaurante que já existe continua no modo em que está: a migração `0019_card_mode_default` só
  muda o padrão da coluna, sem tocar em nenhuma linha.
- Nada mais muda no comportamento dos dois modos. Os testes das specs 009 a 020 dizem o modo deles:
  o restaurante de teste é criado e trocado para "Conta por mesa" antes do cenário.

## Histórias

### US1 — Escolher o modo de conta (P1)

Como gerente, quero escolher entre "Conta por mesa" e "Comanda", para o restaurante cobrar do jeito
que trabalha.

**Teste independente**: com todas as contas fechadas, o gerente troca para "Comanda" e o QR code da
mesa passa a mostrar "Use o QR code da sua comanda para pedir."; com uma conta aberta, a troca é
recusada.

**Cenários**

1. A configuração fica na tela **Pedidos → Comandas**, só para o gerente: **Conta por mesa**
   ou **Comanda** (padrão do restaurante novo desde a revisão de 2026-12-04).
2. A troca é recusada enquanto houver conta ou comanda aberta: "Feche todas as contas antes de
   trocar o modo."
3. A troca pede confirmação e vai para a auditoria (de, para, quem e quando).
4. Trocar o modo encerra os acessos de celular abertos (os 20 minutos do QR code), da mesa ou da
   comanda. Quem estava com o cardápio aberto vê, no próximo toque, a mensagem do novo modo. Os
   tablets continuam ligados.
5. No modo "Conta por mesa" nada muda: os testes das specs 009 a 020 passam sem mudar asserção por
   causa da comanda; as exceções de preparo e de outras specs estão na FR-002.

### US2 — Cadastrar e imprimir as comandas (P1)

Como gerente, quero criar as comandas numeradas com QR code e imprimir os cartões, para entregar
um na entrada a cada cliente.

**Teste independente**: criar as comandas de 1 a 50, ver "50 comandas criadas", imprimir a folha
com os 50 cartões; criar de 45 a 60 e ver "10 comandas criadas" e "Já existiam: 45 a 50".

**Cenários**

1. Tela **Pedidos → Comandas** (só o gerente). **Criar várias comandas** de um número a outro, de 1
   a 9999, até 500 por vez. Cria as que faltam e diz quais já existiam, como em "Criar várias
   mesas".
2. Número único no restaurante (ativas e inativas). O número aparece com pelo menos 3 dígitos:
   "Comanda 045", "Comanda 1234".
3. Cada comanda tem um QR code com código aleatório, que não se deduz do número nem de outra
   comanda. O QR code é o endereço `/c/{código}`, para o celular do cliente abrir direto.
4. **Imprimir** (todas as ativas, ou uma faixa, ou uma só): folha com o cartão de cada comanda (QR
   code, "Comanda 045" e o nome do restaurante), no padrão da folha de mesas. **Baixar imagem**
   (SVG) de uma comanda.
5. **Trocar QR code** (cartão copiado ou fotografado), com confirmação: "O cartão impresso desta
   comanda vai parar de funcionar." O código antigo para na hora ("Comanda inválida.") e os acessos
   abertos pelo cartão antigo são encerrados.
6. **Inativar** (perdida, quebrada) e **Reativar**, com confirmação. Comanda inativa não aceita
   pedido novo ("Comanda 045 inativa. Use outra comanda."), mas a conta aberta dela continua no
   Caixa até fechar.
7. Situação de cada comanda na lista: **Livre**, ou **Em uso · R$ 64,90** (conta aberta, com o
   total). Filtro por situação e busca pelo número.
8. Criar, trocar QR code, inativar e reativar vão para a auditoria (spec 019), sem o código do QR
   code (só a hora da troca).

### US3 — Garçom lança o pedido na comanda (P1)

Como garçom, quero lançar o pedido na comanda do cliente, para cada um pagar o que consumiu.

**Teste independente**: no modo Comanda, o garçom escolhe a Mesa 12, monta o carrinho, toca
**Enviar pedido**, lê a Comanda 045 com a câmera do celular, confere "Mesa 12 · Comanda 045" e
confirma; o pedido aparece na cozinha como "Mesa 12 · Comanda 045" e na conta da Comanda 045.

**Cenários**

1. Lançar pedido (015) → mesa → cardápio → carrinho → **Enviar pedido**.
2. No modo Comanda, o sistema pede a comanda: "Leia a comanda do cliente", com a câmera traseira.
   Na mesma tela, duas alternativas: **digitar o número da comanda** ou **escolher entre as
   comandas já abertas com pedido nesta mesa** ("Comanda 045 · R$ 64,90").
3. **Conferir**: "Mesa 12 · Comanda 045", as linhas e o total → **Confirmar**. Toque duplo não lança
   dois pedidos (o mesmo `clientRequestId` de hoje). O aviso de pedido parecido (015) continua,
   olhando os pedidos da mesa.
4. O primeiro pedido numa comanda livre abre a conta dela; os seguintes entram na mesma conta,
   de qualquer mesa e de qualquer canal.
5. Comanda inválida (código desconhecido ou de outro restaurante): "Comanda inválida." Número que
   não existe: "Não existe a Comanda 999." Comanda inativa: "Comanda 045 inativa. Use outra
   comanda." O carrinho continua.
6. Na lista de mesas do Lançar pedido, "Ocupada · R$ 120,00" vira "2 comandas · R$ 120,00": quantas
   comandas abertas têm pedido na mesa e a soma dos pedidos não cancelados lançados nesta mesa
   nessas comandas.
7. **Pedidos da mesa** mostra os pedidos lançados nesta mesa nas comandas abertas, cada um com a
   comanda ("Comanda 045"), e **Ver conta** por comanda.
8. Conta da comanda fechada enquanto o garçom montava o carrinho: o pedido abre uma conta nova e
   avisa "A conta anterior desta comanda foi fechada. Este pedido abriu uma conta nova."

### US4 — Caixa recebe pela comanda (P1)

Como caixa, quero ler a comanda que o cliente apresenta e receber só o que ele consumiu.

**Teste independente**: com a Comanda 045 em uso (2 pedidos entregues, R$ 74,80 com serviço), o caixa
lê o cartão no leitor USB, vê a conta da comanda, lança Pix de R$ 74,80 e fecha; a comanda volta a
**Livre** e o próximo pedido nela abre uma conta nova, vazia.

**Cenários**

1. Tela **Caixa** no modo Comanda: um campo "Ler comanda" com o foco, que recebe o leitor USB (ele
   digita o endereço do QR code e Enter), o botão **Câmera** e o número digitado. Abre a conta da
   comanda: pedidos com as linhas, subtotal, serviço, total, pago e falta.
2. Pagamento, troco, dividir, tirar a taxa, tirar pagamento, imprimir, fechar e reabrir seguem as
   mesmas regras e mensagens da 011, com o turno de caixa da 014. Fechar continua exigindo falta
   R$ 0,00 e todos os pedidos entregues ou cancelados.
3. Fechar libera a comanda para o próximo cliente: "Conta da Comanda 045 fechada. A comanda está
   livre para o próximo cliente." O próximo pedido nela abre uma conta nova, vazia. Fechar encerra
   os acessos de celular abertos dela (`TAB_CLOSED`).
4. A tela Caixa lista as comandas abertas: número, mesas onde houve pedido ("Mesas 12 e 14", ou
   "celular" quando o pedido veio sem mesa), há quanto tempo está aberta, total, falta e pedidos não
   entregues. Busca e leitura pelo número.
5. Comanda livre lida no caixa: "Comanda 045 sem consumo." Comanda inválida: "Comanda inválida."
6. **Contas fechadas**, **Vendas** (014) e **Fechar caixa** mostram e filtram por comanda. Os totais
   por forma de pagamento não mudam. O aviso do fechamento do caixa fala em comandas: "3 comandas
   ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno."
7. Reabrir uma conta de comanda que já abriu outra conta: "A comanda já tem outra conta aberta.
   Feche-a antes."

### US5 — Pedido pelo tablet da mesa com a comanda (P2)

Como cliente sentado numa mesa com tablet, quero pedir pelo tablet e mostrar a minha comanda, para
o pedido cair na minha conta.

**Teste independente**: no tablet da Mesa 12, montar o carrinho, tocar **Enviar**, mostrar a
Comanda 045 para a câmera frontal, confirmar "Enviar para a Comanda 045?"; o pedido entra na conta
da Comanda 045 com a Mesa 12, e a cozinha mostra "Mesa 12 · tablet · Comanda 045".

**Cenários**

1. O tablet continua ligado à mesa (016), com o cardápio aberto sem prazo e sem limite de pedidos.
2. Carrinho → **Enviar** → "Mostre o QR code da sua comanda para a câmera" (câmera frontal).
3. Depois da leitura: "Enviar para a Comanda 045?", com **Confirmar** e **Cancelar** (evita cartão
   errado). Confirmado, o pedido vai para a comanda com a mesa do tablet.
4. Sem leitura em 60 s, volta ao carrinho sem perder nada. Câmera negada ou ausente: "Não foi
   possível usar a câmera. Chame um garçom." O tablet **não** aceita número digitado.
5. Cada envio lê a comanda de novo: o tablet não guarda a comanda do envio anterior.
6. Fechar uma comanda não manda o tablet para as boas-vindas, porque o tablet atende várias
   comandas. As regras de inatividade da 016 continuam; a leitura e a confirmação contam como toque.
7. **Pedidos enviados** (clarify Q1): no modo Comanda, a aba pede a leitura de uma comanda e mostra
   só os pedidos da conta aberta dela, de qualquer canal; volta ao cardápio com **Voltar** ou depois
   de 60 s sem toque.

### US6 — Pedido pelo celular com o QR code da comanda (P3)

Como cliente, quero ler a minha comanda com o celular e pedir sozinho.

**Teste independente**: o celular lê o QR code da Comanda 045, abre o cardápio "Comanda 045", envia
um pedido; a cozinha mostra "Comanda 045 · celular" e a conta da comanda tem o pedido, sem mesa.

**Cenários**

1. Ler o QR code do cartão abre o cardápio daquela comanda; o topo mostra "Comanda 045" no lugar de
   "Mesa 12".
2. Valem as regras do acesso pelo QR code da mesa (009): 20 minutos fixos desde a leitura, aviso
   faltando 2 minutos, 15 s de tolerância no envio, até 10 pedidos por acesso. Uma nova leitura
   encerra o acesso anterior (`RESCAN`), e a chave "Recebendo pedidos pelo QR code" vale.
3. O pedido vai para a comanda **sem mesa**.
4. Fechar a comanda encerra os acessos abertos dela (`TAB_CLOSED`). Quem está com o cardápio aberto
   vê "Esta comanda foi fechada."
5. Comanda inativa: "Esta comanda não está recebendo pedidos. Chame um garçom." Código desconhecido
   ou trocado: "Comanda inválida. Chame um garçom." No modo "Conta por mesa": "O restaurante não usa
   comandas agora. Chame um garçom."
6. **A mesma resposta** (404, "Comanda inválida. Chame um garçom.", página igual byte a byte) vale
   para quem não tem o código certo: código desconhecido, trocado, de outro restaurante ou o número
   da comanda digitado no endereço. A comanda inativa e o modo "Conta por mesa" são a **exceção**
   aprovada pelo dono em 2026-12-09 (item B6.1 da validação): respondem 200 com o motivo, porque só
   quem tem o cartão (código de 256 bits) chega a elas, e o que aprende (a comanda existe e está
   inativa, ou o restaurante não usa comandas) vale pouco e ajuda o cliente e o garçom. Nenhuma das
   duas diz o número nem abre acesso. Ver [ADR 0007](../../docs/sistema/adr/0007-qr-code-da-comanda.md).

## Fluxo e origem do pedido

Cliente entra → pega uma comanda → senta em qualquer mesa. A comanda abre sozinha no primeiro
pedido e fecha no caixa. O cartão do pedido (cozinha, garçom, consulta, conta) mostra a origem:

| Canal | Texto |
|---|---|
| Garçom | "Mesa 12 · Comanda 045" (e quem lançou, como na 015) |
| Tablet | "Mesa 12 · tablet · Comanda 045" |
| Celular | "Comanda 045 · celular" |

## Casos-limite

- **Dois primeiros pedidos ao mesmo tempo** na mesma comanda livre (garçom e tablet): abrem uma
  conta só.
- **Pedido no instante do fechamento**: ou entra na conta antes (e o fechamento é recusado: "A conta
  mudou. Confira de novo."), ou abre a conta nova. Nunca fica fora de conta.
- **Troca de modo ao mesmo tempo que um pedido**: ou o pedido abre a conta antes e a troca é
  recusada, ou a troca acontece antes e o pedido segue o modo novo (pedido de mesa no modo Comanda
  é recusado com "Use o QR code da sua comanda para pedir.", sem gravar nada).
- **Mesmo cartão, duas pessoas** (foto do cartão): os pedidos caem na mesma comanda; risco aceito
  pelo dono. **Trocar QR code** resolve.
- **Comanda inativada com conta aberta**: continua no Caixa até fechar; não aceita pedido novo.
- **Cartão de outro restaurante** lido no garçom, tablet ou caixa: "Comanda inválida." (a mesma
  resposta de código desconhecido; nada vaza do outro restaurante).
- **QR code da mesa no modo Comanda**: "Use o QR code da sua comanda para pedir." **QR code da
  comanda no modo Conta por mesa**: "O restaurante não usa comandas agora. Chame um garçom."
- **Leitura que não é uma comanda** (QR code de mesa, de outro site): "Este QR code não é de uma
  comanda."
- **Câmera negada, ausente ou sem HTTPS**: mensagem clara e as alternativas do canal (número no
  garçom e no caixa; "Chame um garçom." no tablet).
- **Pedido do celular sem mesa**: o garçom entrega chamando pela comanda; a tela Garçom mostra
  "Comanda 045 · celular".
- **Mesa inativada** no modo Comanda: o garçom e o tablet dessa mesa recebem "A Mesa 7 foi
  inativada. Fale com o gerente." como hoje; as comandas abertas não mudam.

## Requisitos

- **FR-001** Modo de conta do restaurante: `Comanda` (padrão do restaurante novo, revisão de
  2026-12-04) ou `Conta por mesa`; só o gerente troca;
  troca recusada com conta aberta; troca na auditoria; troca encerra os acessos de celular abertos.
- **FR-002** No modo "Conta por mesa", nenhum comportamento muda: nenhuma asserção dos testes das
  specs 009 a 020 muda por causa da comanda, e nenhum teste é pulado, afrouxado ou apagado. Desde a
  revisão de 2026-12-04, a mudança da comanda neles é só de preparo: o restaurante de teste vai para
  "Conta por mesa" logo depois do cadastro. Desde a validação B1.6 (2026-12-09) o modo é declarado
  em cada teste, sem herdar o padrão do cadastro: `newRestaurant(env, "TABLE")` em
  `tests/integration/harness.ts`, `seedMenu(cenário, { tabMode })` em `tests/support/seed.ts` e
  `useTabMode(page, "TABLE")` nos e2e. Os testes novos da comanda entram nos arquivos antigos só como
  testes a mais. Asserções antigas que mudaram por outro motivo, levantadas na validação D1.2 de
  2026-12-07: as cores das etapas da cozinha, a marca e a cor do link de texto (identidade OrderMenu,
  spec 022, PR #47), o cadastro que nasce em Comanda (revisão de 2026-12-04, PR #49) e o sinal de vida
  do tablet, testado por `tabletCheck` em vez de `touch` (PR #60, mesma regra de uma gravação por
  minuto).
- **FR-003** Comanda: número de 1 a 9999 único no restaurante; QR code com código aleatório de 32
  bytes, imprevisível; ativa ou inativa; criada em faixa (até 500 por vez); trocar QR code; inativar
  e reativar; tudo na auditoria sem o código.
- **FR-004** No modo Comanda, a conta é da comanda: uma conta aberta por comanda, aberta pelo
  primeiro pedido de qualquer canal; garantido pelo banco sob concorrência.
- **FR-005** Pedido no modo Comanda sempre tem comanda; tem mesa quando vem do garçom ou do tablet;
  não tem mesa só quando vem do celular pela comanda.
- **FR-006** Garçom: comanda pela câmera traseira, pelo número ou pela lista das comandas abertas
  com pedido na mesa; conferência "Mesa N · Comanda NNN"; sem pedido em dobro.
- **FR-007** Tablet: comanda só pela câmera frontal; confirmação "Enviar para a Comanda NNN?"; 60 s
  sem leitura volta ao carrinho; sem número digitado; "Pedidos enviados" só depois de ler uma
  comanda e só dela.
- **FR-008** Celular: as regras do acesso pelo QR code da 009 valem para o QR code da comanda;
  pedido sem mesa; fechar a comanda encerra os acessos dela.
- **FR-009** Caixa: abre a conta pela leitura (leitor USB, câmera ou número); lista de comandas
  abertas; todas as regras da 011 e da 014; fechar libera a comanda; "Comanda NNN sem consumo.".
- **FR-010** Contas fechadas, Vendas e Fechar caixa mostram e filtram por comanda; os totais por
  forma de pagamento e do turno não mudam.
- **FR-011** Um só componente de leitura de QR code (garçom, tablet, caixa): `BarcodeDetector` quando
  o navegador tem, biblioteca leve quando não tem; carregado só quando a etapa de leitura abre.
- **FR-012** Permissões: gerenciar comandas e trocar o modo só o gerente; lançar pedido na comanda
  segue `order.place`; receber segue as permissões da 011.
- **FR-013** Auditoria de toda escrita nova; o código do QR code nunca aparece.
- **FR-014** Isolamento: comanda de outro restaurante responde "Comanda inválida" em todos os
  canais (RLS e filtro da aplicação). No QR code do celular, a resposta é a mesma de código
  desconhecido, trocado ou número; a exceção (inativa e modo mesa, US6-6) só aparece para o código
  certo.
- **FR-015** Desempenho: abrir a conta pela leitura numa transação com número fixo de consultas,
  coberta por índice; Caixa, Lançar pedido, Cozinha e Garçom sem mais idas ao banco por
  carregamento do que hoje; a leitura de QR code fora do JS inicial das telas.
- **FR-016** Textos em pt-BR; termos do código no glossário.

## Entidades

- **Comanda** (`tab_card`): número, código do QR code, ativa, hora da troca do QR code.
- **Modo de conta** (`tab_mode` do restaurante): `TABLE` ou `CARD`.
- **Conta** (`table_tabs`, da 011): passa a ter como dono a mesa **ou** a comanda.
- **Pedido** (`orders`): ganha a comanda; a mesa fica opcional só no pedido do celular com comanda.
- **Acesso ao cardápio** (`menu_accesses`): o acesso pelo QR code passa a ter como dono a mesa ou a
  comanda; o tablet continua da mesa.

## Critérios de sucesso

- **SC-001** Quatro pessoas na mesma mesa, com quatro comandas, pedindo pelos três canais, pagam
  separadas, em formas e momentos diferentes. Cada comanda mostra só os próprios pedidos e o total
  certo (e2e).
- **SC-002** Ler a comanda no caixa abre a conta em menos de 1 s com o banco a 5 ms
  (`scripts/perf/latency-proxy.mjs`).
- **SC-003** Nenhum pedido fica sem conta, nenhuma comanda tem duas contas abertas, e o total do turno
  bate com a soma das comandas fechadas (integração, com concorrência).
- **SC-004** O modo "Conta por mesa" continua idêntico: os testes das specs 009 a 020 passam sem
  mudar asserção por causa da comanda; as exceções de preparo e de outras specs estão na FR-002.
- **SC-005** Caixa, Lançar pedido, Cozinha e Garçom com o mesmo número de idas ao banco por
  carregamento de antes (`scripts/perf/statements.mjs`, antes e depois).
- **SC-006** O JS inicial das telas do garçom, do tablet e do caixa não cresce com a leitura de QR
  code (`scripts/perf/js-weight.mjs`).

## Clarifications

### Session 2026-12-03

O dono pediu para parar depois do clarify e do plan. As respostas abaixo foram escolhidas pela
recomendação, registradas aqui e mostradas a ele antes da implementação.

- Q1: "Pedidos enviados" no tablet, no modo Comanda? → A: a aba pede a leitura de uma comanda e
  mostra só os pedidos da conta aberta dela (de todos os canais); volta ao cardápio com **Voltar**
  ou depois de 60 s sem toque. Sem leitura, nada aparece (o tablet atende várias comandas).
- Q2: O que o Lançar pedido mostra por mesa no modo Comanda ("2 comandas · R$ 120,00")? → A: o
  número de comandas abertas com pedido nesta mesa e a soma dos pedidos não cancelados lançados
  **nesta mesa** nessas comandas, sem a taxa de serviço (uma comanda que pediu em duas mesas não é
  somada duas vezes). "Livre" quando não há.
- Q3: O código do QR code da comanda fica no banco em texto ou só o hash? → A: em texto, como o
  `qr_token` da mesa ([ADR 0005](../../docs/sistema/adr/0005-cardapio-publico.md)), porque o gerente
  reimprime o cartão a qualquer hora; com só o hash, reimprimir exigiria trocar o QR code de todos os
  cartões. O código nunca vai para a auditoria nem para o log. **Aprovado pelo dono em 2026-12-03** (o
  pedido dizia "hash"); ver [research R3](research.md#r3-código-do-qr-code-da-comanda).
- Q4: O que acontece com os acessos de celular abertos quando o modo muda? → A: são encerrados
  (motivo novo `MODE_CHANGED`); os tablets continuam ligados. Assim um QR code de mesa lido antes da
  troca não lança pedido no modo Comanda.
- Q5: Como o número aparece? → A: com pelo menos 3 dígitos ("Comanda 045", "Comanda 1234"); a busca
  e o número digitado aceitam com ou sem zeros ("45" acha a 045).

## Premissas

- Um restaurante usa um modo de cada vez; não há mesa em "Conta por mesa" e outra em "Comanda".
- O cartão é reaproveitado: fechar a conta libera a comanda. Não há checagem na saída.
- A busca de comanda pelo código na rota pública segue a ADR 0005 (função `SECURITY DEFINER` que
  devolve só o restaurante e o id).
- A câmera exige HTTPS (produção na Vercel e `next dev --experimental-https` no desenvolvimento).
- Leitor USB do caixa funciona como teclado e manda Enter no fim.

## Fora do escopo

Checagem da comanda na saída, multa por comanda perdida, transferir pedido entre comandas, dividir
um item entre comandas, juntar comandas e pagamento pelo celular.
