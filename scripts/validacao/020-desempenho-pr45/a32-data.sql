\set R '''01a24bf6-3841-769c-bed6-caeb1a9ed98b'''
begin;
create temp table nt as select gen_random_uuid() id, 'V'||g name, g from generate_series(1,300) g;
insert into dining_tables (id,restaurant_id,created_at,updated_at,name,name_normalized,qr_token,qr_rotated_at)
  select id, :R, now(), now(), name, lower(name), 'val-'||id, now() from nt;
create temp table ntab as select gen_random_uuid() id, nt.id table_id, g from nt;
insert into table_tabs (id,restaurant_id,created_at,updated_at,opened_at,table_id)
  select id, :R, now(), now(), now(), table_id from ntab;
-- 2000 pedidos hoje nessas contas (template: um pedido existente)
create temp table tpl as select * from orders where restaurant_id = :R limit 1;
insert into orders (id, restaurant_id, created_at, created_by, table_id, menu_access_id, client_request_id, business_day, number, status, total, submitted_at, status_changed_at, version, tab_id, source, placed_by)
select gen_random_uuid(), :R, now(), (select user_id from memberships where restaurant_id=:R limit 1), ntab.table_id, null, gen_random_uuid(), (now() at time zone 'America/Sao_Paulo')::date,
  20000 + s.g, (case when s.g % 10 = 0 then 'RECEIVED' when s.g % 10 = 1 then 'PREPARING' when s.g % 10 = 2 then 'READY' else 'DELIVERED' end)::order_status,
  t.total, now() - (s.g % 300) * interval '1 minute', now(), 1 + s.g % 3, ntab.id, 'STAFF', (select user_id from memberships where restaurant_id=:R limit 1)
from generate_series(1,2000) s(g) cross join tpl t join ntab on ntab.g = 1 + (s.g % 300);
commit;
analyze;
select (select count(*) from table_tabs where status='OPEN' and restaurant_id=:R) abertas,
       (select count(*) from orders where restaurant_id=:R and business_day=(now() at time zone 'America/Sao_Paulo')::date) hoje,
       (select count(*) from orders where restaurant_id=:R and status in ('RECEIVED','PREPARING','READY')) em_aberto;
