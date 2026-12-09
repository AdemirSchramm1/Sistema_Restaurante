\set A '''01a24d1f-a55d-7732-9063-686c00af83c6'''
set session_replication_role = replica;
-- 60 mesas novas (V01..V60) e 200 comandas (2001..2200)
insert into dining_tables (id,restaurant_id,created_at,updated_at,name,name_normalized,qr_token,qr_rotated_at)
 select gen_random_uuid(), :A, now(), now(), 'V'||lpad(g::text,2,'0'), 'v'||lpad(g::text,2,'0'), md5('v'||g||random()), now() from generate_series(1,60) g;
insert into tab_cards (id,restaurant_id,created_at,updated_at,number,qr_token,qr_rotated_at)
 select gen_random_uuid(), :A, now(), now(), 2000+g, md5('c'||g||random()), now() from generate_series(1,200) g;
create temp table vt as select id, row_number() over (order by name) rn from dining_tables where restaurant_id=:A and name like 'V%';
create temp table vc as select id, number-2000 rn from tab_cards where restaurant_id=:A and number>2000;
-- histórico: 40 mil contas de comanda fechadas, 2 pedidos cada
insert into table_tabs (id,restaurant_id,created_at,updated_at,card_id,status,opened_at,service_rate,closed_at,closed_by,closed_day,subtotal,service_charge,total)
 select gen_random_uuid(), :A, ts, ts, (select id from vc where rn=1+g%200), 'CLOSED', ts, 10, ts+interval '1 hour', gen_random_uuid(), ts::date, 60, 6, 66
 from (select g, now()-interval '300 days'+(g||' minutes')::interval*10 ts from generate_series(1,40000) g) s;
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 select gen_random_uuid(), :A, t.opened_at, (select id from vt where rn=1+(k%60)), t.card_id, gen_random_uuid(), t.closed_day, 100000+k, 'DELIVERED', 30, t.opened_at, t.opened_at, t.id, 'STAFF', gen_random_uuid()
 from (select t.*, row_number() over () k from table_tabs t, generate_series(1,2) where t.restaurant_id=:A and t.status='CLOSED') t;
-- 200 contas abertas; cada comanda pediu em 1 ou 2 mesas (2 pedidos de R$ 60)
insert into table_tabs (id,restaurant_id,created_at,updated_at,card_id,status,opened_at,service_rate)
 select gen_random_uuid(), :A, now(), now(), id, 'OPEN', now(), 10 from vc;
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 select gen_random_uuid(), :A, now(), (select id from vt where rn=1+((vc.rn*7+j)%60)), vc.id, gen_random_uuid(), (now() at time zone 'America/Sao_Paulo')::date, 500000+vc.rn*10+j, (case j when 0 then 'DELIVERED' else 'RECEIVED' end)::order_status, 60, now(), now(), t.id, 'STAFF', (select user_id from memberships where restaurant_id=:A limit 1)
 from vc join table_tabs t on t.card_id=vc.id and t.status='OPEN', generate_series(0,1) j;
set session_replication_role = origin;
analyze;
select (select count(*) from table_tabs where restaurant_id=:A and status='OPEN') abertas, (select count(*) from orders where restaurant_id=:A) pedidos, (select count(*) from dining_tables where restaurant_id=:A) mesas;
