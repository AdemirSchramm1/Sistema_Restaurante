\pset pager off
explain select count(*) from orders o where o.restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b' and o.status in ('RECEIVED','PREPARING','READY');
set role app_user;
begin; select set_config('app.restaurant_id','01a24bf6-3841-769c-bed6-caeb1a9ed98b',true);
explain select count(*) from orders o where o.restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b' and o.status in ('RECEIVED','PREPARING','READY');
explain analyze select count(*) from orders o where o.restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b' and o.status::text in ('RECEIVED','PREPARING','READY');
commit;
