# Feature 015 — Garçom lança o pedido da mesa pelo cardápio

**Branch**: `claude/project-thread-tzn6wk` · **Criada**: 2026-11-15 · **Status**: implementada (aguardando aceite do dono), PR #23, #24, #28, #29 e #30 (revisada em 2026-11-15 para o uso real do salão)

**Pedido do dono** (2026-11-15): "essa parte é importantíssima pois ela que cuida dos pedidos o
garçom faz o pedido, mas devemos trabalhar assim também o garçom tem um acesso especifico dentro do
sistema que ele entra dentro do cardapio e pode indo fazer os pedidos para a mesa, deve ser
armazenada qual garçom fez os pedidos e também devemos verificar a parte do cardapio".

## Aceite do dono

Feature no `main` (PR #23, #24, #28, #29 e #30). Para dar o aceite, rode o app da `main`, entre como gerente (ou no papel indicado) e confira cada história. Quando todas estiverem certas, troque o status para "aceita".

- [ ] **Garçom lança o pedido (US1)**: entrar como garçom, Operação › Lançar pedido, tocar "Mesa 12" (ou a comanda, no modo Comanda), montar o pedido com observação para a cozinha e enviar.
- [ ] **Quem lançou (US2)**: Operação › Pedidos mostra "Lançado por" com o nome do garçom e quais vieram pelo QR code; a Cozinha também mostra.
- [ ] **Pedidos da mesa (US3)**: abrir a mesa no Lançar pedido e ver em "Pedidos da mesa" a origem, a situação e o total até agora.
- [ ] **Corrigir pedido errado (US4)**: em Pedidos da mesa, cancelar o próprio pedido com o motivo "Lançado errado" enquanto está Recebido; depois do "Começar preparo", o botão some e aparece "A cozinha já começou."
- [ ] **Rápido no celular (US5)**: no celular, modo Lista, buscar "burg", tocar "+" duas vezes e enviar com uma mão, sem rolar para o lado.
- [ ] **Pedir de novo (US6)**: "Pedir de novo" num pedido anterior põe as mesmas escolhas no carrinho; lançar a mesma coisa logo depois de outro atendente mostra o aviso.

## Contexto

Hoje só o cliente faz pedido, pelo QR code da mesa ([009](../009-pedidos-qr-mesa/spec.md)), com
adicionais e retiradas por botão ([010](../010-adicionais-retiradas/spec.md)). O pedido abre a
conta da mesa ([011](../011-fechamento-conta-mesa/spec.md)) e cai na cozinha. O papel **Garçom**
já existe, mas só vê os pedidos prontos, marca **Entregue** e lê a conta: ele não consegue lançar
nada. A 011 deixou "pedido lançado pela equipe" fora de propósito.

Isso deixa de fora quem não usa o QR code: o cliente sem celular, sem bateria ou sem vontade de
escanear, a mesa que prefere pedir de viva voz, e o próprio cardápio do cliente quando manda
"Chame um garçom" (acesso vencido, 10 pedidos no acesso, chave "Recebendo pedidos pelo QR code"
desligada, mudança que não tem botão). Hoje o garçom é chamado e não tem o que fazer no sistema.

Esta feature dá ao garçom a tela **Lançar pedido**: ele entra com o seu usuário, escolhe a mesa,
abre o cardápio do restaurante e monta o pedido como o cliente montaria, com os mesmos produtos,
preços, adicionais e retiradas. O pedido vai para a mesma cozinha, entra na mesma conta da mesa e
guarda **qual garçom lançou**. A cozinha, o caixa e a consulta de pedidos mostram de onde veio cada
pedido: "QR code" ou o nome do garçom.

## Revisão do cardápio atual para o uso do garçom

O dono pediu para verificar como o cardápio atende o garçom. O cardápio do cliente (009, 010, 012 e
013) foi feito para uma pessoa, um celular e uma mesa, por 20 minutos. Para o garçom:

| Parte do cardápio | Hoje (cliente pelo QR code) | Serve ao garçom? | O que esta feature faz |
|---|---|---|---|
| Seções, ordem, fotos, descrição, busca | Montados na tela Cardápio (013) | Sim, é o mesmo cardápio | Reaproveita. A busca fica no topo, porque o garçom procura pelo nome que o cliente falou |
| Cartão grande com foto, 1 coluna no celular | Bom para escolher com calma | Lento para quem já sabe o que quer | Modo **Lista** (só nome, preço e "+") além do modo com fotos; o garçom escolhe e o aparelho lembra |
| Tela do prato com adicionais e retiradas | Só botões | Sim | Reaproveita, com os mesmos limites |
| "Precisa de outra mudança? Chame um garçom." | O cliente chama o garçom | O garçom chamado não tem como lançar a mudança | **Observação para a cozinha** só para a equipe (FR-018, decisão do dono) |
| Produto **Esgotado hoje** | Some do cardápio | O garçom precisa saber que acabou para avisar o cliente | Aparece no fim da seção, apagado, com o selo "Esgotado hoje", sem "+" |
| Produto sem preço ou inativo | Não aparece | Não deve ser vendido | Continua sem aparecer |
| Acesso de 20 minutos e "Faltam N min" | Fecha o cardápio no celular do cliente | Não faz sentido: o garçom usa o cardápio o turno inteiro | Não se aplica. O garçom fica no cardápio enquanto estiver logado |
| Até 10 pedidos por acesso | Freio contra abuso | Não faz sentido para a equipe | Não se aplica |
| Chave "Recebendo pedidos pelo QR code" | Desligada, ninguém pede | O garçom é o plano B justamente quando ela está desligada | Não se aplica ao garçom |
| "Meus pedidos" do celular | Pedidos daquele acesso | O garçom quer os pedidos **da mesa** | Troca por **Pedidos da mesa**: tudo da conta aberta, de qualquer origem, com a situação |
| Carrinho | Um por celular | O garçom atende várias mesas | Um carrinho por mesa, guardado no aparelho até enviar ou limpar |
| Preço que mudou, produto que saiu, sem pedido em dobro | Conferidos no envio | Sim | Mesmas regras |
| Matriz de 9 telas, claro e escuro (013, US6) | Testes de tela do cliente | O garçom usa celular e, às vezes, tablet | A tela do garçom entra na mesma matriz |
| Pedir mais do mesmo ("mais duas cervejas") | O cliente monta de novo | É o pedido mais comum do salão | **Pedir de novo** em cada linha e em cada pedido de **Pedidos da mesa** |
| Mesmo produto tocado várias vezes | Soma na mesma linha do carrinho | Na lista, o garçom precisa ver quanto já pôs | A linha da lista mostra "2 no carrinho" e ganha o "−" |
| Dois atendentes na mesma mesa | Cada celular do cliente vê só os seus pedidos | Dois garçons (ou garçom e QR code) lançam a mesma coisa | **Aviso de pedido parecido** antes de confirmar |
| Botão de envio sem resposta | Mensagem de erro; reenviar não duplica | O garçom muda o carrinho e reenvia: o segundo envio poderia sumir | Carrinho **travado** até saber se o pedido chegou |
| Sessão do celular vence no meio do turno | Não se aplica (cliente não entra) | O garçom fica logado o turno inteiro | Entrar de novo e o carrinho continua lá |
| Conta da mesa | Cliente não vê a conta | O cliente pergunta "quanto deu?" | **Ver conta** a partir dos Pedidos da mesa, com a impressão da 011 |

## Histórias

### US1 — Garçom lança o pedido da mesa (P1)

Como garçom, quero escolher a mesa, montar o pedido no cardápio e enviar para a cozinha, para
atender quem não pede pelo QR code.

**Por que P1**: é o pedido do dono e a entrega principal.

**Teste independente**: entrar como o garçom João, abrir **Lançar pedido**, tocar "Mesa 12", pôr
2 × X-Burger com + 2 Fatia de queijo e sem cebola, tocar **Enviar pedido**, confirmar e ver "Pedido
5 enviado para a cozinha · Mesa 12 · R$ 68,00"; abrir a Cozinha como chef e ver o pedido 5 da Mesa
12 com "João".

**Cenários**

1. Ao entrar, o garçom cai em **Lançar pedido**, que mostra as mesas ativas em grade, na ordem do
   nome, com busca. Cada mesa mostra se tem conta aberta ("Ocupada · R$ 120,00 · há 35 min") ou
   está livre, e quantos pedidos estão prontos para levar.
2. Tocando a mesa, abre o cardápio do restaurante (seções, ordem, fotos, descrição e preços da
   013) com "Mesa 12" fixo no topo e o botão **Trocar mesa**.
3. O garçom põe produtos no carrinho como o cliente: tela do prato com adicionais e retiradas por
   botão, mais o campo **Observação para a cozinha** (até 140 letras, só para a equipe),
   quantidade e os mesmos limites (até 30 linhas, até 20 de cada, adicionais até o máximo do
   produto). Produto, escolhas e observação iguais somam na mesma linha; observação diferente vira
   outra linha ("X-Burger mal passado" e "X-Burger ao ponto"). Uma barra fixa no pé da tela mostra
   "Carrinho · 3 itens · R$ 98,00" o tempo todo, ao alcance do polegar, e abre o carrinho.
4. **Enviar pedido** mostra o resumo com a mesa em destaque ("Conferir: Mesa 12") e o total.
   **Confirmar** envia. A resposta é "Pedido 5 enviado para a cozinha", com a mesa e o total, e o
   carrinho daquela mesa esvazia.
5. O pedido entra na **conta aberta da mesa**; se não há conta aberta, ele a abre, como o primeiro
   pedido pelo QR code (011). O histórico da conta mostra "Conta aberta por João (pedido 5)".
6. O número do pedido segue a mesma sequência do dia dos pedidos pelo QR code.
7. O pedido cai na cozinha igual aos outros: Recebido → Em preparo → Pronto → Entregue, com a baixa
   do estoque no **Começar preparo** (011). Nada muda para a cozinha além de mostrar quem lançou.
8. Mesa inativa não aparece na grade. Se ela for inativada com o carrinho montado, o envio é
   recusado: "A Mesa 12 foi inativada. Fale com o gerente."
9. A chave "Recebendo pedidos pelo QR code" desligada **não** impede o garçom; a grade mostra o
   aviso "O QR code está desligado: só a equipe lança pedidos."

### US2 — O sistema guarda quem lançou cada pedido (P1)

Como gerente, quero saber qual garçom lançou cada pedido e quais vieram pelo QR code, para
acompanhar o atendimento e resolver reclamações.

**Por que P1**: é um requisito explícito do dono.

**Teste independente**: com um pedido pelo QR code e dois do João na Mesa 12, abrir **Pedidos**,
filtrar por "Lançado por: João" e ver só os dois; abrir um deles e ver "Lançado por João às
20:14".

**Cenários**

1. Todo pedido guarda a **origem**: "QR code" (cliente) ou "Equipe", e, na origem Equipe, o usuário
   que lançou. Isso é gravado no envio e nunca muda.
2. A **Cozinha** mostra, no cartão do pedido, "João" (ou "QR code") embaixo da mesa, em texto
   menor que a mesa.
3. A tela **Garçom** (prontos para levar) mostra quem lançou, para o garçom achar os seus pedidos
   primeiro, e tem o filtro **Só os meus**.
4. A **conta da mesa** (Caixa e Contas fechadas) mostra a origem em cada pedido.
5. A consulta **Pedidos** ganha o filtro **Lançado por** (QR code, cada pessoa da equipe que já
   lançou pedido) e a coluna "Lançado por". O detalhe do pedido mostra "Lançado por João às 20:14"
   no histórico de situações.
6. No fim da consulta, o resumo do período mostra, por origem, quantos pedidos não cancelados e o
   total deles, e quantos foram cancelados ("QR code: 42 pedidos, R$ 2.310,00, 1 cancelado ·
   João: 18 pedidos, R$ 1.020,00, 2 cancelados (2 Lançado errado)"). Garçom que cancela muito
   "Lançado errado" aparece aqui para o gerente.
7. O nome mostrado é o nome do usuário **no momento da consulta**; o pedido guarda o usuário, não
   uma cópia do nome. Usuário removido da equipe continua aparecendo pelo nome nos pedidos antigos.

### US3 — Garçom acompanha os pedidos da mesa (P1)

Como garçom, quero ver tudo o que a mesa já pediu e em que situação está, para responder ao
cliente e não lançar em dobro.

**Teste independente**: na Mesa 12 com um pedido pelo QR code (Em preparo) e um do João (Pronto),
abrir a mesa no Lançar pedido e ver os dois em **Pedidos da mesa**, com origem, situação e o total
da conta até agora.

**Cenários**

1. Dentro da mesa, **Pedidos da mesa** lista os pedidos da conta aberta, de qualquer origem, do
   mais novo para o mais antigo, com número, hora, origem, linhas com as mudanças, situação e total.
2. Mostra o total da conta até agora, com a taxa de serviço, como o garçom já vê no Caixa (011).
3. Atualiza sozinho a cada 10 segundos, como o cardápio do cliente.
4. Pedido pronto aparece com **Entregue** (o garçom marca dali mesmo, como na tela Garçom).
5. Mesa sem conta aberta mostra "Nenhum pedido aberto nesta mesa."
6. **Ver conta** abre a conta da mesa como o caixa vê (011), com a impressão da conta para mostrar
   ao cliente. O garçom não recebe pagamento: **Lançar pagamento** continua só com quem tem a
   permissão do caixa.
7. A observação para a cozinha aparece nas linhas, igual na cozinha.

### US4 — Corrigir pedido lançado errado (P2)

Como garçom, quero cancelar um pedido que acabei de lançar errado (mesa trocada, produto errado),
antes de a cozinha começar, para não precisar chamar o gerente toda vez.

**Por que P2**: hoje só gerente e chef cancelam; sem isso o erro do garçom vira trabalho da
cozinha, mas a feature funciona sem.

**Teste independente**: João lança o pedido 6 na Mesa 12 por engano, abre Pedidos da mesa, toca
**Cancelar**, escolhe "Lançado errado" e vê o pedido riscado; a cozinha vê o pedido sair de
Recebidos.

**Cenários**

1. O garçom pode cancelar **só os pedidos que ele mesmo lançou** e **só enquanto estão Recebidos**
   (a cozinha ainda não começou; o estoque não baixou).
2. O motivo vem da lista do cancelamento (009) com o motivo novo **Lançado errado**; os outros
   motivos continuam.
3. Depois do Começar preparo, o botão some para o garçom e aparece "A cozinha já começou. Peça ao
   chef ou ao gerente para cancelar." O cancelamento com estoque (011) continua só com gerente e
   chef.
4. Se a cozinha toca Começar preparo no mesmo instante, só um vale: ou o pedido é cancelado, ou o
   garçom vê "A cozinha já começou." O estoque nunca baixa de pedido cancelado.
5. Pedido não é editado: para trocar algo, cancela e lança de novo (regra da 009).

### US5 — Lançar rápido no celular, em qualquer tela (P2)

Como garçom, quero achar o produto rápido e usar o sistema no meu celular com uma mão, para não
deixar a mesa esperando.

**Teste independente**: no celular pequeno da matriz de telas, abrir a Mesa 12 no modo **Lista**,
buscar "burg", tocar "+" duas vezes no X-Burger e enviar, sem rolar para o lado e com todo botão de
pelo menos 44 px.

**Cenários**

1. Dois modos: **Fotos** (os cartões do cliente) e **Lista** (uma linha por produto com nome,
   preço e "+"). O aparelho lembra o último modo.
2. A busca fica no topo e acha pelo nome sem diferenciar maiúsculas e acentos ("pure" acha "Purê").
3. "+" na lista põe 1 do produto sem abrir a tela do prato; tocar no nome abre a tela do prato
   (adicionais e retiradas).
4. O carrinho de cada mesa fica guardado no aparelho até enviar ou tocar **Limpar**; trocar de mesa
   e voltar não perde o que foi montado. A grade de mesas marca as que têm carrinho não enviado
   ("Carrinho: 3 itens").
5. Vale a matriz de telas da 013 (9 tamanhos, claro e escuro, dois motores de navegador): nada rola
   para o lado, nenhum texto cortado, botões de pelo menos 44 px, letra em 200% legível, girar o
   aparelho não perde o carrinho.
6. Sem internet antes de enviar, **Enviar pedido** avisa "Sem conexão. O pedido não foi enviado."
   e o carrinho continua.
7. Se o envio saiu e a resposta não voltou (rede caiu no meio), a tela diz "Não deu para saber se
   o pedido chegou. Toque em **Enviar de novo**: ele não é lançado duas vezes." O carrinho fica
   **travado** (não dá para mudar nem limpar) até o garçom tocar **Enviar de novo** e receber a
   resposta, ou abrir **Pedidos da mesa** e ver que o pedido chegou. Assim uma mudança feita depois
   nunca se perde dentro do pedido que já tinha chegado.
8. Se a sessão vence no meio do turno, o envio leva para a tela de entrar; entrando de novo com o
   mesmo usuário, o carrinho de cada mesa está lá.

### US6 — Pedir de novo e não lançar em dobro (P2)

Como garçom, quero repetir o que a mesa já pediu com um toque e ser avisado quando alguém acabou
de lançar a mesma coisa, porque "mais uma rodada" é o pedido mais comum e dois atendentes na mesma
mesa é o erro mais comum.

**Teste independente**: na Mesa 12 com o pedido 5 (2 Chope e 1 X-Burger sem cebola), abrir Pedidos
da mesa, tocar **Pedir de novo** no pedido 5 e ver as três escolhas no carrinho com o preço de
hoje; Maria lança 2 Chope na Mesa 12; João toca **Enviar pedido** e vê o aviso "Maria lançou 2
Chope nesta mesa há 1 min. Lançar mesmo assim?".

**Cenários**

1. Cada linha e cada pedido de **Pedidos da mesa** (de qualquer origem, inclusive cancelado) tem
   **Pedir de novo**, que põe no carrinho da mesa o mesmo produto, quantidade, adicionais,
   retiradas e observação, com o preço de **hoje**.
2. O que não dá mais para pedir (esgotado, inativo, sem preço, adicional que saiu) não entra; a tela
   diz o que ficou de fora ("Purê está esgotado hoje e não entrou.").
3. Ao tocar **Enviar pedido**, se nos últimos 5 minutos outra pessoa ou o QR code lançou nesta mesa
   algum produto que está no carrinho, o resumo mostra o aviso com quem, o quê e há quanto tempo,
   e **Confirmar** vira **Lançar mesmo assim**. Os pedidos do próprio garçom não avisam (ele acabou
   de lançar e sabe), nem os cancelados.
4. O aviso não bloqueia: só pede uma confirmação a mais.

## Casos-limite

- O cliente envia pelo QR code e o garçom envia na mesma mesa no mesmo instante, sem conta aberta:
  os dois pedidos entram na **mesma** conta nova; nunca abrem duas.
- O caixa fecha a conta enquanto o garçom monta o carrinho: o envio abre uma **conta nova** para a
  mesa (como o QR code depois de fechar), e a resposta avisa "A conta anterior desta mesa foi
  fechada. Este pedido abriu uma conta nova."
- Toque duplo em **Confirmar** ou reenvio depois de queda de rede devolvem o mesmo pedido.
- Preço que mudou, adicional que mudou, produto esgotado, inativado ou sem preço no meio do
  caminho: mesmas mensagens e mesma reconfirmação do cardápio do cliente (009, 010).
- Usuário com mais de um papel (gerente que também atende): vê **Lançar pedido** se algum papel
  permite; o pedido guarda o usuário, não o papel.
- Usuário removido da equipe com sessão aberta: o próximo envio é recusado com "Sem acesso" e o
  carrinho fica no aparelho.
- Dois garçons no mesmo aparelho: cada um entra com o seu usuário; ao sair, os carrinhos não
  enviados daquele aparelho são apagados, para o próximo garçom não enviar em nome do outro.
- O garçom tenta cancelar pedido de outro garçom ou pelo QR code: recusado e registrado como
  tentativa negada.
- A mesa tem 10 pedidos pelo QR code no mesmo acesso: o cliente vê "Chame um garçom"; o garçom
  lança normalmente.
- O mesmo envio chega de novo com outra mesa ou outro conteúdo (carrinho mudado depois de uma falha,
  aparelho com defeito): o sistema não devolve o pedido antigo como se fosse este; recusa com "Este
  envio já foi usado para outro pedido. Confira em Pedidos da mesa." e nada é gravado.
- A sessão do garçom vence com carrinho montado: entra de novo e o carrinho continua (só **Sair**
  apaga).
- O gerente cancela um pedido de João: o pedido mostra os dois nomes, "Lançado por João" e
  "Cancelado por Gerente"; o resumo conta o cancelado na origem João.
- Mesa trocada depois que a cozinha começou: o garçom não cancela; o chef ou o gerente cancela
  (com a pergunta dos ingredientes da 011) e o garçom lança de novo na mesa certa com **Pedir de
  novo**. Transferir pedido entre mesas continua fora.
- Produto pedido pelo cliente no QR code e o mesmo produto no carrinho do garçom: avisa (US6-3).

## Requisitos

- **FR-001** Nova ação **lançar pedido para a mesa**, para os papéis Gerente, Garçom e Caixa (o
  caixa lança no balcão para a mesa). Chef e os papéis do estoque não lançam. Sem a permissão, a
  tela cai em "Sem acesso" e a tentativa fica na auditoria.
- **FR-002** O garçom escolhe uma mesa **ativa** do restaurante. O restaurante vem sempre do
  usuário logado, nunca do aparelho.
- **FR-003** O cardápio da equipe mostra os mesmos produtos, seções, ordem, preços, adicionais e
  retiradas do cardápio do cliente; produtos **Esgotado hoje** aparecem apagados com o selo e não
  podem ir ao carrinho; produto sem preço ou inativo não aparece.
- **FR-004** O envio pela equipe segue as conferências do envio do cliente (linhas, limites,
  disponibilidade, preço que mudou, adicional e retirada que saíram), sem acesso de 20 minutos, sem
  o limite de 10 pedidos e sem a chave "Recebendo pedidos pelo QR code".
- **FR-005** O pedido da equipe entra na conta aberta da mesa ou abre uma, com a taxa do restaurante
  do momento (011). Uma mesa nunca tem duas contas abertas, com qualquer mistura de origens.
- **FR-006** Todo pedido guarda a origem (**QR code** ou **Equipe**) e, na origem Equipe, o usuário
  que lançou. Pedido da origem Equipe sempre tem usuário; pedido pelo QR code nunca tem. Isso não
  muda depois do envio. O primeiro registro do histórico de situações (Recebido) guarda o mesmo
  usuário.
- **FR-007** A abertura de conta por pedido da equipe registra no histórico da conta quem abriu.
- **FR-008** Cozinha, Garçom (com "Só os meus"), conta da mesa, Contas fechadas e consulta Pedidos
  mostram a origem; a consulta filtra por origem e por quem lançou e resume, por origem no
  período, quantidade e total dos não cancelados e quantos foram cancelados, por motivo.
- **FR-009** **Pedidos da mesa**: os pedidos da conta aberta, de todas as origens, com situação e
  total da conta, atualizando a cada 10 segundos; **Entregue** nos prontos.
- **FR-010** Cancelamento pelo garçom: só pedido que ele lançou, só em Recebido, com motivo da lista
  (novo motivo **Lançado errado**). Os demais cancelamentos seguem a 009 e a 011.
- **FR-011** Sem pedido em dobro: o mesmo envio (toque duplo, reenvio) devolve o mesmo pedido. O
  mesmo envio com outra mesa ou outro conteúdo é recusado, sem gravar nada.
- **FR-012** Carrinho por mesa guardado no aparelho, apagado ao enviar, ao tocar **Limpar** e ao
  sair do usuário.
- **FR-013** A tela do garçom passa na matriz de telas da 013 (9 tamanhos, claro e escuro, dois
  motores), com os mesmos critérios do cardápio do cliente.
- **FR-014** Toda escrita da equipe (envio, cancelamento, abertura de conta) vai para a trilha de
  auditoria com quem e quando; tentativa sem permissão fica registrada como negada.
- **FR-015** Isolamento por restaurante: mesas, cardápio, pedidos e filtros nunca cruzam
  restaurantes.
- **FR-016** O cardápio do cliente pelo QR code não muda. As mensagens "Chame um garçom" passam a
  ter resposta: o garçom lança pelo sistema.
- **FR-017** Textos em português do dia a dia: "Lançar pedido", "Pedidos da mesa", "Lançado por",
  "QR code"; nunca "origem EQUIPE" ou "usuário" na tela do garçom.
- **FR-018** Na tela do prato, só para a equipe, o campo
  **Observação para a cozinha** (até 140 letras, uma por linha do pedido). Aparece em destaque na
  cozinha, no Garçom, na conta e na consulta; não muda preço nem estoque; o cardápio do cliente
  continua sem campo de texto.
- **FR-019** **Pedir de novo** numa linha ou num pedido da mesa põe as mesmas escolhas no carrinho
  com o preço de hoje e diz o que não entrou por não estar mais disponível.
- **FR-020** **Aviso de pedido parecido**: antes de confirmar, avisa se outra pessoa da equipe ou o
  QR code lançou nesta mesa, nos últimos 5 minutos, um produto que está no carrinho; não bloqueia.
- **FR-021** Envio sem resposta trava o carrinho até a confirmação de que chegou ou não; reenviar
  usa o mesmo envio (FR-011).
- **FR-022** O carrinho sobrevive à sessão vencida e ao novo login do mesmo usuário; só **Sair**,
  **Limpar** e o envio apagam.
- **FR-023** **Ver conta** em Pedidos da mesa mostra a conta e a impressão da 011, sem receber
  pagamento.
- **FR-024** A tela do garçom mostra sempre, ao alcance do polegar, a mesa e o carrinho (itens e
  total) e, na lista, quanto de cada produto já está no carrinho, com "+" e "−".

## Entidades

- **Pedido** (009): ganha a **origem** (QR code ou Equipe) e **quem lançou** (usuário da equipe,
  só na origem Equipe). Pedido da equipe não tem acesso ao cardápio; pedido pelo QR code continua
  com o acesso de origem.
- **Histórico de situações do pedido** (009): o registro do envio guarda quem lançou.
- **Histórico da conta** (011): a abertura guarda quem lançou o pedido que abriu a conta.
- **Motivo de cancelamento** (009): ganha **Lançado errado**.
- **Linha do pedido** (009): ganha a **observação para a cozinha** (até 140 letras), só em pedido
  da equipe; não muda depois do envio.
- **Carrinho do garçom**: fica só no aparelho, um por mesa; não vai para o banco.

## Critérios de sucesso

- **SC-001** Um garçom lança um pedido de 3 produtos (um com adicional e retirada) em menos de 45
  segundos, a partir da grade de mesas.
- **SC-002** 100% dos pedidos enviados depois desta feature têm origem; 100% dos pedidos da equipe
  têm quem lançou.
- **SC-003** Nenhuma mesa fica com duas contas abertas, com pedidos do QR code e da equipe chegando
  ao mesmo tempo (teste com envios simultâneos).
- **SC-004** O pedido do garçom aparece na cozinha em até 10 segundos, igual ao do QR code.
- **SC-005** Na consulta de um dia, a soma dos totais por origem é igual ao total dos pedidos não
  cancelados do dia, centavo por centavo.
- **SC-006** A tela do garçom passa em todos os tamanhos e modos da matriz de telas.
- **SC-007** Da grade de mesas até "Pedido enviado", lançar 2 produtos sem escolhas leva no máximo
  6 toques: a mesa, "+", "+", o carrinho, **Enviar pedido** e **Confirmar** (buscar e rolar à
  parte).
- **SC-008** Em 100% dos testes de rede caindo depois do envio, reenviar não cria um segundo
  pedido e nenhuma mudança do carrinho se perde.
- **SC-009** Repetir um pedido de 3 linhas com escolhas leva no máximo 3 toques (Pedir de novo,
  Enviar, Confirmar).

## Premissas

- **Acesso do garçom**: cada garçom tem o seu usuário, convidado pelo gerente na tela Equipe (001),
  com o papel Garçom, e entra com e-mail e senha, no próprio celular ou num aparelho do restaurante.
  Entrar rápido por código (PIN) num tablet compartilhado fica para depois.
- **Balcão**: o caixa também lança, mas sempre para uma mesa. Quem quer um "balcão" cria uma mesa
  chamada "Balcão" (sem QR code impresso). Pedido para viagem e delivery ficam fora.
- O garçom não muda preço, não dá desconto e não tira item da conta.
- A taxa de serviço continua da conta, não do garçom. Comissão por garçom fica fora.
- Pedidos de antes desta feature são todos do QR code.
- A 014 (caixa do dia) não muda: os pedidos da equipe entram nas contas e nos relatórios de vendas
  como qualquer pedido.

## Fora do escopo

Entrar por PIN em aparelho compartilhado, comissão e ranking de garçons, transferir pedido entre
mesas e juntar mesas, pedido para viagem e delivery, desconto e cortesia, editar pedido enviado,
impressão de comanda na cozinha, funcionar sem internet (fila de envio no aparelho), receber
pagamento pelo garçom.

Ficam para uma próxima feature, porque mudam a cozinha ou a conta e não só o lançamento:

- **Lugar na mesa** (cadeira 1, 2, 3 em cada item) e **conta por pessoa**: hoje a conta da 011 só
  divide em partes iguais. Enquanto isso, o garçom pode escrever "cadeira 2" na observação.
- **Tempos do prato** (entrada agora, principal "segurar até eu chamar"): exige uma situação nova
  na cozinha.
- **Chamar o garçom pelo celular do cliente** e mesas por garçom (praças).
- **Código numérico do produto** para lançar digitando o número.

## Decisões

| Data | Pergunta | Decisão |
|---|---|---|
| 2026-11-15 | Escopo | Pedido do dono: o garçom tem acesso próprio, entra no cardápio e lança pedidos para a mesa; o sistema guarda quem lançou; revisar o cardápio para esse uso |
| 2026-11-15 | Como o garçom entra? | Com o próprio usuário (papel Garçom), como a equipe já entra. PIN fica para depois (premissa) |
| 2026-11-15 | Quem lança além do garçom? | Gerente e caixa também; chef não (premissa) |
| 2026-11-15 | Garçom cancela? | Só o que ele lançou e só antes do preparo, com o motivo "Lançado errado" (premissa) |
| 2026-11-15 | Esgotado aparece para o garçom? | Sim, apagado e com selo, para ele avisar o cliente (premissa) |
| 2026-11-15 | Observação livre no pedido do garçom? | **Sim, só para a equipe** (decisão do dono). Até 140 letras por linha ("mal passado"), em destaque na cozinha, sem mudar preço nem estoque. O cliente continua só com botões, como decidido na 010 |
| 2026-11-15 | Revisão para o uso real do salão (pedido do dono: "melhora muito") | Entram Pedir de novo (US6), aviso de pedido parecido, carrinho travado no envio sem resposta, carrinho que sobrevive à sessão vencida, Ver conta, barra do carrinho no pé da tela e contagem de cancelados por pessoa. Lugar na mesa, tempos do prato e chamar garçom ficam para depois (premissa) |
