# Desempenho

> Criado na spec 012. Números e decisões em
> [specs/012-nova-cara-e-desempenho/research.md](../../specs/012-nova-cara-e-desempenho/research.md).

## O que pesa

Em produção o app roda na Vercel e o banco no Neon. Cada ida e volta ao banco custa alguns
milissegundos (medimos com 5 ms), então **o tempo de uma tela é, quase todo, o número de idas ao
banco feitas em série**. Código mais esperto no servidor muda pouco; consulta a menos muda muito.
Antes de otimizar, meça (abaixo).

## Regras do código

1. **Sessão e contexto uma vez por carregamento.** `currentSession()` e `currentContext()`
   (`src/actions/_session.ts`) usam o `cache()` do React: layouts e página do mesmo carregamento
   leem a sessão uma vez só. Chame `requireContext()` à vontade.
2. **Contexto numa consulta.** `app_membership_for_user` devolve restaurante, situação do membro e
   papéis de uma vez (`tests/integration/access/context.test.ts`).
3. **Uma transação por caso de uso.** O cabeçalho (`getShellInfo`) lê o nome do restaurante e a
   contagem do Repor na mesma transação (`tests/integration/shell.test.ts`). Caso de uso novo não
   abre uma transação para cada leitura.
4. **Leituras independentes em paralelo.** Na página, use `Promise.all` para casos de uso que não
   dependem um do outro (caixa: contas e taxa; cardápio: pratos e pedidos da mesa; detalhe do item:
   árvore, histórico, lançamentos, fornecedores…). Primeiro o que decide o 404, depois o resto junto.
5. **Gravar em lote.** O envio do pedido grava linhas, adicionais e retiradas com um `insert` cada,
   qualquer que seja o tamanho do pedido (`tests/integration/performance/submit-order.test.ts` conta
   as consultas).
6. **Junção em memória por mapa.** Para juntar listas (linhas por pedido, subgrupos por grupo…), use
   `groupBy` (`src/domain/shared/collections.ts`), nunca `filter` dentro de `map`.
7. **Toda consulta de tela usa índice.** `tests/integration/performance/indexes.test.ts` roda as
   consultas das telas com `enable_seqscan = off` e `auto_explain`, e falha se aparecer leitura da
   tabela inteira numa tabela do restaurante. Tela nova com consulta nova: inclua no teste; se ficar
   vermelho, crie o índice na migração.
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

10. **Link sem pré-carga.** Todo link interno usa `Link` de `src/components/ui/link.tsx` (o lint
    recusa `next/link`), que desliga a pré-carga do Next. As telas que se atualizam sozinhas
    (cozinha e garçom a cada 5 s; caixa, conta aberta e Lançar pedido a cada 10 s) chamam
    `router.refresh()`, que apaga a pré-carga; com ela ligada, cada link visível pedia a página de
    novo a cada atualização. As páginas são dinâmicas e sem `loading.tsx`, então a pré-carga só
    trazia a casca (1,4 kB) e não deixava o clique mais rápido. Veja "Carga real" abaixo.

## Carga real (2026-11-29)

Pergunta: com muitas mesas pedindo pelo QR code ao mesmo tempo e as telas da cozinha, do garçom e
do caixa abertas, alguma tela trava ou algum pedido se perde? Roteiro em
`scripts/perf/carga.mjs`, sobre o restaurante de exemplo (`pnpm db:seed`, 12 mesas, 28 dias de
movimento), app de produção e banco local, numa máquina de 4 núcleos que roda o app, o banco e
todos os navegadores ao mesmo tempo.

O roteiro abre, no Chromium, a cozinha com dois cozinheiros (cada um começa e termina pedidos), o
garçom marcando entregue, o caixa e uma garçonete lançando pedidos pela tela Lançar pedido. Os
celulares no navegador montam o carrinho e todos tocam em Confirmar no mesmo instante; os celulares
"só HTTP" leem o QR code e mandam o mesmo envio que o navegador manda (também todos juntos na
primeira rodada). No fim, confere no banco: cada pedido confirmado existe com o mesmo número e
total, nenhum número repetido, nenhum pedido sem confirmação, uma conta aberta por mesa, todo
pedido apareceu na tela da cozinha, todo pedido iniciado baixou o estoque uma vez só e o saldo de
cada item é a soma dos lançamentos.

| Rodada | Celulares (navegador + HTTP) | Pedidos | Perdidos ou repetidos | Erros 500 / erros nas telas | Envio p95 | Até aparecer na cozinha p95 |
|---|---|---|---|---|---|---|
| 1 | 8 + 48 | 285 | 0 | 0 / 0 | 451 ms | 1,5 s |
| 2 | 8 + 150 | 790 | 0 | 0 / 0 | 1,1 s | 2,1 s |
| 3 (2 cozinheiros) | 8 + 100 | 440 | 0 | 0 / 0 | 1,1 s | 2,0 s |
| 4 (depois da correção) | 8 + 48 | 290 | 0 | 0 / 0 | 513 ms | 3,4 s |

Nenhuma tela travou. A cozinha atualizou com mais de 1.100 pedidos em aberto (470 kB por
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
node scripts/perf/carga.mjs 8 48 5   # celulares no navegador, celulares só HTTP, pedidos por celular
```

O relatório sai na tela e em `reports/carga-<hora>.json`.

## Como medir

Precisa do Docker com o banco do projeto (`pnpm db:up`) e de um build de produção.

```bash
# 1. Log de todas as consultas no banco local (desligar no fim com "alter system reset log_statement")
docker exec sistema_restaurante-db-1 psql -U postgres \
  -c "alter system set log_statement = 'all'" -c "select pg_reload_conf()"

# 2. App de produção
pnpm build && pnpm start &

# 3. Um restaurante novo e o cookie do gerente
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

## Tablet da mesa (016)

60 tablets checam o restaurante a cada 10 s (60 s nas boas-vindas). A checagem é uma transação curta
com uma consulta (`tabletStamp`) e grava o sinal de vida no máximo uma vez por minuto por tablet
(`update … where last_seen_at <= now - 60 s`), então 60 tablets geram no máximo uma gravação por
segundo. `tests/integration/performance/tablet-status.test.ts` roda 60 checagens em paralelo e exige
menos de 200 ms cada no banco do teste; `indexes.test.ts` confere que a checagem, o cardápio do
tablet, os pedidos da conta e a tela Mesas (`listTabletStatus`, uma consulta para todas as mesas)
não leem tabela inteira.
