-- Validação da 020, A3.2: índice parcial dos pedidos em aberto para os carimbos da cozinha, do garçom e
-- do Lançar pedido. Com o RLS o planejador não usa a estatística de `status` (enum) e, com histórico,
-- lia a tabela inteira de pedidos a cada pergunta "mudou algo?". O índice só tem os pedidos na
-- cozinha; criá-lo lê a tabela uma vez.
--
-- E sem JIT no banco: com a estimativa errada do RLS, o custo das consultas do caixa e do Lançar passava
-- do `jit_above_cost` e o PostgreSQL compilava cada pergunta (16 a 21 ms de 25 a 34). As consultas do app
-- são curtas e a compilação nunca se paga. Vale para as conexões novas.
CREATE INDEX "orders_active" ON "orders" USING btree ("restaurant_id") WHERE status in ('RECEIVED', 'PREPARING', 'READY');--> statement-breakpoint
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET jit = off', current_database()); END $$;
