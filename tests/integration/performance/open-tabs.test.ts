import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { countingEnv } from "./counting";
import { listOpenTabs } from "../../../src/application/billing/tabs";
import { d } from "../../../src/domain/shared/decimal";
import { addPayment } from "../../../src/application/billing/payments";

/**
 * Spec 020, SC-002 (medido na T019): no Caixa, as contas abertas vinham em 3 consultas em série
 * (contas, pedidos, pagamentos). Agora numa: a tela lê begin, contas, caixa aberto e commit.
 */
describe("contas abertas do Caixa numa consulta (spec 020)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;
  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("com 1 e com 7 contas abertas: 4 idas, e o total e o pago de cada conta certos", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice(2)]);
    const tabId = await b.tabId();
    unwrap(
      await addPayment(env.deps, b.cashier, {
        tabId,
        method: "PIX",
        amount: d("5.00"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    counting.take();
    const one = unwrap(await listOpenTabs(counting.deps, b.cashier));
    expect(counting.take()).toBe(4);

    for (const name of ["1", "2", "3", "4", "5", "6"]) await b.placeAt(name, [b.s.juice()]);
    counting.take();
    const seven = unwrap(await listOpenTabs(counting.deps, b.cashier));
    expect(counting.take()).toBe(4);

    const mine = seven.tabs.find((t) => t.id === tabId)!;
    expect(one.tabs[0]).toEqual(mine);
    expect([mine.paid.toFixed(2), mine.pendingOrders]).toEqual(["5.00", 1]);
    expect(seven.tabs).toHaveLength(7);
  });
});
