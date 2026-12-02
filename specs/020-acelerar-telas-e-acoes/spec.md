# Feature 020 — Acelerar telas e ações da equipe

**Branch**: `claude/project-thread-tv442o` · **Criada**: 2026-12-02 · **Status**: implementada

**Pedido do dono** (2026-12-01): "diminuir o tempo que o usuário percebe ao abrir e navegar entre
telas" e "o tempo de resposta das Server Actions (envio de pedido, cozinha, caixa, estoque) e das
atualizações automáticas". Primeiro veio o diagnóstico, sem código
([research.md](research.md)); o dono aprovou o plano em 2026-12-01 ("sim aprovo").

## Contexto

O diagnóstico mediu, com o restaurante de exemplo e o banco a 5 e a 20 ms de ida e volta:

- "Começar preparo" leva de 0,8 a 1,3 s (5 ms) e de 1,9 a 3,9 s (20 ms): a baixa do estoque faz 7
  consultas em série para cada item do pedido.
- Toda tela da equipe faz de 10 a 19 idas ao banco em série; o piso de 10 é sessão (3) e casco (7).
- Depois do clique, a tela não muda nada até a próxima estar pronta (250 a 430 ms a 20 ms, com a
  CPU 4x mais lenta); o "Pronto" da cozinha leva de 0,9 a 1,4 s.
- A atualização automática da cozinha faz 21 consultas e traz 51 kB mesmo quando nada mudou.

A medição em produção (região da Vercel e do Neon, pooler) fica fora: não há deploy.

## Histórias

### US1 — Cozinha responde na hora (P1)

Como cozinheiro, quero que "Começar preparo", "Pronto" e "Entregue" mudem o cartão no instante do
toque, para não tocar de novo achando que não pegou.

**Cenários**

1. Ao tocar "Começar preparo", o cartão vai para "Em preparo" antes de o servidor responder; o
   mesmo para "Pronto" (vai para "Prontos") e "Entregue" (some da lista do garçom).
2. Se o servidor recusar ("Este pedido mudou em outra tela" ou outro erro), o cartão volta para onde
   estava e o aviso aparece, como hoje.
3. A baixa do estoque do pedido grava o mesmo livro de hoje (mesmas movimentações, custos, saldo =
   soma, auditoria), com um número de idas ao banco que não cresce com o número de itens.

### US2 — Telas abrem mais rápido (P1)

1. O casco (nome do restaurante, Repor, saldo negativo, revisão semanal) sai de uma consulta só.
2. A sessão (sessão e usuário) sai de uma consulta só, sem mudar quem entra nem o que cada papel
   vê.
3. A transação do restaurante manda `begin` e o restaurante do RLS numa ida só.
4. A mesa do Lançar pedido lê só a conta da mesa, não todas as contas abertas.

### US3 — Navegar mostra retorno imediato (P2)

1. Ao tocar um item do menu, ele mostra que está carregando no mesmo instante.
2. ~~As telas de pedidos, caixa e estoque mostram o título e um esqueleto enquanto os dados
   chegam.~~ Retirado depois de medir (2026-12-02): o esqueleto (`loading.tsx`) fazia o React segurar
   a tela nova por 300 ms, e as telas que abriam em 64 a 122 ms passaram a 324 a 340 ms
   ([research.md](research.md#6-depois-medido)). O retorno do cenário 1 basta.
3. A atualização automática nunca troca a tela por um carregando (a tela antiga fica até a nova
   chegar).
4. A pré-carga continua desligada (regra 10 de `04-desempenho.md`).

### US4 — Atualização automática leve (P2)

1. Cozinha, garçom, caixa, conta aberta e Lançar pedido perguntam primeiro "mudou algo?" e só então
   buscam a tela.
2. Quando nada mudou, a pergunta faz uma transação com uma consulta e devolve poucos bytes.
3. O "atrasado" da cozinha continua aparecendo na hora certa sem pedido novo.
4. Com a internet ruim, a tela continua avisando e voltando sozinha (validação de 2026-11-29).

## Requisitos

- **FR-001** Baixa e estorno do pedido em lote: número de consultas fixo, qualquer que seja o número
  de itens; mesma ordem de trava (por id).
- **FR-002** Botões de operação da cozinha e do garçom com resposta otimista e volta em caso de
  erro.
- **FR-003** Casco numa consulta; sessão numa consulta; `begin` + `set_config` numa ida.
- **FR-004** Conta da mesa lida só para a mesa pedida no Lançar pedido.
- **FR-005** Indicador no item do menu, sem pré-carga e sem `loading.tsx` (medido: atrasava as
  telas rápidas).
- **FR-006** Carimbo por tela antes da atualização automática; atualização completa ao menos a cada
  60 s.
- **FR-007** Roteiros de medição novos em `scripts/perf/` e `04-desempenho.md` com a profundidade
  (idas em série) como número principal.

## Critérios de sucesso

- **SC-001** "Começar preparo" de um pedido com 1 e com 5 itens de estoque faz o mesmo número de
  consultas (teste); com o banco a 20 ms, o clique até a tela mudar fica abaixo de 100 ms.
- **SC-002** Profundidade de garçom, caixa e itens cai de ~10 para no máximo 7. Medido: garçom 6,4
  e itens 6,4; caixa 8,6 (o caminho mais longo agora é a situação do caixa, com 4 consultas em
  série; fica para depois).
- **SC-003** Atualização da cozinha sem novidade: no máximo 7 consultas e menos de 1 kB.
- **SC-004** Clique no menu até a primeira mudança: abaixo de 100 ms com o banco a 20 ms.
- **SC-005** Nenhum teste existente enfraquecido; isolamento entre restaurantes continua verde.

## Fora do escopo

Deploy, região e pooler (precisam de conta do dono), `cookieCache` do Better Auth (decisão do dono
depois da medição em produção), SSE, Redis, bundle, fotos e fontes ([research.md](research.md),
seção 4).
