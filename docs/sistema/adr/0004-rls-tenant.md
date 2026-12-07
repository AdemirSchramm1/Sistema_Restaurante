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
- **Consequências**: toda escrita e leitura de negócio passa por `withTenantTx`; teste de isolamento
  roda com e sem o filtro da aplicação. Alternativas: só filtro na aplicação; schema por tenant.
