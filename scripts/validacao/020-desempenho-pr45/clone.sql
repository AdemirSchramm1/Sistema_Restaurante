-- clona :n pedidos entregues como abertos (RECEIVED/PREPARING/READY) com número >= 10000
create temp table src as
  select o.*, row_number() over (order by o.submitted_at desc) rn from orders o where status='DELIVERED' and exists (select 1 from order_lines l where l.order_id = o.id) limit :n;
create temp table map as select id old_id, gen_random_uuid() new_id, rn from src;
insert into orders (id, restaurant_id, created_at, created_by, table_id, menu_access_id, client_request_id, business_day, number, status, total, submitted_at, status_changed_at, version, tab_id, source, placed_by)
select m.new_id, s.restaurant_id, now(), s.created_by, s.table_id, s.menu_access_id, gen_random_uuid(), (now() at time zone 'America/Sao_Paulo')::date, (select coalesce(max(number),10000) from orders where number>=10000) + s.rn,
  (case s.rn % 3 when 0 then 'RECEIVED' when 1 then 'PREPARING' else 'READY' end)::order_status,
  s.total, now() - (s.rn % 40) * interval '1 minute', now(), 1, s.tab_id, s.source, s.placed_by
from src s join map m on m.old_id = s.id;
create temp table lmap as select l.id old_id, gen_random_uuid() new_id, m.new_id order_id from order_lines l join map m on m.old_id = l.order_id;
insert into order_lines (id, restaurant_id, created_at, created_by, order_id, position, recipe_id, recipe_version_id, quantity, base_price, unit_price, kitchen_note)
select lm.new_id, l.restaurant_id, now(), l.created_by, lm.order_id, l.position, l.recipe_id, l.recipe_version_id, l.quantity, l.base_price, l.unit_price, l.kitchen_note
from order_lines l join lmap lm on lm.old_id = l.id;
insert into order_line_addons (id, restaurant_id, created_at, created_by, order_line_id, addon_id, name, times, unit_price, item_id, sub_recipe_id, quantity, unit_id) select gen_random_uuid(), a.restaurant_id, now(), a.created_by, lm.new_id, a.addon_id, a.name, a.times, a.unit_price, a.item_id, a.sub_recipe_id, a.quantity, a.unit_id from order_line_addons a join lmap lm on lm.old_id = a.order_line_id;
insert into order_line_removals (id, restaurant_id, created_at, created_by, order_line_id, item_id, sub_recipe_id, label) select gen_random_uuid(), a.restaurant_id, now(), a.created_by, lm.new_id, a.item_id, a.sub_recipe_id, a.label from order_line_removals a join lmap lm on lm.old_id = a.order_line_id;
select status, count(*) from orders where status in ('RECEIVED','PREPARING','READY') group by 1;
