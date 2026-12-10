# ADR 0004 — Isolamento de restaurantes com RLS

- **Status**: aceito · **Data**: 2026-10-31 · **Feature**: [001](../../../specs/001-cadastros-base/research.md#r4-isolamento-entre-restaurantes-rls)
- **Contexto**: constituição, princípio V: nenhuma consulta cruza tenants.
- **Decisão**: duas barreiras. Repositórios filtram por `restaurantId` vindo da sessão; e RLS em toda
  tabela com `restaurant_id`, com política `restaurant_id = current_setting('app.restaurant_id')::uuid`.
  Cada transação faz `set_config('app.restaurant_id', $1, true)` (`withTenantTx`). A aplicação usa
  um papel sem `BYPASSRLS`; migrações usam o papel dono.
- **Revisão (spec 020, 2026-12-02)**: `withTenantTx` não usa mais a `db.transaction` do Drizzle. Pega
  uma conexão do pool e manda `begin; select set_config('app.restaurant_id', '<uuid>', true)` numa
  ida só (consulta simples; o id é conferido como UUID antes e vem sempre da sessão ou do acesso da
  mesa, nunca do cliente), entrega um Drizzle ligado a essa conexão e termina com `commit` ou
  `rollback`; se o `rollback` falhar, a conexão é descartada. Uma ida a menos em toda transação
  (`tests/integration/performance/tenant-tx.test.ts`); o teste de isolamento continua igual.
- **Revisão (validação da 020, 2026-12-06)**: enquanto está emprestada, a conexão tem um ouvinte de
  `error` próprio. Sem ele, o banco derrubando a conexão no meio da transação (reinício, tempo de
  transação parada) virava erro solto no processo (`uncaughtException`), que numa função da Vercel
  pode encerrar a instância. Agora a ação falha, a conexão sai do pool e a próxima vem limpa
  (`tenant-tx.test.ts`, com a queda no meio de uma consulta, entre duas consultas e logo antes do
  commit). O ouvinte sai no fim de toda transação, com sucesso ou erro; se ficasse, cada conexão
  juntaria um por transação (revalidação de 2026-12-07).
- **Revisão (validação B1.3 da 021, 2026-12-10)**: as consultas que atravessam o RLS antes de saber
  o restaurante são funções `SECURITY DEFINER` (rodam como dono). **Regra: toda função
  `SECURITY DEFINER` declara `SET search_path = public, pg_temp`, com `pg_temp` no fim.** Sem
  `pg_temp` na lista, o Postgres procura primeiro no esquema temporário da sessão: como `app_login`,
  um `create temp table tab_cards(...)` fazia `app_tab_card_by_qr_token` devolver uma linha forjada,
  e o mesmo valia para as outras 5 funções. A migração `0025_security_definer_pg_temp` corrige as 6
  com `ALTER FUNCTION ... SET search_path` (as migrações antigas não mudam). Função nova segue a
  regra no `CREATE FUNCTION`; nomes qualificados (`public.tabela`) no corpo também valem, mas não
  dispensam o `pg_temp` no fim. `tests/integration/security-definer.test.ts` ataca cada função com a
  tabela temporária e percorre `pg_proc`: falha se qualquer função `SECURITY DEFINER`, de hoje ou
  futura, não terminar o `search_path` em `pg_temp`.
- **Consequências**: toda escrita e leitura de negócio passa por `withTenantTx`; teste de isolamento
  roda com e sem o filtro da aplicação. Alternativas: só filtro na aplicação; schema por tenant.
