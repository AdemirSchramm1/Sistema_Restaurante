import { describe, expect, it } from "vitest";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { orderingScenario, unwrap } from "../ordering/fixtures";
import { advanceOrderStatus } from "../../../src/application/ordering/kitchen";
import { ok } from "../../../src/domain/shared/result";

/**
 * Spec 020, FR-001: a baixa em lote grava a auditoria de cada lançamento numa inserção só, com quem
 * tocou "Começar preparo", o mesmo instante para todos e o que foi lançado.
 */
describe("auditoria da baixa do pedido em lote (spec 020)", () => {
  it("uma linha por lançamento, com o cozinheiro, o instante do toque e o item", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const chef = await addMember(env, m, ["CHEF"], "Chef Ana");
    const order = await s.place([s.burger()]);
    env.clock.advance(60_000);
    unwrap(await advanceOrderStatus(env.deps, chef, { id: order.orderId, to: "PREPARING", version: 1 }));

    const r = await ownerTestDb().$client.query(
      `select a.entity_id, a.user_id, a.occurred_at, a.action, a.changes->>'type' as type,
              a.changes->>'itemId' as item_id, a.changes->>'quantity' as quantity,
              m.item_id as movement_item, m.quantity::text as movement_quantity
         from audit_log a join stock_movements m on m.id = a.entity_id
        where a.entity = 'stock_movement' and m.order_id = $1
        order by m.item_id`,
      [order.orderId],
    );
    expect(r.rows.length).toBeGreaterThan(1);
    for (const row of r.rows) {
      expect(row).toMatchObject({
        user_id: chef.userId,
        occurred_at: env.clock.now(),
        action: "CREATE",
        type: "SALE_RECIPE",
        item_id: row.movement_item,
      });
      expect(Number(row.quantity)).toBe(Number(row.movement_quantity));
    }
  });

  it("nada a auditar não grava linha nenhuma", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const count = async () =>
      (
        await ownerTestDb().$client.query(
          "select count(*)::int as n from audit_log where restaurant_id = $1",
          [m.restaurantId],
        )
      ).rows[0].n as number;
    const before = await count();
    await env.deps.tenant(m.restaurantId, async (repos) => ok(await repos.audit.recordMany([])));
    expect(await count()).toBe(before);
  });
});
