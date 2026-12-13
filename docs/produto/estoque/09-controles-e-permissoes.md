# 9. Controles contra perdas e furtos

> **Escopo simplificado (novembro de 2026).** Sem conferência cega e sem contagem, as regras de
> segregação ligadas a elas não se aplicam. Continuam: trilha de auditoria, papéis, perda separada
> de consumo e acerto que só vale com aprovação de um gerente que não seja quem pediu (feature 004). Ver [escopo simplificado](13-decisoes-adotadas.md#escopo-simplificado-novembro-de-2026).

> Fonte: Manual de Referência, seção 7.

Os controles reforçam uns aos outros:

- Um ou dois responsáveis treinados pelo estoque.
- Estoque com acesso controlado.
- Conferência cega.
- Contagem dupla e assinada.
- Política escrita de cortesias e porcionamento: **generosidade não autorizada conta como furto**.
- Trilha de auditoria de quem fez o quê e quando.
- Análise da variância por local, turno e categoria.
- Relatórios de cancelamentos, estornos e descontos fora do padrão.
- Permissões de desconto e de retirar item da conta só para pessoas de confiança.
- Separar "perda" de "consumo" no sistema.

## Papéis e segregação de funções

O sistema usa estes papéis. Um usuário pode ter mais de um, mas o sistema impede as combinações da
última coluna **na mesma operação**.

| Papel | Pode | Não pode acumular com |
|---|---|---|
| Comprador / gerente | Cotação e pedido | Recebimento e aprovação do próprio pedido |
| Estoquista / almoxarife | Recebimento e contagem às cegas | Lançamento da NF e ajuste |
| Administrativo / financeiro | Conferência com a NF e lançamento | Contagem física |
| Chef | Fichas técnicas, porcionamento, perdas, produção | Aprovação dos próprios ajustes |
| Gerente / proprietário | Aprovação de ajustes, análise de CMV e variância | – |

Na primeira versão (features 004 e 007) os papéis fazem:

| Ação | Quem pode |
|---|---|
| Lançar compra | Gerente, estoquista, comprador |
| Lançar perda | Gerente, chef, estoquista |
| Pedir acerto | Gerente, chef, estoquista, comprador |
| Aprovar acerto e estornar | Gerente (nunca o próprio pedido, exceto no modo operação pequena, feature 019) |
| Cadastrar fornecedor, itens e preços, bloquear | Gerente e comprador |
| Definir o aviso de reposição do item (feature 006) | Gerente, chef e comprador |
| Definir o preço de venda do produto (feature 008) | Gerente e chef |
| Ver estoque, produtos, fornecedores, "Repor", "Gráficos" e "Custos" | Todos os papéis, menos o garçom e o caixa |

### Pedidos (features 009 e 010)

O papel **Garçom** (feature 009) vê as telas "Garçom", "Caixa" (só para ler a conta aberta, feature
011) e "Pedidos"; o menu mostra só o que cada papel pode abrir e, ao entrar, cada um cai na primeira
tela do seu menu.

| Ação | Permissão | Quem pode |
|---|---|---|
| Cadastrar, renomear e inativar mesa; trocar QR code; link do tablet da mesa: criar, liberar e trocar (016) | `table.manage` | Gerente |
| Ligar e desligar "Recebendo pedidos pelo QR code" | `ordering.toggle` | Gerente |
| Ver a cozinha e mudar a situação (Em preparo, Pronto) | `order.kitchen` | Gerente, chef |
| Cancelar pedido (com motivo) | `order.cancel` | Gerente, chef |
| Ver prontos e marcar entregue | `order.deliver` | Gerente, chef, garçom |
| Lançar pedido para a mesa, Pedidos da mesa, Pedir de novo (015) | `order.place` | Gerente, caixa, garçom |
| Cancelar o próprio pedido ainda em Recebido (015) | `order.cancel_own` | Gerente, caixa, garçom |
| Consultar pedidos | `order.read` | Gerente, chef, garçom |
| Marcar "Esgotado hoje" | `product.sold_out` | Gerente, chef |
| Ver adicionais | `addon.read` | Gerente, chef |
| Cadastrar e mudar adicionais e preços; quadro "Adicionar e tirar" do produto | `addon.write` | Gerente |
| Tela Cardápio: seções, ordem, foto, descrição, preço de venda, produto novo, "Ver como o cliente" (013) | `menu.write` | Gerente, chef |
| Aparência do cardápio: logo e foto de capa (016); o chef vê, não troca | `menu.appearance` | Gerente |
| Tela Comandas: criar, imprimir, trocar QR code, inativar e reativar comanda (021) | `card.manage` | Gerente |
| Trocar o modo de conta (Conta por mesa ou Comanda) (021) | `tab.mode` | Gerente |

O cliente não tem usuário: o pedido registra a mesa (ou a comanda) e o acesso de origem. Toda
escrita da equipe (mesa, QR code, situação, cancelamento, esgotado, chave, adicional, quadro,
comanda e modo de conta) vai para a trilha de auditoria, e tentativa sem permissão fica registrada
como negada. No modo Comanda (021), lançar pedido na comanda segue `order.place`, e ler a comanda no
caixa e receber seguem as permissões da conta (abaixo). O código do QR code da comanda nunca vai
para o histórico (só a hora da troca). Ver [10 — Comandas](../pedidos/10-comandas.md).

Na tela **Cardápio** (feature 013) vão para a auditoria: criar, renomear, ordenar e apagar seção;
mudar a ordem dos produtos; pôr, trocar e tirar foto; mudar descrição, seção e preço; criar produto
pelo cardápio (criação da ficha, preço e dados do cardápio). Cada registro guarda quem, quando e o
antes e depois; foto aparece no histórico como "Foto" trocada, sem o endereço do arquivo. Ver
[06 — Editar o cardápio](../pedidos/06-editar-o-cardapio.md).

### Conta da mesa (feature 011)

Entra o papel **Caixa**: vê só "Caixa", "Contas" e "Pedidos" (e "Turnos", desde a 014) e entra
direto no Caixa. Ver
[05 — Conta da mesa e caixa](../pedidos/05-conta-da-mesa.md).

| Ação | Permissão | Quem pode |
|---|---|---|
| Ver o Caixa e a conta aberta; imprimir a conta aberta | `tab.read` | Gerente, caixa, garçom |
| Lançar e tirar pagamento; tirar e pôr a taxa da conta; fechar conta | `tab.pay` | Gerente, caixa |
| Contas fechadas: a lista, cada conta fechada e o resumo por forma de pagamento | `tab.history` | Gerente, caixa |
| Reabrir conta (com motivo) | `tab.reopen` | Gerente |
| Configurar a taxa de serviço do restaurante; desconto máximo do caixa (spec 024) | `tab.settings` | Gerente |
| Dar e tirar cortesia; dar, trocar e tirar desconto (spec 024) | `tab.discount` | Gerente, caixa (até o desconto máximo do caixa) |
| Desconto e cortesia sem limite (spec 024) | `tab.discount_any` | Gerente |
| Gerar o erro de teste do monitoramento (Equipe → Monitoramento, spec 027) | `monitoring.test_error` | Gerente |
| Consultar pedidos | `order.read` | Gerente, chef, garçom, caixa |

A baixa do estoque pelo pedido não tem permissão própria: acontece quando quem pode mudar a
situação na cozinha (`order.kitchen`: gerente, chef) toca "Começar preparo", e o estorno ou a perda
do cancelamento, com quem cancela (`order.cancel`). Toda escrita (pagamento, pagamento tirado,
taxa tirada ou posta de volta, fechamento, reabertura com o motivo, taxa do restaurante, venda,
estorno e perda do cancelamento) vai para a trilha de auditoria com quem e quando.

Controles do manual que a 011 atende: tirar pagamento e tirar a taxa da conta ficam registrados com
quem e quando (o pagamento tirado continua visível, riscado); reabrir conta é só do gerente e exige
motivo; a perda de pedido cancelado fica separada da venda.

### Caixa do dia (feature 014)

O caixa passa a ver também "Turnos"; o gerente ganha "Vendas". Ver
[07 — Caixa do dia](../pedidos/07-caixa-do-dia.md).

| Ação | Permissão | Quem pode |
|---|---|---|
| Abrir o caixa, sangria, reforço, tirar sangria ou reforço, contar e fechar o próprio turno | `cash.operate` | Gerente, caixa |
| Contar e fechar o turno aberto por outra pessoa | `cash.close_any` | Gerente |
| Ver o dinheiro esperado do turno aberto | `cash.expected` | Gerente |
| Turnos e o relatório de cada turno | `cash.history` | Gerente, caixa |
| Vendas por forma de pagamento e por produto; planilha | `sales.report` | Gerente |

Lançar e tirar pagamento (`tab.pay`) passam a exigir o caixa aberto. Abrir, sangria, reforço,
tirar lançamento, contar e fechar vão para a trilha de auditoria com quem e quando, além das linhas
próprias, que só recebem inserção.

Controles do manual que a 014 atende: a sangria fica registrada com motivo e comprovante para
assinar; o caixa conta antes de ver o esperado e todas as contagens ficam guardadas; turno fechado
não muda; troco diferente do que ficou na gaveta exige explicação; só o gerente vê o esperado do
turno aberto e fecha o turno de outra pessoa.

### Auditoria e operação pequena (feature 019)

| Ação | Permissão | Quem pode |
|---|---|---|
| Tela **Auditoria** (`/equipe/auditoria`), planilha da auditoria, **Revisão da semana** e o aviso de revisão | `audit.read` | Gerente |
| Ligar e desligar o **modo operação pequena** (`/equipe/operacao-pequena`) | `restaurant.small_operation` | Gerente |

**Auditoria.** Uma tela com tudo o que a equipe fez num período de até 31 dias (dias no fuso do
restaurante; padrão hoje), do mais novo para o mais antigo, 50 por página com o total. Filtros:
pessoa (todos os membros, ativos ou não), tipo de operação e "só tentativas sem permissão"; ficam no
endereço da página. Cada linha mostra quando, quem ("Sistema" ou "Cliente pelo QR code" quando não há
pessoa), o tipo e o nome do registro com link para a tela dele, a ação e o que mudou com os mesmos
textos do histórico de cada registro (token, senha e endereço de arquivo nunca aparecem). "Baixar
planilha" leva o período inteiro com o mesmo filtro (CSV com `;`, como Vendas).

O que mudou diz o acontecimento em português, não só o campo (ensaio de um dia inteiro,
2026-11-29):

- **Pedidos**: o nome é "Pedido 36"; cada mudança de situação tem a sua linha com quem fez
  ("Situação: Recebido → Em preparo", "Pronto → Entregue") e o **cancelamento** traz o motivo e a
  observação ("Situação: Recebido → Cancelado", "Motivo: Produto acabou"). Pedido lançado pela
  equipe mostra o total.
- **Contas da mesa**: "Pagamento lançado: R$ 160,16, Dinheiro (recebido R$ 200,00, troco R$ 39,84)",
  "Pagamento tirado: R$ 145,31, Cartão de débito", "Situação: Aberta → Fechada" e, ao reabrir, o
  motivo.
- **Caixa do dia**: "Troco inicial: R$ 150,00", "Sangria: R$ 100,00, Cofre", "Reforço tirado",
  "Contagem: R$ 258,00" e "Fechou: esperado R$ 260,16, contado R$ 258,00, Falta R$ 2,16" com o que
  ficou na gaveta e a observação.
- **Lançamentos de estoque**: o tipo e a quantidade ("Perda: -0,25"); acerto com "Esperando
  aprovação → Aprovado". **Mesas**: "Tablet: ligado", "link criado".

Tipos de operação: Itens e grupos; Produtos e adicionais; Fornecedores; Lançamentos de estoque
(inclui acertos, estornos e as revisões da semana); Mesas e QR code; Pedidos; Contas da mesa; Caixa do
dia; Cardápio; Equipe e acessos (inclui quem tentou abrir a Auditoria sem permissão); Configurações
do restaurante.

## Proteção do login (spec 023)

Para ninguém descobrir senha por tentativa e erro, nem usar o "esqueci a senha" para encher a caixa
de e-mail de alguém:

| Tela | Limite | Depois do limite |
|---|---|---|
| Entrar | 10 senhas erradas para o mesmo e-mail em 15 minutos, ou do mesmo aparelho/rede em 5 minutos | "Muitas tentativas. Tente de novo em N minutos." |
| Esqueci a senha | 3 e-mails por hora para o mesmo endereço; 5 pedidos por hora da mesma rede | Acima de 3, a tela responde igual e não manda e-mail; acima de 5, pede para esperar |
| Redefinir senha (link do e-mail) | 10 tentativas da mesma rede em 10 minutos | Pede para esperar |
| Criar conta | 5 restaurantes da mesma rede por hora (erro de digitação não conta) | Pede para esperar |
| Aceitar convite | 20 tentativas da mesma rede em 10 minutos | Pede para esperar |

- Login certo não conta: a equipe toda pode entrar pelo Wi-Fi do restaurante na troca de turno.
- A espera acaba sozinha; não há bloqueio permanente de conta.
- A tela nunca diz se um e-mail tem conta: senha errada e e-mail sem conta têm a mesma mensagem e
  a mesma demora.
- Ao criar uma senha nova pelo "esqueci a senha", todos os aparelhos conectados com a senha antiga
  saem e precisam entrar de novo.

### Cadastro e confirmação do e-mail (feature 025)

Quem cria a conta do restaurante vira gerente, mas **só entra depois de confirmar o e-mail** pelo
link que o sistema manda (vale 24 horas). Assim o "Esqueci a senha" do dono sempre chega na caixa
certa, e ninguém fica gerente com o e-mail de outra pessoa. Ver
[ADR 0008](../../sistema/adr/0008-confirmacao-de-email.md).

- A equipe não confirma de novo: aceitar o convite já prova o e-mail. Redefinir a senha pelo link do
  e-mail também confirma.
- Quem tenta entrar sem ter confirmado, com a senha certa, recebe um link novo.
- **Limite**: no máximo 5 e-mails de confirmação por endereço a cada 30 dias (cadastro, **Reenviar
  e-mail** e tentativa de entrar somados). Passou disso, o sistema não manda e avisa.
- O convite para um e-mail digitado errado não é resolvido pela confirmação (quem recebe controla a
  caixa): o gerente vê os convites pendentes com o e-mail na tela Equipe, cancela o convite e desativa
  quem não deveria ter entrado; tudo fica na auditoria.

## Operação pequena

Num restaurante com um gerente só, o acerto que ele mesmo pede ficaria parado para sempre. O
gerente liga o **modo operação pequena** (padrão desligado; ligar e desligar pedem confirmação, usam
a trava de "mudou em outra tela" e vão para a trilha):

- Com o modo ligado, o gerente que pediu o acerto vê **Aprovar** e **Recusar** no próprio pedido. A
  aprovação muda o saldo como um acerto comum e fica marcada como **exceção**: "Aprovado por quem
  pediu (operação pequena)" nos Lançamentos e na trilha. Recusar o próprio pedido também pode e não
  é exceção (não muda saldo).
- Só o gerente aprova, com o modo ligado ou não. Desligar não desfaz exceções já aprovadas; os
  pedidos pendentes voltam a precisar de outro gerente. O modo é lido na mesma transação da
  aprovação, e o banco recusa decisão de quem pediu sem a marca.
- **Revisão semanal das exceções** (no lugar da contagem pelo dono, ver
  [13](13-decisoes-adotadas.md#decisões-da-feature-019-auditoria-e-operação-pequena-2026-11-28)):
  semana de segunda a domingo no fuso do restaurante. Quando uma semana já encerrada tem exceção sem
  revisão, o gerente vê no topo das telas "Há exceções da operação pequena para revisar (semana de
  16/11 a 22/11)." (uma linha por semana, a mais antiga primeiro). A Revisão da semana lista quando,
  quem, item, quantidade, valor, motivo e o saldo atual de cada item, com o total em R$; **Marcar
  como revisada** grava quem, quando e uma observação opcional (até 140 letras), vai para a trilha e
  o aviso some. Uma revisão por semana, que não muda depois.

## Critérios de aceite (para a spec)

- O usuário que lançou um ajuste não consegue aprová-lo (exceto em modo operação pequena, com
  registro). **Feito na 004 e na 019.**
- O usuário que fez a contagem cega de um recebimento não consegue lançar a NF desse recebimento.
  (Fora do escopo: não há contagem cega.)
- Toda escrita registra usuário, data/hora e origem.
- Relatório de auditoria filtra por usuário, período, tipo de operação. **Feito na 019.**
