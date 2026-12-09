import { describe, expect, it } from "vitest";
import { testEnv } from "../harness";
import { unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { closeTab, getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { giveCourtesy, setDiscount } from "../../../src/application/billing/discounts";
import { getCashSessionReport } from "../../../src/application/cash/reports";
import { d } from "../../../src/domain/shared/decimal";

/** Spec 024, US4-2: descontos e cortesias no relatório do turno; o dinheiro esperado não muda. */
describe("relatório do turno com desconto e cortesia (spec 024)", () => {
  it("soma descontos e cortesias das contas fechadas no turno; esperado = troco + dinheiro recebido", async () => {
    const env = testEnv();
    const b = await billingScenario(env);
    const burgers = await b.s.place([b.s.burger(2)]);
    const juice = await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const version = async () => unwrap(await getTab(env.deps, b.m, tabId)).version;

    const before = unwrap(await getCashSessionReport(env.deps, b.m, b.cashSessionId));
    expect([before.discount, before.courtesy].map((v) => v.toFixed(2))).toEqual(["0.00", "0.00"]);

    unwrap(
      await giveCourtesy(env.deps, b.m, {
        tabId,
        orderId: juice.orderId,
        line: 0,
        quantity: 1,
        reason: "Demora",
        version: await version(),
      }),
    );
    unwrap(
      await setDiscount(env.deps, b.m, {
        tabId,
        kind: "AMOUNT",
        value: d("8"),
        reason: "Casa",
        version: await version(),
      }),
    );
    // Conta aberta ainda não entra no turno.
    const open = unwrap(await getCashSessionReport(env.deps, b.m, b.cashSessionId));
    expect(open.discount.toFixed(2)).toBe("0.00");

    unwrap(
      await addPayment(env.deps, b.cashier, {
        tabId,
        method: "CASH",
        amount: d("66.00"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    await b.deliver(burgers.orderId);
    await b.deliver(juice.orderId);
    unwrap(await closeTab(env.deps, b.cashier, { tabId, version: await version() }));

    const r = unwrap(await getCashSessionReport(env.deps, b.m, b.cashSessionId));
    expect(
      [r.discount, r.courtesy, r.serviceCharge, r.received, r.expected!].map((v) => v.toFixed(2)),
    ).toEqual(["8.00", "9.00", "6.00", "66.00", "66.00"]);
  });
});
