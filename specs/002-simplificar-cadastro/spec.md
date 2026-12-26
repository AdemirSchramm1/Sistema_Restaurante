# Feature 002 — Simplificar o cadastro de itens e retirar os locais

**Branch**: `002-simplificar-cadastro` · **Criada**: 2026-11-01 · **Status**: implementada (aguardando aceite do dono), PR #4, #5 e #6

## Aceite do dono

Feature no `main` (PR #4, #5 e #6). Para dar o aceite, rode o app da `main`, entre como gerente (ou no papel indicado) e confira cada história. Quando todas estiverem certas, troque o status para "aceita".

- [ ] **Cadastrar um item de primeira (US1)**: Estoque › Itens › Novo item. O formulário tem os blocos "O que é", "Em que medida você controla este item?" e "Como você compra? (opcional)", cada campo com rótulo e exemplo; salvar um item com só nome, grupo e medida.
- [ ] **Sem locais (US3)**: o menu não tem "Locais"; a página do item não pergunta onde fica guardado e a lista de Itens não filtra por local.
- [ ] **Depois de criar a conta**: a pessoa nova cai em Itens.

## Contexto

O dono do produto testou a feature 001 e achou o cadastro "complexo demais": a tela pedia
temperatura, validade, alérgenos, dados fiscais e contagem, e a parte de unidades (compra, estoque,
receita, fator, conversão) era confusa. Decisão registrada em
[13-decisoes-adotadas](../../docs/produto/estoque/13-decisoes-adotadas.md#escopo-simplificado-novembro-de-2026).

Regras de negócio: [02-cadastro-de-itens](../../docs/produto/estoque/02-cadastro-de-itens.md) e
[13-decisoes-adotadas](../../docs/produto/estoque/13-decisoes-adotadas.md).

## Histórias

### US1 — Cadastrar um item entendendo cada campo de primeira (P1)

Como dono do restaurante, quero cadastrar um item respondendo três perguntas simples, para não
precisar saber termos técnicos.

**Cenários**

1. Dado o formulário de novo item, então vejo os blocos "O que é", "Em que medida você controla
   este item?" e "Como você compra? (opcional)", e cada campo tem rótulo e exemplo.
2. Dado "Tomate" controlado em kg, sem embalagem, quando salvo, então o item é criado.
3. Dado "Arroz" em kg comprado em "Saco" com 5, então a tela mostra "1 Saco = 5 kg" e salva.
4. Dado embalagem "Caixa" sem quantidade, quando salvo, então aparece o erro no campo da
   quantidade (e vice-versa).
5. O formulário não tem temperatura, validade, alérgenos, EAN, NCM, CEST, origem, contagem,
   unidade de receita nem fator de conversão.

### US2 — Locais sem burocracia (P2) — substituída pela US3

1. O local tem só nome e tipo.
2. No item, marco em quais locais ele fica e qual é o principal. Não há posição na folha.
3. Não existe mais a folha de contagem impressa nem o local de quarentena criado sozinho.

### US3 — Sem locais (P1, pedida depois do primeiro teste)

O dono viu que locais não eram usados para nada: o estoque baixa pelos pedidos e não há contagem
por local.

1. O menu não tem "Locais"; depois de criar a conta, a pessoa cai em Itens.
2. A tela do item não pergunta onde ele fica guardado; a lista de itens não filtra por local.
3. O banco não tem mais `locations` nem `item_locations` (migração `0003_remove_locations`).

## Requisitos

- **FR-001** O item guarda: nome, grupo/subgrupo, tipo, medida (kg, g, l, ml, un) e,
  opcionalmente, embalagem de compra com a quantidade na medida do item.
- **FR-002** Embalagem e quantidade andam juntas; quantidade > 0.
- **FR-003** Mantidas da 001: código gerado e imutável, nome único por subgrupo entre ativos,
  medida bloqueada após a 1ª movimentação, trava otimista, auditoria, permissões.
- **FR-004** Removidos do banco (migração `0002`): campos sanitários, fiscais, de contagem,
  unidade de receita e conversões do item; temperatura, responsável e ordem dos locais; posição na
  folha.
- **FR-005** Textos da tela em linguagem do dia a dia, sem siglas (FC, GTIN, NCM, CMV aparecem só
  onde inevitável e explicados).

## Fora do escopo

Grupos (classe de armazenagem e "entra no CMV") ficam como estão. A tela de Produtos é a
feature 003.
