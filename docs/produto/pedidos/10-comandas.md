# 10. Comandas (conta por pessoa)

Cada cliente recebe na entrada uma **comanda**: um cartão com número e QR code. Todo pedido é
lançado na comanda, e o cliente paga no caixa só o que consumiu, mostrando o cartão. É o **padrão**
do restaurante novo: o cliente sempre entra, pega a comanda e senta na mesa. O modo **Conta por
mesa** continua igual, como opção. Spec
[021](../../../specs/021-comanda-individual/spec.md).

```text
Cliente entra ──► pega a Comanda 045 ──► senta em qualquer mesa
                                            │
            garçom (câmera ou número), tablet da mesa (câmera) ou celular (QR code do cartão)
                                            │
            1º pedido abre a conta da comanda ──► Cozinha ──► Garçom ──► cliente
                                            │
            Caixa lê o cartão ──► recebe ──► fecha ──► a comanda volta a ficar livre
```

## Modo de conta

Na tela **Comandas** (só o gerente, `tab.mode`), quadro **Modo de conta**:

| Modo | Como funciona |
|---|---|
| **Conta por mesa** | Uma conta por mesa: o cliente pede pelo QR code da mesa e a mesa paga junta. Tudo como nos capítulos 1 a 9 |
| **Comanda** (padrão) | Uma conta por pessoa, na comanda que ela recebe na entrada: garçom, tablet e celular lançam na comanda, e o caixa recebe pela comanda |

- O restaurante novo já começa no modo Comanda (desde 2026-12-04): antes do primeiro cliente, crie e
  imprima as comandas nesta tela. O restaurante que já existia continua no modo em que estava.
- No modo Comanda sem nenhuma comanda, nenhum pedido entra, e cada um vê o motivo (validação B1.6,
  2026-12-09). Tudo some quando a primeira comanda é criada ou quando o modo volta para Conta por
  mesa, sem ninguém atualizar a tela à mão no tablet (a checagem de 10 s tira o aviso).

| Quem | Onde | O que vê |
|---|---|---|
| Gerente | Topo de todas as telas, menos a tela Comandas (que já mostra "Nenhuma comanda ainda." e o formulário) | "O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra. Crie as comandas ou troque para Conta por mesa." e o link **Ir para Comandas** |
| Caixa e garçom | Topo de todas as telas, sem link (só o gerente cria comandas e troca o modo) | "O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra. Chame o gerente para criar as comandas." |
| Garçom (e quem lança pedido) | **Enviar pedido** no Lançar pedido: não abre a leitura da comanda e o carrinho fica | "O restaurante ainda não tem comandas, então nenhum pedido entra. Chame o gerente para criar as comandas." |
| Cliente no tablet | Por cima do cardápio, desde que a página abre, como a mesa inativa | "O restaurante ainda não tem comandas e não está recebendo pedidos. Chame o gerente." |
| Cliente no celular | QR code da mesa, ou o cardápio que já estava aberto quando o modo virou Comanda | A mesma do tablet, no lugar de "Use o QR code da sua comanda para pedir." |

- Cozinha, estoque e administrativo não veem o aviso: não lançam pedido.
- **Trocar para Comanda** (ou **Trocar para Conta por mesa**) pede confirmação e diz o que muda.
- A troca é recusada enquanto houver qualquer conta aberta, de mesa ou de comanda: "Feche todas as
  contas antes de trocar o modo."
- Trocar o modo encerra os acessos de celular abertos (os 20 minutos do QR code). Quem estava com o
  cardápio aberto vê, no próximo toque, a mensagem do modo novo. Os tablets continuam ligados.
- A troca vai para a auditoria: de, para, quem e quando.

No modo Conta por mesa, a tela Comandas abre pela tela **Mesas** ("Comandas e modo de conta"), e o
menu não muda. No modo Comanda, **Comandas** aparece no menu do gerente, logo depois de Mesas.

## Criar e imprimir

Tela **Pedidos → Comandas** (só o gerente, `card.manage`):

1. **Criar comandas** de um número a outro, de 1 a 9999, até 500 de uma vez. Cria as que faltam e
   diz quais já existiam: "10 comandas criadas. Já existiam: 45 a 50."
2. O número é único no restaurante (ativas e inativas) e aparece com pelo menos 3 dígitos:
   "Comanda 045", "Comanda 1234".
3. Cada comanda tem um QR code com um código aleatório, que não se deduz do número nem de outra
   comanda. O QR code é o endereço `/c/{código}`: o celular do cliente abre direto.
4. **Imprimir comandas** (todas as ativas, uma faixa "Da comanda … até a comanda", ou uma só pelo
   **Imprimir** da linha): folha com o cartão de cada comanda (QR code, "Comanda 045" e o nome do
   restaurante), no padrão da folha de mesas. **Baixar imagem** baixa o SVG de uma comanda.

## Situação, troca do QR code e inativar

A lista mostra cada comanda com a situação em texto: **Livre**, **Em uso · R$ 64,90** (conta aberta,
com o total) ou **Inativa**. Filtro por situação (Todas, Livres, Em uso, Inativas) e busca pelo
número.

| Ação | Quando | O que acontece |
|---|---|---|
| **Trocar QR code** | Cartão copiado ou fotografado | Pede confirmação: "O cartão impresso desta comanda vai parar de funcionar." O código antigo para na hora ("Comanda inválida.") e os acessos de celular abertos pelo cartão antigo acabam. Imprima o cartão novo |
| **Inativar** | Cartão perdido ou quebrado | Pede confirmação. A comanda não aceita pedido novo ("Comanda 045 inativa. Use outra comanda."), mas a conta aberta dela continua no Caixa até fechar |
| **Reativar** | O cartão voltou | Pede confirmação e a comanda volta a aceitar pedidos |

Criar, trocar QR code, inativar e reativar vão para a auditoria com quem e quando. O código do QR
code **nunca** aparece no histórico (só a hora da troca).

## Pedido pelo garçom

Lançar pedido ([capítulo 8](08-lancar-pedido.md)) → mesa → carrinho → **Enviar pedido**. No modo
Comanda, antes do resumo, a etapa **Leia a comanda do cliente**:

- a **câmera traseira** lê o cartão;
- ou **Número da comanda** e **Usar o número**;
- ou uma das **Comandas abertas nesta mesa** ("Comanda 045 · R$ 64,90"), as que já pediram aqui.

Depois, o resumo **Conferir: Mesa 12 · Comanda 045** com as linhas e o total → **Confirmar**. Tocar
duas vezes lança um pedido só, e o aviso de pedido parecido continua olhando os pedidos da mesa.
Deu certo: "Pedido 5 enviado para a cozinha · Mesa 12 · Comanda 045 · R$ 68,00".

- O primeiro pedido numa comanda livre abre a conta dela; os seguintes entram na mesma conta, de
  qualquer mesa e de qualquer canal.
- Comanda recusada diz o porquê e a etapa continua, com o carrinho como estava: "Comanda inválida."
  (código desconhecido ou de outro restaurante), "Não existe a Comanda 999.", "Comanda 045 inativa.
  Use outra comanda.", "Este QR code não é de uma comanda." (QR code de mesa ou de outro site).
- Conta da comanda fechada enquanto o garçom montava o carrinho: o pedido abre uma conta nova e
  avisa "A conta anterior desta comanda foi fechada. Este pedido abriu uma conta nova."
- Câmera negada ou sem câmera: a mensagem diz o motivo e o número continua ali.
- Erro do aparelho ao ler um quadro não para a câmera: ela tenta o próximo. Erro em todos os
  quadros por 3 s (o leitor não funciona no aparelho) desliga a câmera com "Não foi possível usar
  a câmera." e o número continua ali.

Na grade de mesas, "Ocupada · R$ 120,00" vira **"2 comandas · R$ 120,00"**: quantas comandas abertas
pediram nesta mesa e a soma dos pedidos delas lançados aqui. **Pedidos da mesa** mostra esses
pedidos, cada um com a comanda, e **Comandas nesta mesa** com o total e **Ver conta** de cada uma.

## Pedido pelo tablet da mesa

O tablet ([capítulo 9](09-tablet-da-mesa.md)) continua ligado à mesa, sem prazo e sem limite de
pedidos. No modo Comanda:

1. Carrinho → **Enviar pedido** → **Leia a sua comanda**: "Mostre o QR code da sua comanda para a
   câmera" (câmera da frente).
2. Lida a comanda: **Enviar para a Comanda 045?** com o pedido, **Confirmar** e **Cancelar** (evita
   cartão errado). Confirmado, o pedido vai para a comanda, com a mesa do tablet.
3. Sem leitura em 60 s, ou 60 s parado na pergunta, volta ao carrinho sem perder nada. Câmera negada,
   ausente ou com erro em todos os quadros por 3 s: "Não foi possível usar a câmera. Chame um
   garçom." O tablet **não** aceita número digitado.
4. Cada envio lê a comanda de novo: o tablet não guarda a comanda do envio anterior.
5. **Pedidos enviados** pede a leitura de uma comanda e mostra só os pedidos da conta aberta dela, de
   qualquer canal; volta ao cardápio com **Voltar** ou depois de 60 s sem toque. Sem leitura, nada
   aparece (o tablet atende várias comandas).
6. Fechar uma comanda não manda o tablet para as boas-vindas. As regras de inatividade continuam; a
   leitura e a confirmação contam como toque.

## Pedido pelo celular

O cliente lê o QR code do cartão com o celular e abre o cardápio daquela comanda. O topo mostra
**"Comanda 045"** no lugar de "Mesa 12", e o pedido vai para a comanda **sem mesa** (o garçom entrega
chamando pela comanda). Valem as regras do QR code da mesa ([capítulo 2](02-cardapio-do-cliente.md)):
20 minutos fixos desde a leitura, aviso faltando 2 minutos, até 10 pedidos por leitura, uma nova
leitura encerra a anterior e a chave "Recebendo pedidos pelo QR code" vale. **Meus pedidos** mostra
os pedidos feitos neste celular. Cada comanda aceita **até 10 leituras novas por hora**; acima disso o
celular que ainda tem um acesso aberto dela continua pedindo, e os outros ouvem quanto esperar
([limite de leituras](02-cardapio-do-cliente.md#limite-de-leituras-do-qr-code-spec-028)).

| Situação | O celular mostra |
|---|---|
| Comanda fechada no caixa (a qualquer hora) | "Esta comanda foi fechada." |
| Comanda inativa | "Esta comanda não está recebendo pedidos. Chame um garçom." |
| Código desconhecido ou trocado (Trocar QR code) | "Comanda inválida. Chame um garçom." |
| Restaurante no modo Conta por mesa | "O restaurante não usa comandas agora. Chame um garçom." |
| 20 minutos acabaram | "Seu tempo acabou. Escaneie o QR code da comanda de novo para continuar." |
| QR code da **mesa** no modo Comanda | "Use o QR code da sua comanda para pedir." |
| QR code da **mesa** no modo Comanda sem nenhuma comanda | "O restaurante ainda não tem comandas e não está recebendo pedidos. Chame o gerente." |
| Mais de 10 leituras da comanda na última hora, sem acesso aberto neste celular | "Muitas leituras deste QR code agora. Escaneie de novo em N minutos ou chame um garçom." |

Quem não tem o código certo recebe sempre a mesma resposta, "Comanda inválida. Chame um garçom.":
código desconhecido, trocado, de outro restaurante ou o número da comanda no lugar do código. A
comanda inativa e o modo Conta por mesa são a exceção: como só quem tem o cartão chega a elas, o
celular mostra o motivo, para o cliente e o garçom saberem o que fazer. Nenhuma das duas mostra o
número da comanda. Decisão do dono em 2026-12-09 ([ADR 0007](../../sistema/adr/0007-qr-code-da-comanda.md)).

## Caixa

Tela **Caixa** no modo Comanda: o campo **Ler comanda** fica com o foco e recebe o leitor USB (ele
digita o endereço do QR code e o Enter). Também dá para tocar em **Câmera** (a traseira) ou digitar o
número e **Abrir**. Abre a conta da comanda, com os pedidos, subtotal, serviço, total, pago e falta.
Embaixo do campo: "Passe a comanda no leitor, use a câmera ou digite o número." O texto fala em
comanda, não em cartão, porque a mesma tela tem as formas Cartão de crédito e Cartão de débito.

O leitor USB funciona com o foco em qualquer lugar do Caixa e da conta da comanda: o caixa não
precisa clicar antes no campo. O sistema reconhece a leitura pela rajada de teclas (bem mais rápida
que uma pessoa digitando) com o endereço do cartão e o Enter. Se o foco estava num campo (o **Valor**
do pagamento, por exemplo), o que o leitor escreveu sai dele e o Enter da leitura não lança nada: só
abre a conta da comanda lida. Na conta de uma comanda, passar o cartão de outro cliente abre a conta
dele.

- Embaixo, as **comandas com conta aberta**, a mais antiga primeiro: "Comanda 045", onde pediu
  ("Mesas 12 e 14 · celular"), há quanto tempo, total, falta e pedidos não entregues. O número
  digitado mostra só aquela comanda, pelo número inteiro, como na tela Comandas: "45" mostra a 045,
  não a 145.
- Pagamento, troco, dividir, tirar a taxa, tirar pagamento, imprimir, fechar e reabrir seguem as
  regras do [capítulo 5](05-conta-da-mesa.md), com o turno do [capítulo 7](07-caixa-do-dia.md).
  Fechar continua exigindo falta R$ 0,00 e todos os pedidos entregues ou cancelados.
- Fechar libera a comanda: "Conta da Comanda 045 fechada. A comanda está livre para o próximo
  cliente." O próximo pedido nela abre uma conta nova, vazia, e os celulares que estavam com o
  cardápio dela aberto passam a ver "Esta comanda foi fechada."
- Comanda livre lida no caixa: "Comanda 045 sem consumo." Comanda inválida: "Comanda inválida."
- Reabrir a conta de uma comanda que já abriu outra: "A comanda já tem outra conta aberta. Feche-a
  antes."
- **Contas fechadas**, **Vendas** e **Fechar caixa** mostram e filtram pela comanda. Os totais por
  forma de pagamento e do turno não mudam. O aviso do fechamento do caixa fala em comandas: "3
  comandas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno."

## De onde veio o pedido

Cozinha, Garçom, Pedidos, a conta e Lançamentos do estoque mostram a origem:

| Canal | Texto |
|---|---|
| Garçom | "Mesa 12 · Comanda 045" (e quem lançou, como no capítulo 8) |
| Tablet | "Mesa 12 · tablet · Comanda 045" |
| Celular | "Comanda 045 · celular" |

## Casos-limite

- **Dois primeiros pedidos ao mesmo tempo** na mesma comanda livre (garçom e tablet): abrem uma
  conta só.
- **Pedido no instante do fechamento**: ou entra na conta antes (e o fechamento é recusado: "A conta
  mudou. Confira de novo."), ou abre a conta nova. Nunca fica fora de conta.
- **Troca de modo junto com um pedido**: ou o pedido abre a conta antes e a troca é recusada, ou a
  troca vem antes e o pedido é recusado sem gravar nada. O garçom e o tablet veem "O restaurante
  trocou o modo de conta. Atualize a tela e envie de novo."; o celular, a mensagem do modo novo.
- **Mesmo cartão, duas pessoas** (foto do cartão): os pedidos caem na mesma comanda. É um risco
  aceito pelo dono; **Trocar QR code** resolve. Desde a spec 028 a foto rende no máximo 10 leituras
  por hora (100 pedidos), em vez de leituras sem fim; quem fotografou pode gastar as leituras da
  hora e o dono do cartão, sem acesso aberto, ouve "Muitas leituras…": o garçom lança o pedido e o
  gerente troca o QR code, que começa uma contagem nova.
- **Comanda inativada com conta aberta**: continua no Caixa até fechar; não aceita pedido novo.
- **Cartão de outro restaurante** lido no garçom, no tablet, no caixa ou no celular: "Comanda
  inválida." (a mesma resposta do código desconhecido; nada vaza do outro restaurante).
- **Mesa inativada** no modo Comanda: o garçom e o tablet dessa mesa recebem "A Mesa 7 foi
  inativada. Fale com o gerente." como hoje; as comandas abertas não mudam.

## Quem pode

| O que | Quem |
|---|---|
| Tela Comandas: criar, imprimir, trocar QR code, inativar e reativar (`card.manage`) | Gerente |
| Trocar o modo de conta (`tab.mode`) | Gerente |
| Lançar pedido na comanda (`order.place`) | Gerente, caixa, garçom |
| Ler a comanda no caixa e receber | As permissões da conta ([capítulo 5](05-conta-da-mesa.md)) |
