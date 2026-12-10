// Validação A5.2 (arquivo temporário, não faz parte do repositório): roda igual em 9c36187 e no main
// e grava os movimentos, saldos, custos e auditoria normalizados em VAL_OUT.
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { sql } from "drizzle-orm";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { orderingScenario, unwrap } from "../ordering/fixtures";
import { itemLine, prepLine } from "../../builders/recipe-data";
import { advanceOrderStatus, cancelOrder } from "../../../src/application/ordering/kitchen";
import { createRecipe } from "../../../src/application/inventory/recipes";
import { setRecipeSalePrice } from "../../../src/application/inventory/product-costs";
import { registerPurchase } from "../../../src/application/inventory/movements";
import { setItemActive } from "../../../src/application/inventory/set-item-active";
import { d } from "../../../src/domain/shared/decimal";

it("baixa em lote = baixa item a item (A5.2)", async () => {
  const env = testEnv();
  const m = await newRestaurant(env);
  const s = await orderingScenario(env, m);
  const chef = await addMember(env, m, ["CHEF"], "Chef Ana");
  // Prato com sub-receita (molho: cebola + bacon) e uma linha que arredonda para zero.
  const xMolho = unwrap(
    await createRecipe(env.deps, m, {
      name: "X-Molho",
      kind: "DISH",
      yieldQuantity: null,
      yieldUnit: null,
      lines: [itemLine(s.pao, "1", "un"), prepLine(s.molho, "50", "g"), itemLine(s.cebola, "0.0001", "g")],
    }),
  ).id;
  unwrap(await setRecipeSalePrice(env.deps, m, xMolho, 1, d("20.00")));
  // Estoque positivo de laranja (custo médio novo) e pouco queijo (a venda passa de positivo a negativo).
  const buy = async (itemId: string, q: string, unit: "kg" | "un", paid: string) =>
    unwrap(
      await registerPurchase(env.deps, m, {
        itemId,
        quantity: d(q),
        unit,
        totalPaid: d(paid),
        occurredAt: env.clock.now(),
        notes: null,
        idempotencyKey: null,
      }),
    );
  await buy(s.laranja, "2", "kg", "9.70");
  await buy(s.queijo, "0.05", "kg", "3.33");
  // Bacon inativo (só aparece pela sub-receita).
  const v = (await ownerTestDb().execute<{ version: number }>(sql`select version from items where id = ${s.bacon}`))
    .rows[0]!.version;
  unwrap(await setItemActive(env.deps, m, s.bacon, v, false));

  const molho = (quantity = 1) => ({ recipeId: xMolho, quantity, unitPrice: "20.00", addons: [], removals: [] });
  const start = async (id: string) => unwrap(await advanceOrderStatus(env.deps, chef, { id, to: "PREPARING", version: 1 }));
  const cancel = async (id: string, used: boolean) =>
    unwrap(await cancelOrder(env.deps, chef, { id, version: 2, reason: "OTHER", note: "validação", ingredientsUsed: used }));

  const o1 = (await s.place([s.burger(2), s.juice(1), molho(1), s.burger(1)])).orderId;
  const o2 = (await s.place([s.burger(1), molho(2)])).orderId;
  const o3 = (await s.place([s.juice(3), s.burger(1), molho(1)])).orderId;
  const o4 = (await s.place([s.juice(1)])).orderId;
  await start(o1);
  await start(o2);
  await cancel(o2, false);
  await start(o3);
  await cancel(o3, true);
  await start(o4);

  const db = ownerTestDb();
  const names = new Map(
    (await db.execute<{ id: string; description: string }>(sql`select id, description from items where restaurant_id = ${m.restaurantId}`)).rows.map(
      (r) => [r.id, r.description],
    ),
  );
  const orderLabel = new Map([[o1, "o1"], [o2, "o2"], [o3, "o3"], [o4, "o4"]]);
  const mv = (
    await db.execute<Record<string, string>>(sql`
      select m.id, m.type, m.item_id, m.order_id, m.quantity::text, m.entered_quantity::text, m.entered_unit,
             m.unit_cost::text, m.total_cost::text, r.code as reason, m.reverses_id, m.notes, m.approved_by, m.idempotency_key
        from stock_movements m left join movement_reasons r on r.id = m.reason_id
       where m.restaurant_id = ${m.restaurantId}`)
  ).rows;
  const byId = new Map(mv.map((x) => [x.id, x]));
  const norm = mv
    .map((x) => ({
      order: x.order_id ? orderLabel.get(x.order_id) : null,
      type: x.type,
      item: names.get(x.item_id),
      quantity: x.quantity,
      entered: `${x.entered_quantity} ${x.entered_unit}`,
      unitCost: x.unit_cost,
      totalCost: x.total_cost,
      reason: x.reason,
      reverses: x.reverses_id ? `${byId.get(x.reverses_id)!.type}:${names.get(byId.get(x.reverses_id)!.item_id)}` : null,
      notes: x.notes,
      approvedBy: x.approved_by,
      key: x.idempotency_key,
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const balances = (
    await db.execute<{ item_id: string; quantity: string }>(sql`select item_id, quantity::text from stock_balances where restaurant_id = ${m.restaurantId}`)
  ).rows
    .map((b) => `${names.get(b.item_id)}=${b.quantity}`)
    .sort();
  const items = (
    await db.execute<Record<string, string>>(sql`
      select description, average_cost::text, last_cost::text, active, stock_unit_locked_at is not null as locked
        from items where restaurant_id = ${m.restaurantId} order by description`)
  ).rows;
  const audit = (
    await db.execute<Record<string, string>>(sql`
      select entity, action, count(*)::int n from audit_log where restaurant_id = ${m.restaurantId} and entity = 'stock_movement'
       group by 1, 2 order by 1, 2`)
  ).rows;
  const auditChanges = (
    await db.execute<{ changes: Record<string, string> }>(sql`
      select changes from audit_log where restaurant_id = ${m.restaurantId} and entity = 'stock_movement'`)
  ).rows
    .map((r) => `${r.changes.type}:${names.get(r.changes.itemId)}:${r.changes.quantity}`)
    .sort();
  writeFileSync(process.env.VAL_OUT!, JSON.stringify({ movements: norm, balances, items, audit, auditChanges }, null, 1));
});
