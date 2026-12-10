\set R '''01a252d0-6e12-745e-9ae1-49ff91a07633'''
begin;
set local session_replication_role = replica;
create temp table u as select user_id from memberships where restaurant_id=:R limit 1;
create temp table ce as select gen_random_uuid() id, s.id sid, s.opened_at at from cash_sessions s, generate_series(1,28) g where s.restaurant_id=:R and s.status='CLOSED';
insert into cash_entries (id, restaurant_id, created_at, created_by, cash_session_id, kind, amount, reason, client_request_id)
  select id, :R, at, (select user_id from u), sid, 'WITHDRAWAL', 10, 'SAFE', gen_random_uuid() from ce;
insert into cash_entry_removals (id, restaurant_id, created_at, created_by, entry_id)
  select gen_random_uuid(), :R, now(), (select user_id from u), id from ce where random() < 0.1;
insert into tab_payment_removals (id, restaurant_id, created_at, created_by, payment_id, cash_session_id)
  select gen_random_uuid(), :R, now(), (select user_id from u), p.id, (select id from cash_sessions where restaurant_id=:R and status='CLOSED' limit 1)
  from tab_payments p join table_tabs t on t.id=p.tab_id where t.status='CLOSED' and random() < 0.3;
commit;
analyze;
select (select count(*) from cash_entries) entradas, (select count(*) from cash_entry_removals) entradas_tiradas, (select count(*) from tab_payment_removals) pagamentos_tirados;
