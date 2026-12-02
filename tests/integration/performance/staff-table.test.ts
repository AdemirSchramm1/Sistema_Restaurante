import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { countingEnv } from "./counting";
import { getStaffMenu, listTableOrders } from "../../../src/application/ordering/staff-orders";

/**
 * Spec 020, US2 cenário 4 (research.md, achado A2): a mesa do Lançar pedido lê a conta aberta só da
 * mesa pedida, numa consulta, e não todas as contas abertas do restaurante com pedidos e pagamentos.
 */
describe("mesa do Lançar pedido lê só a conta da mesa (spec 020, FR-004)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("cardápio e pedidos da mesa: mesmas consultas com 0 e com 6 outras contas abertas, e a conta numa consulta só", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice()]);
    const tableId = b.s.table.tableId;
    const count = async () => {
      counting.take();
      const menu = unwrap(await getStaffMenu(counting.deps, b.m, tableId));
      const menuQueries = counting.take();
      const orders = unwrap(await listTableOrders(counting.deps, b.m, tableId));
      expect(menu.tab?.total).toBe(orders.tab?.total);
      return { menu: menuQueries, orders: counting.take() };
    };

    const alone = await count();
    for (const name of ["1", "2", "3", "4", "5", "6"]) await b.placeAt(name, [b.s.juice()]);
    const crowded = await count();

    expect(crowded).toEqual(alone);
    // A conta da mesa numa consulta (antes: contas, pedidos e pagamentos de todas, 3 consultas).
    expect(alone.menu).toBeLessThanOrEqual(13); // antes: 15
    expect(alone.orders).toBeLessThanOrEqual(10); // antes: 12
  });
});
