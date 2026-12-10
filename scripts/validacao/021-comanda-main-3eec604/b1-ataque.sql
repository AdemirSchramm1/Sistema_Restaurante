\set VERBOSITY terse
\set ON_ERROR_STOP 0
\set A '01a24d1f-a55d-7732-9063-686c00af83c6'
\set B '01a24d1f-afd2-7771-9b9f-00d13f612c6f'
-- Código do QR de uma comanda real de A: psql -v QR=<código> -f b1-ataque.sql
-- id da comanda 45 do B (lido com o contexto do B, como um atacante que adivinhou/obteve o id)
select set_config('app.restaurant_id',:'B',false);
select id as bcard from tab_cards where number=45 \gset
select set_config('app.restaurant_id',:'A',false);
select current_user, app_current_restaurant() as ctx;
select (select id from dining_tables limit 1) as mesa, (select id from users limit 1) as usr \gset
\echo '--- B1.1a conta (table_tabs) do A com comanda do B'
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),:'A',now(),now(),null,:'bcard','OPEN',now(),10);
\echo '--- B1.1b acesso (menu_accesses QR) do A com comanda do B'
insert into menu_accesses (id,restaurant_id,created_at,table_id,card_id,token_hash,opened_at,expires_at,kind) values (gen_random_uuid(),:'A',now(),null,:'bcard',md5(random()::text),now(),now()+interval '20 min','QR');
\echo '--- B1.1c pedido (orders QR) do A com comanda do B (conta válida do A como tab_id)'
begin;
select set_config('app.restaurant_id',:'A',true);
select id as acard from tab_cards where number=46 \gset
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),:'A',now(),now(),null,:'acard','OPEN',now(),10) returning id as atab \gset
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 values (gen_random_uuid(),:'A',now(),null,:'bcard',gen_random_uuid(),current_date,9001,'RECEIVED',10,now(),now(),:'atab','QR',null);
rollback;
\echo '--- controle: mesmo insert com a comanda do A passa (rollback)'
begin;
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),:'A',now(),now(),null,:'acard','OPEN',now(),10) returning 'aceito' as r;
rollback;
\echo '--- B1.2 RLS: A lê comandas do B?'
select count(*) as visiveis_total, count(*) filter (where restaurant_id=:'B') as do_B from tab_cards;
update tab_cards set active=false where id=:'bcard';
update tab_cards set active=false where restaurant_id=:'B';
insert into tab_cards (id,restaurant_id,created_at,updated_at,number,qr_token,qr_rotated_at) values (gen_random_uuid(),:'B',now(),now(),777,md5(random()::text),now());
update tab_cards set restaurant_id=:'B' where number=47;
\echo '--- B1.3 função pública'
select * from app_tab_card_by_qr_token('inexistente');
select * from app_tab_card_by_qr_token(:'QR');
