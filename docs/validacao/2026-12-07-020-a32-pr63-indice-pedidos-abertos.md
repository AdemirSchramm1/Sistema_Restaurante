# Validação do PR #63 (A3.2): índice dos pedidos em aberto e JIT desligado

Data: 2026-12-07. Main validado: `c01af24` (o PR #63 entrou em `12e2fbc`). "Antes" = código de
`0e69d98` (main antes do #63) num banco sem a migração 0021.
Só validação: nenhum arquivo do repositório foi alterado ou enviado. Os roteiros e as saídas brutas
estão em [validacao-a32-pr63/](../../scripts/validacao/020-a32-pr63/) (os `.mts` rodam da raiz do repositório).

**Ambiente:** contêiner na nuvem (4 núcleos), Postgres 17 local (Docker), `pnpm build` + `pnpm start`
do main, banco direto e atrás de `scripts/perf/latency-proxy.mjs` a 5 ms e a 20 ms de ida e volta.
Restaurante de exemplo do `pnpm db:seed` (branch `claude/project-thread-aqruai`, 14 dias, semeado
com `tab_mode` padrão TABLE e o padrão voltou a CARD depois). Volume, como na validação original:

| Cenário | Pedidos | Contas (fechadas + 312 abertas) | Pagamentos | Pedidos em aberto | Turnos / lançamentos |
|---|---|---|---|---|---|
| 128 mil | 128.504 | 18.643 | 18.412 | 600 | 13 / 0 |
| 500 mil | 500.204 | 71.743 | 71.512 | 600 | 236 / 904 |

Carga: `a32-data.sql` + `a32-hist.sql` (60 dias) da validação anterior; para 500 mil,
`a32-hist-500k.sql` (mais 177 dias) e `extras.sql` (turnos e reforços antigos). Não usei
`scripts/perf/clone-orders.sql` para chegar a 500 mil: ele transforma pedidos entregues em pedidos
**em aberto**, o que daria 370 mil pedidos na cozinha, um cenário que não existe e que nenhum índice
parcial resolveria. O que cresce na vida real é o histórico, então cresci o histórico.

**Resumo:** A3.2 está **OK**. Os 5 carimbos leem por índice com 128 mil e com 500 mil pedidos, sem
JIT, em 0,2 a 3,5 ms no banco; pelo HTTP, a 20 ms, todos ficam em 113 a 118 ms, iguais com 128 mil e
500 mil. Sem a correção, com 500 mil, o Lançar levava 722 ms e o Caixa 562 ms por pergunta. Há 1
Melhoria (item 2: nenhum teste liga a lista de status do enum ao índice e ao carimbo), 1 nota de
deploy (item 3: conexões antigas continuam com JIT) e 1 Não verificado (item 4: o papel que roda as
migrações no Neon precisa ser o **dono do banco**; um papel que não é dono derruba a migração
inteira).

| ID | Status | Gravidade | Evidência e notas |
|---|---|---|---|
| A3.2.1 | OK | — | `zz-a32v.mts` como `app_login` (membro de `app_user`, sem BYPASSRLS), dentro de `withTenantTx` (RLS ligado), `EXPLAIN (ANALYZE, BUFFERS)` da consulta real de cada carimbo, mediana de 15. **Depois:** nenhum `Seq Scan` em `orders`, `table_tabs` nem `tab_payments` nos 5 carimbos, com 128 mil e com 500 mil. Cozinha e garçom: `Index Scan using orders_active`; Lançar: `orders_active` + `table_tabs_one_open` + `orders_tab`; Caixa: `table_tabs_one_open` + `orders_tab` + `tab_payments_client_request`; conta: `table_tabs_pkey` + `orders_tab` + `tab_payments_client_request`. Nenhum plano tem `JIT:`. **Antes:** `Seq Scan on orders` em cozinha, garçom e Lançar; `Seq Scan on tab_payments` no Caixa; JIT no Lançar e no Caixa. Tempos na tabela abaixo; saídas em `saida-128k-*.txt`, `saida-500k-*.txt` e planos completos em `planos-500k-*.txt`. Os `Seq Scan` que sobram são em tabelas que não crescem com o histórico (`dining_tables` 312 linhas, `recipes`, `menu_sections`, `addons`, `restaurants`, `tab_payment_removals` vazia). Com 13 turnos, `cash_sessions`/`cash_entries` aparecem em `Seq Scan` por serem minúsculas; com 236 turnos e 904 lançamentos o planejador já usa `cash_sessions_one_open` e `cash_entries_client_request`. A estimativa do RLS continua errada (77.102 pedidos em aberto estimados, 600 reais), mas o índice parcial é escolhido pelo tamanho, como o PR previa. |
| A3.2.2 | OK, com Melhoria | Melhoria | **Cobertura:** o predicado do índice (`0021_orders_active.sql` e `schema/ordering.ts:214`) é `status in ('RECEIVED', 'PREPARING', 'READY')`, idêntico ao do carimbo (`screen-stamp-repository.ts:22`), e são exatamente os 3 status em aberto de `ORDER_STATUSES` (`DELIVERED` e `CANCELLED` ficam fora). **O teste pega deriva entre índice e carimbo:** (M1) carimbo pedindo também `CANCELLED` → `stamp-volume.test.ts` falha com `orders ← … status in (…)` em cozinha, garçom e Lançar; (M2) índice sem `READY` → mesma falha. **Status novo no enum não é pego:** (M3) migração local `ALTER TYPE order_status ADD VALUE 'ON_HOLD'` + `ORDER_STATUSES` + rótulo. Resultado: 45 arquivos / 213 testes de integração de `performance/`, `ordering/` e `billing/schema` verdes, inclusive `stamp-volume.test.ts` e `screen-stamp.test.ts`. Só falham o teste de rótulos (`order.test.ts`, "situações em português", `toEqual` exato) e o typecheck de `components/staff-ordering/format.ts` (mapa de cores), e nenhum dos dois aponta para o carimbo ou para o índice. Se o status novo for "na cozinha", o carimbo não o vê (a tela não se atualiza sozinha) e o índice não o cobre. **Correção sugerida (1 teste, sem mudar o app):** um teste que leia `enum_range(null::order_status)` e exija que cada valor esteja classificado como "em aberto" (e então no predicado de `orders_active` em `pg_indexes` e no carimbo) ou "encerrado". Todas as mutações foram desfeitas (`git status` limpo). |
| A3.2.3 | OK, com nota de deploy | — (nota) | `zz-jit.mts` (saída em `saida-jit.txt`), banco de 500 mil sem a 0021: conexão A do app aberta e em uso (consulta a cada 2 s); a 0021 roda pelo migrador real (`runMigrations`, 60 ms com 500 mil pedidos). Depois de 15 s: **conexão A `jit=on`**, e o carimbo do Caixa nela ainda tem `JIT:` no plano (416 ms); **conexão nova B `jit=off`**, Caixa em 3,5 ms. `DISCARD ALL` na A não muda nada (`jit=on`): o `ALTER DATABASE … SET` só vale para sessões novas. `pg_db_role_setting` mostra `{jit=off}`. Também conferido no main: `SHOW jit` numa conexão nova do app nos bancos migrados = `off` (`saida-*-depois.txt`, linha 1). **O que isso significa no deploy:** o índice vale na hora para todas as conexões; o JIT desligado só nas que abrirem depois. O pool do app (`createDb`, `pg.Pool` sem `idleTimeoutMillis` próprio, padrão 10 s ocioso) só fecha conexões paradas; numa tela aberta perguntando a cada 5 ou 10 s, a conexão nunca fica parada e segue com JIT. Na Vercel o deploy novo sobe funções novas (conexões novas), mas as funções antigas que ainda atendem pedidos seguem com JIT até morrerem. Com o pooler do Neon (PgBouncer, modo transação), as conexões do PgBouncer ao Postgres também ficam abertas e reaproveitadas: **inferido, não verificado** sem Neon. Recomendo, no primeiro deploy com a 0021: rodar a migração, publicar e então reiniciar o compute do Neon (Console → Branch → Compute → Restart), o que fecha todas as conexões antigas. Sem isso, o efeito é só tempo extra (JIT) até as conexões se renovarem; nada quebra. |
| A3.2.4 | Não verificado | Importante (se o papel não for o dono) | Não há deploy nem Neon para conferir. **O que os documentos dizem:** `.env.example`: `DATABASE_MIGRATION_URL` = "Papel dono das tabelas, usado só para migrar"; `specs/001-cadastros-base/quickstart.md:15` "papel dono"; `0001_security.sql:3` "Migrações rodam com o papel dono"; `scripts/db-dev-login.mts:6` manda criar o login do app no painel e dar `GRANT app_user`. ADR 0002 e `00-arquitetura.md`: Neon via integração da Vercel. **Nenhum documento diz que o papel precisa ser o dono do banco**, só das tabelas, e a 0021 é a primeira migração que pede isso. **No Neon** ([Roles](https://neon.com/docs/manage/roles/), [Databases](https://neon.com/docs/manage/databases/)): o projeto nasce com o papel `neondb_owner`, dono do banco `neondb`; papéis criados pelo Console/API entram em `neon_superuser`, que **não é superusuário** do Postgres. **Teste local** (`extras.sql`, item 4): um papel dono da tabela mas não do banco roda o bloco da 0021 e recebe `ERROR: must be owner of database`. Como o migrador roda todas as migrações pendentes numa transação só (`src/infra/db/migrate.ts`, comentário), a 0021 inteira volta atrás, inclusive o índice: o deploy fica sem a correção até alguém trocar o papel. **Conferir em produção:** `select datname, pg_get_userbyid(datdba) from pg_database where datname = current_database()` com a mesma URL de `DATABASE_MIGRATION_URL` deve devolver o próprio papel (ex.: `neondb_owner`). Sugiro dizer isso no `.env.example` e em `02-convencoes.md`. |
| A3.2.5 | OK | — | `http.sh` (saídas `http-r128a/r128d/r500a/r500d.txt`): `GET /api/tela/carimbo?tela=…` no build de produção do main, como gerente, `METRIC=time_total`, mediana de 15 depois de 2 de aquecimento. "Antes" aqui = **mesmo código do main** num banco sem a 0021 (o que acontece se a migração não rodar). Com a 0021, os 5 carimbos têm o mesmo tempo com 128 mil e com 500 mil, e a 20 ms todos ficam em 113 a 118 ms: profundidade (20 ms − local) ÷ 20 = 5,1 a 5,5 idas (sessão, contexto, `begin`+RLS, consulta, `commit`). Isso bate com `04-desempenho.md`, regra 12 ("uma transação com uma consulta só por índice"; "atualização da cozinha sem novidade: 5 consultas, 44 bytes") e com a regra 7 atualizada pelo PR (índice parcial `orders_active`, `stamp-volume.test.ts`, JIT desligado pela 0021). A regra 7 diz que a compilação custava "~25 ms"; com 128 mil, medi 13 a 15 ms a mais no Lançar e no Caixa com o código atual (48 contra 34 ms; 45 contra 30 ms), e com 500 mil o Lançar e o Caixa sem a migração passam de 450 ms. O documento não traz tempo do carimbo a 5 e 20 ms; a tabela abaixo pode entrar lá se você quiser. |

## Tempos antes e depois

### No banco (EXPLAIN ANALYZE, `app_login` sob RLS, mediana de 15, ms)

| Carimbo | 128 mil antes | 128 mil depois | 500 mil antes | 500 mil depois |
|---|---|---|---|---|
| Cozinha | 15,15 (Seq Scan orders) | 0,29 | 49,83 (Seq Scan orders) | 0,41 |
| Garçom | 15,68 (Seq Scan orders) | 0,28 | 53,76 (Seq Scan orders) | 0,27 |
| Lançar pedido | 34,31 (Seq Scan orders + JIT) | 2,03 | 498,51 (Seq Scan orders + JIT) | 2,35 |
| Caixa | 29,90 (Seq Scan tab_payments + JIT) | 2,22 | 452,19 (Seq Scan tab_payments + JIT) | 3,54 |
| Conta | 0,08 | 0,14 | 0,09 | 0,21 |

"Antes" = código de `0e69d98` sem a 0021. A conta ficou 0,06 a 0,12 ms mais lenta porque o PR #64
acrescentou mesas, versão do restaurante e turno ao carimbo dela (validação A3.3), não por causa do
#63. Para separar o efeito da migração: o código **atual** sem a 0021, com 128 mil, dá cozinha 13,4,
garçom 13,7, Lançar 47,8 e Caixa 45,2 ms (`saida-128k-codigo-novo-sem-migracao.txt`). O Caixa sem
`Seq Scan` (o `lateral` do PR já funciona sozinho) ainda gasta 45 ms só por causa do JIT: o `jit = off`
é necessário, não é enfeite.

### Pelo HTTP (`GET /api/tela/carimbo`, build de produção, mediana de 15, ms)

| Carimbo | 128 mil sem 0021: direto / 5 ms / 20 ms | 128 mil com 0021 | 500 mil sem 0021 | 500 mil com 0021 |
|---|---|---|---|---|
| Cozinha | 35,6 / 49,2 / 128,2 | 11,8 / 32,2 / 119,8 | 62,4 / 102,7 / 169,0 | 9,5 / 34,2 / 117,7 |
| Garçom | 24,6 / 57,5 / 129,7 | 8,0 / 30,7 / 116,4 | 58,9 / 111,1 / 164,3 | 7,6 / 32,2 / 116,6 |
| Lançar pedido | 64,4 / 102,8 / 171,9 | 12,9 / 32,8 / 119,9 | 626,5 / 661,0 / 721,7 | 11,5 / 35,4 / 117,4 |
| Caixa | 45,8 / 72,3 / 151,0 | 14,1 / 35,5 / 116,8 | 481,9 / 543,0 / 561,9 | 13,0 / 35,1 / 118,1 |
| Conta | 6,1 / 34,7 / 113,8 | 9,4 / 30,0 / 113,3 | 11,2 / 30,1 / 115,7 | 9,5 / 31,7 / 113,9 |

Referência da validação anterior (main `0e69d98`, 128,9 mil pedidos, HTTP local): cozinha 29,
garçom 31, Lançar 55, Caixa 60, conta 7 ms. No banco: 24 a 67 ms.

## Observações fora do pedido

- A 0021 cria o índice sem `CONCURRENTLY` (dentro da transação do migrador, como manda
  `02-convencoes.md`): trava gravações em `orders` enquanto lê a tabela. Aqui levou 60 ms com 500 mil
  pedidos, bem abaixo do `lock_timeout` de 3 s. No Neon, com o disco frio, pode demorar mais: rodar
  fora do horário de movimento, como a regra já diz.
- O `kitchen.ts:84` (tela inteira da cozinha) usa `listByStatus(["RECEIVED", "PREPARING", "READY"])`.
  Não está no escopo do A3.2 (que é dos carimbos) e não medi se ela também usa `orders_active`; o
  `indexes.test.ts` a cobre só com `enable_seqscan = off`.

## Como reproduzir

```bash
(nohup dockerd > /tmp/dockerd.log 2>&1 &); pnpm db:up; cp .env.example .env.local
pnpm db:migrate && pnpm db:dev-login
# seed (worktree de claude/project-thread-aqruai) com tab_mode padrão TABLE, depois volta a CARD
psql … -c "alter table restaurants alter column tab_mode set default 'TABLE'"; npx tsx scripts/db-seed.mts --dias 14
psql … < extras.sql (parte 1); psql … < a32-data.sql; psql … < a32-hist.sql           # 128 mil
psql … < a32-hist-500k.sql; psql … < extras.sql (parte 2)                             # 500 mil
npx tsx zz-a32v.mts <banco> <new|old> <conta aberta> 15     # item 1 (old = zz-old-stamp.ts, de 0e69d98)
npx tsx zz-jit.mts <banco sem a 0021>                       # item 3
pnpm build; node scripts/perf/latency-proxy.mjs 5441 5432 2.5 & node scripts/perf/latency-proxy.mjs 5442 5432 10 &
/tmp/a32v/http.sh <banco> <conta aberta>                     # item 5 (cookie por seed-cookie.mjs)
```
