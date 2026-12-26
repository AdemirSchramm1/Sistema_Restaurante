# Roadmap do produto

Todas as features do OrderMenu, por módulo, em um lugar só (decisão do dono em 2026-12-26). Cada
linha é uma pasta `specs/NNN-nome/` do fluxo Spec Kit. Feature nova entra aqui no mesmo PR da spec.

Situação:

- **Feito**: no `main`, revisada pelo dono no PR, sem lista de aceite pendente.
- **Aguardando aceite do dono**: no `main`; falta o dono conferir a lista "Aceite do dono" no topo
  da spec. Depois disso a spec passa a "aceita" e a linha vira "Feito".
- **Implementada, aguardando revisão**: no `main`, com o status escrito antes desta organização;
  a lista de aceite ainda não foi feita.

As regras de negócio de cada módulo ficam em [`estoque/`](estoque/00-visao-geral.md) e
[`pedidos/`](pedidos/00-visao-geral.md).

## Estoque

| # | Feature | Depende de | Situação | PR | Spec | Entrega |
|---|---|---|---|---|---|---|
| 001 | Cadastros base: grupos, locais, itens | – | Feito | PR #2 e #3 | [specs/001](../../specs/001-cadastros-base/spec.md) | grupos, itens e equipe (locais saíram na 002) |
| 002 | Simplificar o cadastro e retirar os locais | 001 | Aguardando aceite do dono | PR #4, #5 e #6 | [specs/002](../../specs/002-simplificar-cadastro/spec.md) | só nome, grupo, medida e embalagem; sem locais |
| 003 | Produtos: o que o cliente pede e quanto de cada item usa | 002 | Aguardando aceite do dono | PR #7 | [specs/003](../../specs/003-produtos/spec.md) | produtos vendidos e preparos, versões e custo |
| 004 | Entradas, perdas e saldo (livro imutável) e custo médio | 002 | Feito | PR #8 | [specs/004](../../specs/004-entradas-perdas-saldo/spec.md) | compra entra, perda sai com motivo, acerto com aprovação, estorno |
| 005 | Baixa automática por pedido | 003, 004, 009, 010 | Feito | PR #16, dentro da 011 | [sem pasta](#números-sem-pasta-em-specs) | o pedido baixa o estoque no Começar preparo, com adicionais e retiradas; cancelar depois estorna ou vira perda |
| 006 | Alerta de reposição e gráficos | 004 | Aguardando aceite do dono | PR #10 e #11 | [specs/006](../../specs/006-alerta-reposicao/spec.md) | aviso por item, tela Repor com quanto comprar e de quem, gráficos |
| 007 | Fornecedores | 004 | Aguardando aceite do dono | PR #9 | [specs/007](../../specs/007-fornecedores/spec.md) | cadastro, itens e preços, preferido, compra com fornecedor, bloqueio |
| 008 | Painel de custo dos produtos | 003, 004 | Aguardando aceite do dono | PR #12 | [specs/008](../../specs/008-painel-custo-produtos/spec.md) | preço de venda, custo no preço com faixa, tela Custos, "Usado nos produtos" |

## Pedidos, cardápio e conta

| # | Feature | Depende de | Situação | PR | Spec | Entrega |
|---|---|---|---|---|---|---|
| 009 | Pedidos pelo QR code da mesa | 003, 008 | Aguardando aceite do dono | PR #13 e #15 | [specs/009](../../specs/009-pedidos-qr-mesa/spec.md) | mesas e QR codes, cardápio sem login por 20 minutos, cozinha e garçom, esgotado hoje, consulta de pedidos |
| 010 | Adicionar e tirar por botão | 009 | Aguardando aceite do dono | PR #14 e #15 | [specs/010](../../specs/010-adicionais-retiradas/spec.md) | adicionais com preço, retiradas por produto, consumo da linha |
| 011 | Fechar a conta da mesa e baixar o estoque | 009, 010 | Aguardando aceite do dono | PR #16 | [specs/011](../../specs/011-fechamento-conta-mesa/spec.md) | conta com taxa, pagamentos, divisão, imprimir, contas fechadas, reabrir; entrega a 005 |
| 013 | Gerente e chef editam o cardápio | 009, 010, 012 | Aguardando aceite do dono | PR #18, #19 e #22 | [specs/013](../../specs/013-editar-cardapio/spec.md) | seções, ordem, foto, descrição, preço, Ver como o cliente |
| 015 | Garçom lança o pedido da mesa | 009, 010, 013, 014 | Aguardando aceite do dono | PR #23, #24, #28, #29 e #30 | [specs/015](../../specs/015-pedido-pelo-garcom/spec.md) | Lançar pedido, observação, Pedidos da mesa, Pedir de novo, quem lançou |
| 016 | Cardápio com a cara do restaurante e tablet fixo na mesa | 009, 011, 013 | Aguardando aceite do dono | PR #25, #31, #33 e #34 | [specs/016](../../specs/016-cardapio-tablet-mesa/spec.md) | logo e capa, mais pratos por tela, carrinho à vista, tablet da mesa |
| 021 | Comanda individual | 011, 014, 015, 016 | Feito | PR #46 e correções #48 a #60 | [specs/021](../../specs/021-comanda-individual/spec.md) | conta por pessoa com cartão e QR code; Comanda é o padrão desde o PR #49 |
| 024 | Desconto e cortesia na conta | 011, 014 | Implementada (spec ainda diz "em implementação") | PR #79 | [specs/024](../../specs/024-desconto-cortesia/spec.md) | desconto e cortesia na conta, com motivo |
| 028 | Limite de requisições | 009, 021 | Implementada, aguardando revisão | PR #93 | [specs/028](../../specs/028-limite-de-requisicoes/spec.md) | leituras do QR code e 10 pedidos por acesso, com várias instâncias |

## Caixa, auditoria e operação

| # | Feature | Depende de | Situação | PR | Spec | Entrega |
|---|---|---|---|---|---|---|
| 014 | Abrir e fechar o caixa do dia | 011 | Aguardando aceite do dono | PR #20, #21 e #26 | [specs/014](../../specs/014-fechamento-caixa/spec.md) | troco, sangria e reforço, contagem sem ver o esperado, Turnos e Vendas |
| 019 | Operação pequena e relatório de auditoria | 004, 018 | Feito | PR #37 | [specs/019](../../specs/019-operacao-pequena-auditoria/spec.md) | tela Auditoria, gerente único aprova o próprio acerto como exceção, revisão semanal |

## Plataforma, segurança e qualidade

Features que valem para o sistema inteiro: aparência, velocidade, testes, login e monitoramento.

| # | Feature | Depende de | Situação | PR | Spec | Entrega |
|---|---|---|---|---|---|---|
| 012 | Nova cara, padrões do front, limpeza e desempenho | 011 | Aguardando aceite do dono | PR #17 | [specs/012](../../specs/012-nova-cara-e-desempenho/spec.md) | menu por área, telas no mesmo padrão, menos consultas; cores trocadas na 022 |
| 018 | Validar estoque, conta e pedido com 100% de mutação | 004 a 016 | Aguardando aceite do dono | PR #36 | [specs/018](../../specs/018-validar-estoque-conta/spec.md) | mutação 100% no domínio, portões de cobertura, telas da operação |
| 020 | Acelerar telas e ações da equipe | 012 | Feito | PR #45 e correções #61 a #64 | [specs/020](../../specs/020-acelerar-telas-e-acoes/spec.md) | menos idas ao banco, carimbo antes de atualizar, aviso de falha de rede |
| 022 | Identidade visual OrderMenu | 012 | Feito | PR #47 e correções #65 a #67 | [specs/022](../../specs/022-identidade-ordermenu/spec.md) | nome, logo, paleta e fontes do manual de marca |
| 023 | Proteção do login contra força bruta | – | Implementada, aguardando revisão | PR #77 | [specs/023](../../specs/023-protecao-forca-bruta/spec.md) | limite de tentativas no login, esqueci a senha, cadastro e convite |
| 025 | Confirmar o e-mail do dono no cadastro | – | Implementada (spec ainda diz "em implementação") | PR #78 | [specs/025](../../specs/025-confirmar-email-do-dono/spec.md) | e-mail confirmado antes de usar a conta (ADR 0008) |
| 026 | Portão de cobertura dos casos de uso e do SQL | 018 | Implementada, aguardando revisão | PR #80 | [specs/026](../../specs/026-portao-casos-de-uso/spec.md) | todo caso de uso e repositório num portão de 100% |
| 027 | Avisar quando o sistema der erro | – | Implementada, aguardando revisão | PR #91 | [specs/027](../../specs/027-avisar-erros/spec.md) | Sentry e aviso por e-mail (ADR 0009); falta ligar em produção |

## Números sem pasta em `specs/`

- **005 — Baixa automática por pedido.** Foi planejada no roadmap do estoque como feature própria,
  mas a baixa só faz sentido quando o pedido existe e a conta fecha. O dono pediu, em 2026-11-11,
  para fechar a conta da mesa e o ciclo do pedido de uma vez, e a baixa entrou na
  [spec 011](../../specs/011-fechamento-conta-mesa/spec.md) (US4 e US5; PR #16). Por isso não existe
  `specs/005-…`; os documentos que citam "feature 005" falam da baixa feita na 011
  ([13-decisoes-adotadas](estoque/13-decisoes-adotadas.md), linha "Conta e baixa juntas").
- **017 — Dados de demonstração.** Em 2026-11-25 o dono pediu um banco cheio "como se fosse um
  dono de restaurante" para testar. Saiu o comando `pnpm db:seed` (um restaurante de exemplo com
  semanas de pedidos, contas e turnos), no PR #35. O dono decidiu que esse comando **não vai para o
  `main`**: o PR #35 foi fechado sem merge em 2026-11-26 e o código ficou só no branch
  `claude/project-thread-aqruai` (a versão atualizada com o `main` em 2026-12-04 está em
  `claude/project-thread-nygd30`). Como o número já tinha sido usado nesse branch, a feature
  seguinte virou 018 ([specs/018](../../specs/018-validar-estoque-conta/spec.md), seção Decisões). Os
  relatórios de validação que falam em "seed da 017" usam esse branch.

## Fora do roadmap por decisão do dono

Contagem de estoque (inventário), registros sanitários (temperatura, validade, alérgenos),
conferência cega, fiscal e locais de armazenamento
([13-decisoes-adotadas](estoque/13-decisoes-adotadas.md#escopo-simplificado-novembro-de-2026)).
