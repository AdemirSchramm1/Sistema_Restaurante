\set VERBOSITY terse
\set ON_ERROR_STOP 0
\set A '01a24d1f-a55d-7732-9063-686c00af83c6'
\set B '01a24d1f-afd2-7771-9b9f-00d13f612c6f'
select set_config('app.restaurant_id',:'B',false);
select id as bcard from tab_cards where number=45 \gset
select set_config('app.restaurant_id',:'A',false);
select (select id from dining_tables limit 1) as mesa, (select user_id from memberships limit 1) as usr, (select id from tab_cards where number=46) as acard \gset
begin;
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),:'A',now(),now(),null,:'acard','OPEN',now(),10) returning id as atab \gset
\echo '--- B1.1c pedido STAFF do A (mesa e conta do A) com card_id do B'
savepoint s;
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 values (gen_random_uuid(),:'A',now(),:'mesa',:'bcard',gen_random_uuid(),current_date,9001,'RECEIVED',10,now(),now(),:'atab','STAFF',:'usr');
rollback to s;
\echo '--- controle: igual, com card_id do A'
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 values (gen_random_uuid(),:'A',now(),:'mesa',:'acard',gen_random_uuid(),current_date,9001,'RECEIVED',10,now(),now(),:'atab','STAFF',:'usr') returning 'aceito' as r;
rollback;
select count(*) as pedidos_9001 from orders where number=9001;
