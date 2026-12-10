\timing on
set session_replication_role = replica;
insert into restaurants (id,name,next_group_code,created_at,updated_at) values ('00000000-0000-0000-0000-000000000001','Volume',1,now(),now());
insert into dining_tables (id,restaurant_id,created_at,updated_at,name,name_normalized,qr_token,qr_rotated_at)
 select ('00000000-0000-0000-0001-'||lpad(g::text,12,'0'))::uuid,'00000000-0000-0000-0000-000000000001',now(),now(),'Mesa '||g,'mesa '||g,md5('t'||g),now() from generate_series(1,50) g;
-- 1 milhão de acessos QR, encerrados
insert into menu_accesses (id,restaurant_id,created_at,table_id,token_hash,opened_at,expires_at,ended_at,end_reason,kind)
 select gen_random_uuid(),'00000000-0000-0000-0000-000000000001',ts,('00000000-0000-0000-0001-'||lpad((1+g%50)::text,12,'0'))::uuid,md5('a'||g),ts,ts+interval '20 min',null,null,'QR'
 from (select g, now()-interval '400 days'+ (g||' seconds')::interval*30 as ts from generate_series(1,1000000) g) s;
-- 100 mil contas fechadas
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,status,opened_at,service_rate,closed_at,closed_by,closed_day,subtotal,service_charge,total)
 select ('00000000-0000-0002-0000-'||lpad(g::text,12,'0'))::uuid,'00000000-0000-0000-0000-000000000001',ts,ts,('00000000-0000-0000-0001-'||lpad((1+g%50)::text,12,'0'))::uuid,'CLOSED',ts,10,ts+interval '1 hour',gen_random_uuid(),ts::date,100,10,110
 from (select g, now()-interval '400 days'+(g||' seconds')::interval*300 as ts from generate_series(1,100000) g) s;
-- 500 mil pedidos (5 por conta), da equipe
insert into orders (id,restaurant_id,created_at,table_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 select gen_random_uuid(),'00000000-0000-0000-0000-000000000001',now(),('00000000-0000-0000-0001-'||lpad((1+t%50)::text,12,'0'))::uuid,gen_random_uuid(),
   (date '2025-01-01' + (g/1000)), g, 'DELIVERED', 20, now(), now(), ('00000000-0000-0002-0000-'||lpad(t::text,12,'0'))::uuid,'STAFF',gen_random_uuid()
 from (select g, 1+((g-1)/5) as t from generate_series(1,500000) g) s;
set session_replication_role = origin;
vacuum analyze;
select (select count(*) from orders) orders,(select count(*) from table_tabs) tabs,(select count(*) from menu_accesses) acessos,
 pg_size_pretty(pg_total_relation_size('orders')) o, pg_size_pretty(pg_total_relation_size('menu_accesses')) m, pg_size_pretty(pg_total_relation_size('table_tabs')) t;
