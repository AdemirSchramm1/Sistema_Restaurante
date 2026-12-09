-- cria :n pedidos RECEIVED novos no restaurante :'r', copiando o pedido número 2
create temp table src as select o.* from orders o where restaurant_id = :'r' and number = 2 limit 1;
create temp table map as select gen_random_uuid() new_id, g rn from generate_series(1, :n) g;
insert into orders (id, restaurant_id, created_at, created_by, table_id, menu_access_id, client_request_id, business_day, number, status, total, submitted_at, status_changed_at, version, tab_id, source, placed_by)
select m.new_id, s.restaurant_id, now(), s.created_by, s.table_id, s.menu_access_id, gen_random_uuid(), s.business_day, (select max(number) from orders where restaurant_id = :'r') + m.rn,
  'RECEIVED', s.total, now(), now(), 1, s.tab_id, s.source, s.placed_by
from src s cross join map m;
insert into order_lines (id, restaurant_id, created_at, created_by, order_id, position, recipe_id, recipe_version_id, quantity, base_price, unit_price, kitchen_note)
select gen_random_uuid(), l.restaurant_id, now(), l.created_by, m.new_id, l.position, l.recipe_id, l.recipe_version_id, l.quantity, l.base_price, l.unit_price, l.kitchen_note
from order_lines l join src s on l.order_id = s.id cross join map m;
