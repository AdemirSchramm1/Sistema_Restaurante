\set R '''01a252cf-e95e-72b6-b315-2d7a3f850d3b'''
begin;
create temp table u as select user_id from memberships where restaurant_id=:R limit 1;
create temp table tabs as select gen_random_uuid() id, d, k, (select id from dining_tables where restaurant_id=:R and name='V'||(1+k%300)) table_id
  from generate_series(61,237) d, generate_series(1,300) k;
insert into table_tabs (id,restaurant_id,created_at,updated_at,opened_at,table_id,status,closed_at,closed_day,closed_by,subtotal,service_charge,total)
  select id, :R, now()-d*interval '1 day', now()-d*interval '1 day', now()-d*interval '1 day', table_id, 'CLOSED', now()-d*interval '1 day', ((now()-d*interval '1 day') at time zone 'America/Sao_Paulo')::date, (select user_id from u), 350, 0, 350 from tabs;
insert into orders (id, restaurant_id, created_at, created_by, table_id, client_request_id, business_day, number, status, total, submitted_at, status_changed_at, version, tab_id, source, placed_by)
  select gen_random_uuid(), :R, now()-d*interval '1 day', (select user_id from u), table_id, gen_random_uuid(), ((now()-d*interval '1 day') at time zone 'America/Sao_Paulo')::date,
         30000 + k*10 + j, 'DELIVERED', 50, now()-d*interval '1 day', now()-d*interval '1 day', 3, id, 'STAFF', (select user_id from u)
  from tabs, generate_series(1,7) j;
insert into tab_payments (id, restaurant_id, created_at, tab_id, method, amount, client_request_id, created_by, cash_session_id)
  select gen_random_uuid(), :R, now()-d*interval '1 day', id, 'PIX', 350, gen_random_uuid(), (select user_id from u), (select id from cash_sessions where restaurant_id=:R and status='OPEN' limit 1) from tabs;
commit;
analyze;
select (select count(*) from orders) pedidos, (select count(*) from table_tabs) contas, (select count(*) from tab_payments) pagamentos;
