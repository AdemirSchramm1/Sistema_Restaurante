# Módulo de Estoque — Visão geral

> Fonte principal: Manual de Referência "Estoque de Restaurante — O que armazenar, como cadastrar
> e como fazer funcionar" (outubro de 2026). O manual consolida material acadêmico (UFPR, UFPB,
> UFMS, Demetra/UERJ), Sebrae, normas sanitárias (Anvisa, CVS/SP), fontes contábeis e fiscais e
> documentação de sistemas de gestão. **As estruturas propostas são sínteses das fontes, não
> padrões oficiais.** Conteúdo de fornecedores de software serve como retrato da prática, não norma.

> **Escopo simplificado (novembro de 2026).** O sistema não controla temperatura, validade,
> alérgenos, fiscal nem contagem de estoque. O estoque **baixa sozinho conforme os clientes pedem
> os produtos**. Detalhes em
> [13-decisoes-adotadas](13-decisoes-adotadas.md#escopo-simplificado-novembro-de-2026).

## Para que serve

O estoque responde a uma pergunta gerencial: **por que o CMV real ficou diferente do CMV
teórico?** Os melhores operadores mantêm essa diferença em ~1 p.p.; 3 p.p. já pede investigação.
A faixa de CMV mais citada no Brasil vai de 25% a 35% do faturamento (até 40% à la carte). Em 2026,
23% dos bares e restaurantes operavam no prejuízo (Abrasel) — controle de custo é urgente.

## Os cinco dados mestres

| Dado mestre | Documento |
|---|---|
| Itens (nome, grupo, medida, embalagem de compra, custos) | [01-grupos-de-itens](01-grupos-de-itens.md), [02-cadastro-de-itens](02-cadastro-de-itens.md) |
| Fornecedores | [03-fornecedores](03-fornecedores.md) |
| Produtos (o que o cliente pede e quanto de cada item usa) | [04-fichas-tecnicas](04-fichas-tecnicas.md) |
| Movimentações | [06-movimentacoes](06-movimentacoes.md) |

## O ciclo fechado

Produto cadastrado com as quantidades → compra → entrada no estoque → **baixa automática a cada
pedido** → registro de perdas. Detalhes em [08-ciclo-operacional](08-ciclo-operacional.md)
(as etapas de contagem e conferência sanitária desse documento estão fora do escopo).

## Demais documentos

- [09-controles-e-permissoes](09-controles-e-permissoes.md) — papéis e segregação de funções.
- [10-indicadores](10-indicadores.md) — CMV, variância, giro, acurácia e outros.
- [13-decisoes-adotadas](13-decisoes-adotadas.md) — onde as fontes divergem e o que adotamos.

## Roadmap

Ordem sugerida, seguindo a prioridade de implantação do manual. Cada linha vira uma feature no
Spec Kit (`specs/NNN-nome/`). "Aguardando aceite do dono" quer dizer que a feature está no `main`
e falta o dono conferir a lista "Aceite do dono" no topo da spec; depois disso a spec passa a
"aceita". A tabela também lista as features de pedidos, operação e plataforma que mexem no estoque
ou no sistema inteiro, até que elas tenham um roadmap próprio.

| # | Feature | Depende de | Entrega |
|---|---|---|---|
| 001 | Cadastros base: grupos, locais, itens | – | Feito (PR #2 e #3) |
| 002 | Simplificar o cadastro e retirar os locais | 001 | Implementada, aguardando aceite do dono (PR #4, #5 e #6; [specs/002](../../../specs/002-simplificar-cadastro/spec.md)): só nome, grupo, medida e embalagem; sem locais |
| 003 | **Produtos**: o que o cliente pede e quanto de cada item usa | 002 | Implementada, aguardando aceite do dono (PR #7; [specs/003](../../../specs/003-produtos/spec.md)): produtos vendidos e preparos, versões e custo |
| 004 | Entradas, perdas e saldo (livro imutável) + custo médio | 002 | Feito (PR #8): compra entra, perda sai com motivo, acerto com aprovação, estorno |
| 005 | Baixa automática por pedido | 003, 004, 009, 010 | Feito junto com a 011, sem pasta própria em `specs/` (ver [números sem pasta](#números-sem-pasta-em-specs)) ([docs](06-movimentacoes.md#venda-pelo-pedido-feature-011)): o pedido baixa o estoque quando a cozinha começa o preparo, pela versão do produto no envio, com adicionais e retiradas; a venda pode deixar o saldo negativo, com aviso; cancelar depois do preparo estorna ou vira perda "Pedido cancelado" |
| 006 | Alerta de reposição e gráficos | 004 | Implementada, aguardando aceite do dono (PR #10 e #11; [specs/006](../../../specs/006-alerta-reposicao/spec.md)): aviso por item, tela Repor com quanto comprar e de quem, gráficos do que mais e menos saiu |
| 007 | Fornecedores | 004 | Implementada, aguardando aceite do dono (PR #9; [specs/007](../../../specs/007-fornecedores/spec.md)): cadastro comercial, itens e preços, preferido, compra com fornecedor, bloqueio |
| 008 | Painel de custo dos produtos | 003, 004 | Implementada, aguardando aceite do dono (PR #12; [specs/008](../../../specs/008-painel-custo-produtos/spec.md)): preço de venda, custo no preço com faixa, sobra, o que mais pesa, tela Custos e "Usado nos produtos" no item |
| 009 | Pedidos pelo QR code da mesa | 003, 008 | Implementada, aguardando aceite do dono (PR #13 e #15; [docs](../pedidos/00-visao-geral.md)): mesas e QR codes, cardápio sem login aberto por 20 minutos desde a leitura, telas da cozinha e do garçom, esgotado hoje, consulta de pedidos, papel Garçom |
| 010 | Adicionar e tirar por botão | 009 | Implementada, aguardando aceite do dono (PR #14 e #15; [docs](../pedidos/04-adicionar-e-tirar.md)): adicionais com preço do gerente, retiradas por produto, só botões (sem observação livre), consumo da linha |
| 011 | Fechar a conta da mesa e baixar o estoque | 005, 009, 010 | Implementada, aguardando aceite do dono (PR #16; [docs](../pedidos/05-conta-da-mesa.md)): conta da mesa com taxa de serviço, pagamentos, divisão, fechar e liberar a mesa, imprimir, contas fechadas com resumo por forma de pagamento, reabrir (gerente), papel Caixa; baixa do estoque pelos pedidos (entrega a 005) |
| 012 | Nova cara, padrões do front, limpeza e desempenho | 011 | Implementada, aguardando aceite do dono (PR #17; [specs/012](../../../specs/012-nova-cara-e-desempenho/spec.md), [padrões do front](../../sistema/03-padroes-do-front.md)): menu lateral por área, telas com o mesmo cabeçalho, tabelas e avisos, menos consultas ao banco; as cores foram trocadas depois pela 022 |
| 013 | Gerente e chef editam o cardápio | 009, 010, 012 | Implementada, aguardando aceite do dono (PR #18, #19 e #22; [docs](../pedidos/06-editar-o-cardapio.md)): seções, ordem, foto, descrição, preço e produto novo numa tela só, Ver como o cliente no celular e no tablet |
| 014 | Abrir e fechar o caixa do dia | 011 | Implementada, aguardando aceite do dono (PR #20, #21 e #26; [specs/014](../../../specs/014-fechamento-caixa/spec.md), [produto](../pedidos/07-caixa-do-dia.md)): turno do caixa com troco inicial, pagamento sempre num turno, sangria e reforço, contagem antes de ver o esperado, relatório do turno, tela Vendas por forma de pagamento e por produto |
| 015 | Garçom lança o pedido da mesa | 009, 010, 013, 014 | Implementada, aguardando aceite do dono (PR #23, #24, #28, #29 e #30; [docs](../pedidos/08-lancar-pedido.md)): Lançar pedido pela mesa, observação para a cozinha, Pedidos da mesa, cancelar o próprio pedido, Pedir de novo, quem lançou cada pedido |
| 016 | Cardápio com a cara do restaurante e tablet fixo na mesa | 009, 011, 013 | Implementada, aguardando aceite do dono (PR #25, #31, #33 e #34; [specs/016](../../../specs/016-cardapio-tablet-mesa/spec.md)): logo e capa no topo, mais pratos por tela no celular e no tablet, carrinho sempre à vista, link de tablet por mesa que fica aberto sem prazo e volta sozinho às boas-vindas ([09 — Tablet da mesa](../pedidos/09-tablet-da-mesa.md)) |
| 017 | Dados de demonstração (`pnpm db:seed`) | – | Fora do `main` por decisão do dono (ver [números sem pasta](#números-sem-pasta-em-specs)) |
| 018 | Validar o estoque, a conta e o pedido com 100% de mutação | 004 a 016 | Implementada, aguardando aceite do dono (PR #36; [specs/018](../../../specs/018-validar-estoque-conta/spec.md)): mutação 100% em todo o domínio, portões `test:billing`, `test:stock` e `test:orders`, testes de tela da operação; data inexistente recusada e medida de item usado em produto só muda dentro da família ([02](02-cadastro-de-itens.md)) |
| 019 | Operação pequena e relatório de auditoria | 004, 018 | Feito (PR #37; [specs/019](../../../specs/019-operacao-pequena-auditoria/spec.md), [09](09-controles-e-permissoes.md)): tela Auditoria com filtros e planilha, gerente único aprova o próprio acerto como exceção, revisão semanal das exceções |
| 020 | Acelerar telas e ações da equipe | 012 | Feito (PR #45 e as correções da validação, #61 a #64; [specs/020](../../../specs/020-acelerar-telas-e-acoes/spec.md), [desempenho](../../sistema/04-desempenho.md)): menos idas ao banco por tela e ação, carimbo antes de atualizar, aviso quando a ação falha na rede |
| 021 | Comanda individual | 011, 014, 015, 016 | Feito (PR #46 e as correções #48 a #60; [docs](../pedidos/10-comandas.md)): conta por pessoa com cartão numerado e QR code, modo Comanda ou Conta por mesa (Comanda é o padrão desde o PR #49), caixa que lê o cartão; a baixa do estoque continua pelo pedido |
| 022 | Identidade visual OrderMenu | 012 | Feito (PR #47 e as correções #65 a #67; [specs/022](../../../specs/022-identidade-ordermenu/spec.md), [padrões do front](../../sistema/03-padroes-do-front.md)): nome OrderMenu, logo, paleta e fontes do manual de marca, cores de status na cozinha |

### Números sem pasta em `specs/`

- **005 — Baixa automática por pedido.** Foi planejada aqui como feature própria, mas a baixa só
  faz sentido quando o pedido existe e a conta fecha. O dono pediu, em 2026-11-11, para fechar a
  conta da mesa e o ciclo do pedido de uma vez, e a baixa entrou na
  [spec 011](../../../specs/011-fechamento-conta-mesa/spec.md) (US4 e US5; PR #16). Por isso não existe
  `specs/005-…`; os documentos que citam "feature 005" falam da baixa feita na 011
  ([13-decisoes-adotadas](13-decisoes-adotadas.md), linha "Conta e baixa juntas").
- **017 — Dados de demonstração.** Em 2026-11-25 o dono pediu um banco cheio "como se fosse um
  dono de restaurante" para testar. Saiu o comando `pnpm db:seed` (um restaurante de exemplo com
  semanas de pedidos, contas e turnos), no PR #35. O dono decidiu que esse comando **não vai para o
  `main`**: o PR #35 foi fechado sem merge em 2026-11-26 e o código ficou só no branch
  `claude/project-thread-aqruai` (a versão atualizada com o `main` em 2026-12-04 está em
  `claude/project-thread-nygd30`). Como o número já tinha sido usado nesse branch, a feature
  seguinte virou 018 ([specs/018](../../../specs/018-validar-estoque-conta/spec.md), seção Decisões). Os
  relatórios de validação que falam em "seed da 017" usam esse branch.

Fora do roadmap por decisão do dono: contagem de estoque (inventário), registros sanitários,
conferência cega, fiscal e locais de armazenamento (o saldo é um só por item).
