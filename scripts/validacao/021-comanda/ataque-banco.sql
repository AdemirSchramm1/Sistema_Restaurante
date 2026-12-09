\set ON_ERROR_STOP 0
\set VERBOSITY terse
select set_config('app.restaurant_id','01a23c93-1f82-7749-9c06-d51f8481f63f',false);
select current_user, (select count(*) from tab_cards) as cards_visiveis, (select count(*) from tab_cards where restaurant_id <> app_current_restaurant()) as de_outro;
\echo '--- dados para o ataque'
select (select id from dining_tables where restaurant_id=app_current_restaurant() limit 1) as mesa \gset
select (select id from tab_cards where number=48) as card48 \gset
select (select id from users limit 1) as usr \gset
select (select id from table_tabs where card_id is not null and status='OPEN' limit 1) as opentab, (select card_id from table_tabs where card_id is not null and status='OPEN' limit 1) as opencard \gset
\echo '--- 1 orders_owner_shape: pedido da equipe sem mesa, só comanda'
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 values (gen_random_uuid(),app_current_restaurant(),now(),null,:'card48',gen_random_uuid(),current_date,9001,'RECEIVED',10,now(),now(),:'opentab','STAFF',:'usr');
\echo '--- 1b orders_owner_shape: pedido sem mesa e sem comanda'
insert into orders (id,restaurant_id,created_at,table_id,card_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
 values (gen_random_uuid(),app_current_restaurant(),now(),null,null,gen_random_uuid(),current_date,9002,'RECEIVED',10,now(),now(),:'opentab','STAFF',:'usr');
\echo '--- 2 table_tabs_one_owner: conta da mesa E da comanda'
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),app_current_restaurant(),now(),now(),:'mesa',:'card48','OPEN',now(),10);
\echo '--- 2b table_tabs_one_owner: conta sem dono'
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),app_current_restaurant(),now(),now(),null,null,'OPEN',now(),10);
\echo '--- 3 menu_accesses_owner: tablet com comanda'
insert into menu_accesses (id,restaurant_id,created_at,table_id,card_id,token_hash,opened_at,expires_at,kind) values (gen_random_uuid(),app_current_restaurant(),now(),:'mesa',:'card48',md5(random()::text),now(),null,'TABLET');
\echo '--- 3b menu_accesses_owner: QR com mesa E comanda'
insert into menu_accesses (id,restaurant_id,created_at,table_id,card_id,token_hash,opened_at,expires_at,kind) values (gen_random_uuid(),app_current_restaurant(),now(),:'mesa',:'card48',md5(random()::text),now(),now()+interval '20 min','QR');
\echo '--- 4 table_tabs_one_open_card: segunda conta aberta da mesma comanda'
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),app_current_restaurant(),now(),now(),null,:'opencard','OPEN',now(),10);
\echo '--- 5 troca de comanda num pedido/conta existentes (gatilhos)'
update table_tabs set card_id=:'card48' where id=:'opentab';
update orders set card_id=:'card48' where tab_id=:'opentab';
\echo '--- 6 comanda: apagar e trocar número'
delete from tab_cards where id=:'card48';
update tab_cards set number=4999 where id=:'card48';
\echo '--- 7 isolamento: comanda do outro restaurante (TABLE) vista daqui'
select count(*) as cards_do_outro from tab_cards where restaurant_id='01a23c93-0eb9-706d-bf22-4dcf5837823f';
update tab_cards set active=false where restaurant_id='01a23c93-0eb9-706d-bf22-4dcf5837823f';
\echo '--- 7b inserir comanda para o outro restaurante'
insert into tab_cards (id,restaurant_id,created_at,updated_at,number,qr_token,qr_rotated_at) values (gen_random_uuid(),'01a23c93-0eb9-706d-bf22-4dcf5837823f',now(),now(),777,md5(random()::text),now());
\echo '--- 8 FK sem restaurante: conta DESTE restaurante apontando para a comanda do OUTRO (id adivinhado)'
begin;
reset app.restaurant_id;
select set_config('app.restaurant_id','01a23c93-0eb9-706d-bf22-4dcf5837823f',true);
select id as othercard from tab_cards where number=48 \gset
commit;
select set_config('app.restaurant_id','01a23c93-1f82-7749-9c06-d51f8481f63f',false);
begin;
insert into table_tabs (id,restaurant_id,created_at,updated_at,table_id,card_id,status,opened_at,service_rate) values (gen_random_uuid(),app_current_restaurant(),now(),now(),null,:'othercard','OPEN',now(),10) returning id, card_id;
rollback;
\echo '--- 9 função pública: devolve só restaurante, id e situação'
select * from app_tab_card_by_qr_token('x');
select count(*) from app_tab_card_by_qr_token((select qr_token from tab_cards limit 1));
