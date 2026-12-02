import { describe, expect, it } from "vitest";
import { testEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "./fixtures";
import { getStaffMenu, listTableOrders } from "../../../src/application/ordering/staff-orders";

/**
 * A conta que a mesa do Lançar pedido mostra (spec 015; lida só para a mesa na spec 020): nenhuma
 * antes do primeiro pedido, a conta aberta da mesa com o total depois, e a de outra mesa nunca.
 */
describe("conta aberta da mesa no Lançar pedido", () => {
  it("sem pedido, sem conta; com pedido, o total da conta desta mesa e não o da outra", async () => {
    const env = testEnv();
    const b = await billingScenario(env);
    const tableId = b.s.table.tableId;
    expect(unwrap(await getStaffMenu(env.deps, b.waiter, tableId)).tab).toBeNull();

    await b.s.place([b.s.juice(2)]);
    await b.placeAt("7", [b.s.juice()]);
    const menu = unwrap(await getStaffMenu(env.deps, b.waiter, tableId));
    const orders = unwrap(await listTableOrders(env.deps, b.waiter, tableId));
    expect(menu.tab?.id).toBe(await b.tabId());
    // 2 sucos de R$ 9,00 e a taxa de serviço de 10%; o suco da mesa 7 não entra.
    expect(menu.tab?.total).toBe("19.80");
    expect(orders.tab?.total).toBe("19.80");
  });
});
