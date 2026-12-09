begin;
create index orders_active_val on orders (restaurant_id) include (version, status, submitted_at, tab_id) where status in ('RECEIVED','PREPARING','READY');
set local role app_user;
select set_config('app.restaurant_id','01a24bf6-3841-769c-bed6-caeb1a9ed98b',true);
explain analyze select count(*) || '.' || coalesce(sum(o.version), 0) from orders o where o.restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b' and o.status in ('RECEIVED','PREPARING','READY');
rollback;
