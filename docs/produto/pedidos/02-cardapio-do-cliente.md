# 2. Cardápio do cliente

Aberto pelo QR code da mesa, sem login, ou pelo tablet fixo na mesa
([09 — Tablet da mesa](09-tablet-da-mesa.md)). Spec [009, US2 e US3](../../../specs/009-pedidos-qr-mesa/spec.md)
e [016](../../../specs/016-cardapio-tablet-mesa/spec.md).

## O que aparece

- **Topo com a cara do restaurante** (016): a foto de capa com uma camada escura, o logo, o nome e
  "Mesa N" em branco embaixo. 120 px de altura no celular e 160 px do tablet em diante; ao rolar ele
  sai e fica só a barra de seções. Sem capa, a cor principal; sem logo, só o nome. O gerente põe o
  logo e a capa na tela Cardápio ([06](06-editar-o-cardapio.md#aparência)).
- Produtos vendidos, ativos, com preço de venda e não **esgotados hoje**, **por seção e na ordem que
  o gerente ou o chef escolheu** ([06 — Editar o cardápio](06-editar-o-cardapio.md)), com busca por
  nome. Preparos e produtos sem preço não aparecem. Seção sem produto não aparece; "Outros" (produto
  sem seção) vem no fim; sem nenhuma seção, não há títulos.
- Uma **barra de seções** presa no topo leva a cada seção. Com muitas seções, ela rola para o lado
  só dentro dela.
- Cada produto é um **cartão** com a foto (se houver, sempre em 4:3), o nome em até 2 linhas, a
  descrição e o preço. No celular o cartão é uma linha (foto pequena ao lado); do tablet em diante,
  um cartão com a foto em cima. Produto sem foto não deixa espaço vazio.
- **"+" direto** (016): o botão "+" do cartão põe o prato no carrinho sem abrir a tela do prato.
  Prato com adicionais ou retiradas abre a tela do prato, para escolher.
- Tocar na foto ou no nome abre a **tela do prato**, com a foto maior e a descrição inteira, com as
  quebras de linha.
- Na tela do prato, só botões: adicionais com preço ("+ Fatia de queijo R$ 3,00", "Grátis") e
  retiradas ("Sem cebola"). Não há campo de texto: "Precisa de outra mudança? Chame um garçom."
  ([04 — Adicionar e tirar](04-adicionar-e-tirar.md)).
- **Carrinho sempre à vista** (016): a partir de 1024 px ele fica numa coluna ao lado, com o total e
  **Enviar pedido** sem rolar. Abaixo disso, uma barra no pé ("Ver pedido · 2 itens · R$ 18,00")
  abre o carrinho por cima do cardápio. A linha que mudou pisca por um instante e o leitor de tela
  ouve "Suco no carrinho. Total R$ 9,00".
- **Meus pedidos**: os pedidos enviados deste celular, com a situação de cada um (Recebido, Em
  preparo, Pronto, Entregue, Cancelado). Atualiza sozinho a cada 10 segundos.

## Em qualquer tela

O cardápio tem de ficar certo do celular pequeno ao tablet deitado (spec 013, US6):

- Linhas no celular (até 599 px); 3 cartões por linha de 600 px em diante (tablet em pé e celular
  deitado grande), ao lado do carrinho de 1024 px em diante, e 4 de 1280 px em diante (016).
- Nada rola para o lado, nenhum texto é cortado e todo botão tem pelo menos 44 px de toque.
- Com a letra do aparelho em 200%, tudo continua legível e sem sobreposição.
- Girar o aparelho não perde o carrinho nem o lugar da leitura.
- As fotos carregam só quando chegam perto da tela, no menor tamanho que serve ao aparelho.
- Modo claro e modo escuro.

A tela **Lançar pedido** da equipe (spec 015) usa o mesmo cardápio, com os modos Fotos e Lista,
os esgotados no fim e o campo de observação para a cozinha, que o cliente não tem.

Cada item dessa lista é um teste automático que roda em 9 tamanhos de tela, nos dois modos de cor e
em dois motores de navegador ([testes de tela](../../sistema/05-testes-de-tela.md)).

## Acesso de 20 minutos

Vale para o celular pelo QR code. O tablet da mesa não tem prazo nem limite de pedidos
([09](09-tablet-da-mesa.md)).

- Cada leitura do QR code abre um acesso ao cardápio que fecha **20 minutos depois da leitura**.
  Usar o cardápio não aumenta o tempo. Decisão do dono: evitar cardápios abertos para sempre em
  celulares que já saíram do restaurante.
- A tela mostra "Faltam N min". Faltando 2 minutos, com algo no carrinho: "Faltam 2 minutos. Envie
  o pedido para não perder o que escolheu."
- Acabou o tempo: "Seu tempo acabou. Escaneie o QR code da mesa de novo para continuar.", com a
  lista do que não foi enviado. Escanear de novo abre outro acesso de 20 minutos; os pedidos já
  enviados continuam na cozinha.
- Quem conta o tempo é o servidor. O envio vale até 15 segundos depois do fim (rede lenta).
- Nova leitura no mesmo celular encerra o acesso anterior.
- Até 10 pedidos por acesso; depois: "Chame um garçom para continuar pedindo." Vale também com
  dois toques ao mesmo tempo no mesmo celular: o servidor confere um envio de cada vez (spec 028).

## Limite de leituras do QR code (spec 028)

Para uma foto do QR code não virar uma fábrica de pedidos, cada código aceita poucas leituras novas
por hora. Os números pensam no salão cheio de sábado à noite e ficam num lugar só, fáceis de mudar
([ADR 0010](../../sistema/adr/0010-limite-de-requisicoes.md)):

| Leitura | Limite |
|---|---|
| QR code da mesa | 40 leituras por hora em cada mesa |
| QR code da comanda | 10 leituras por hora em cada comanda ([10](10-comandas.md)) |
| Link do tablet | 10 ligações por hora em cada link ([09](09-tablet-da-mesa.md)) |
| Do mesmo IP (mesa, comanda e tablet juntos) | 240 leituras por minuto |

- Cada leitura conta, também a de quem lê de novo depois dos 20 minutos.
- O limite por IP é alto de propósito: todo o salão no Wi-Fi do restaurante sai com o mesmo IP. Ele
  segura robô, não cliente.
- Passou do limite e o celular ainda tem um acesso aberto daquela mesa (ou comanda): ele volta para o
  cardápio com o acesso que já tinha. Os outros veem: "Muitas leituras deste QR code agora. Escaneie
  de novo em N minutos ou chame um garçom." Nada é aberto nem encerrado.
- O garçom continua lançando pedidos para a mesa, sem limite ([08](08-lancar-pedido.md)).
- **Trocar QR code** começa uma contagem nova: é o remédio da mesa ou comanda fotografada.
- Com os limites, uma comanda fotografada permite no máximo 100 pedidos por hora (10 leituras × 10
  pedidos); antes, 1.000 leituras em um minuto abriam 1.000 acessos (validação da 021, item B6.2).

## Enviar o pedido

1. O cliente põe os produtos no carrinho (até 30 linhas, até 20 de cada).
2. **Enviar pedido** mostra o resumo, com o total.
3. **Confirmar** envia. A resposta é "Pedido enviado para a cozinha", com o número do pedido e o
   total.

Regras do envio:

- **Sem pedido em dobro**: toque duplo ou reenvio depois de uma queda de rede devolvem o mesmo
  pedido.
- **Resposta que não voltou** (a internet caiu no meio do envio): o pedido pode ter chegado. O
  resumo avisa "Não deu para saber se o pedido chegou. Confira a internet e toque em Confirmar de
  novo: ele não é enviado duas vezes." Até o servidor responder, o carrinho fica travado: não muda
  quantidade nem entra prato novo, e a barra do pé mostra "Pedido sem resposta · toque para
  conferir". Sem a trava, o item posto depois sumiria sem aviso, porque o reenvio devolve o pedido
  que já chegou. Qualquer resposta do servidor (enviado ou recusado) destrava.
- **Sem internet com o cardápio aberto**: o cardápio e o carrinho ficam na tela, com o aviso "Sem
  conexão. Esta tela não está atualizando; ela volta sozinha com a internet." no topo. A mesma
  regra vale para Cozinha, Garçom, Lançar pedido e Caixa.
- **Preço que mudou**: se o preço de um produto ou adicional mudou desde que o cardápio abriu, o
  pedido não é enviado. O resumo mostra "O preço de Fatia de queijo mudou para R$ 3,50." com o total
  novo, e o cliente confirma de novo.
- **Produto que saiu**: esgotado, inativado ou sem preço no meio do caminho é tirado do carrinho
  com aviso ("X-Burger não está mais disponível").
- O preço fica gravado no pedido: mudar o preço depois não muda pedido enviado.

## Pelo QR code da comanda (spec 021)

No modo Comanda, o cliente lê o QR code do cartão (`/c/{código}`) e o cardápio abre com
**"Comanda 045"** no topo, no lugar de "Mesa 12". Valem o acesso de 20 minutos, o aviso dos 2
minutos, a tolerância de 15 s e o limite de 10 pedidos acima; o tempo esgotado pede para ler "o QR
code da comanda de novo". O pedido vai para a conta da comanda, sem mesa, e **Meus pedidos**
continua mostrando só os pedidos deste celular. Comanda fechada no caixa, inativa, trocada ou modo
Conta por mesa: as mensagens em [10 — Comandas](10-comandas.md#pedido-pelo-celular).

## Número do pedido

Sequencial por restaurante e por dia (no fuso do restaurante), começando em 1, para a cozinha e o
garçom chamarem.

## Privacidade e segurança

- Nenhum dado pessoal do cliente. O pedido guarda a mesa (ou a comanda) e o acesso de origem.
- O cardápio só mostra dados do restaurante dono da mesa; o restaurante nunca vem do celular.
