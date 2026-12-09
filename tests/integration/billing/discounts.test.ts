import { describe, expect, it } from "vitest";
import { ownerTestDb, testEnv, type TestEnv } from "../harness";
import { code, unwrap } from "../ordering/fixtures";
import { billingScenario } from "./fixtures";
import { closeTab, getTab, listOpenTabs, listTabs, reopenTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import {
  giveCourtesy,
  removeCourtesy,
  removeDiscount,
  setDiscount,
} from "../../../src/application/billing/discounts";
import { getServiceChargeSettings, setCashierDiscountLimit } from "../../../src/application/billing/settings";
import { cancelOrder } from "../../../src/application/ordering/kitchen";
import { listTableOrders } from "../../../src/application/ordering/staff-orders";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Spec 024: cortesia por linha e desconto da conta. Mesa 12 com 2 × X-Burger (R$ 34,00 cada, com
 * queijo) num pedido e 1 Suco (R$ 9,00) noutro: subtotal R$ 77,00, taxa 10%.
 */

const db = () => ownerTestDb().$client;
const money = (v: { toFixed(n: number): string }) => v.toFixed(2);

async function setup(env: TestEnv) {
  const b = await billingScenario(env);
  const burgers = await b.s.place([b.s.burger(2)]);
  const juice = await b.s.place([b.s.juice()]);
  const tabId = await b.tabId();
  const version = async () => unwrap(await getTab(env.deps, b.cashier, tabId)).version;
  return { ...b, tabId, burgers: burgers.orderId, juice: juice.orderId, version };
}

const totals = (t: {
  subtotal: { toFixed(n: number): string };
  courtesy: { toFixed(n: number): string };
  discount: { toFixed(n: number): string };
  serviceCharge: { toFixed(n: number): string };
  total: { toFixed(n: number): string };
}) => [t.subtotal, t.courtesy, t.discount, t.serviceCharge, t.total].map(money);

async function pay(env: TestEnv, t: Awaited<ReturnType<typeof setup>>, amount: string) {
  unwrap(
    await addPayment(env.deps, t.cashier, {
      tabId: t.tabId,
      method: "PIX",
      amount: d(amount),
      received: null,
      clientRequestId: crypto.randomUUID(),
    }),
  );
}

describe("cortesia por linha (spec 024, US1)", () => {
  it("cortesia do Suco: cortesias R$ 9,00, serviço sobre 68,00, total R$ 74,80; histórico e auditoria", async () => {
    const env = testEnv();
    const t = await setup(env);
    // R$ 9,00 passa dos 10% do caixa (R$ 7,70): o gerente sobe o limite para 20%.
    const { version } = unwrap(await getServiceChargeSettings(env.deps, t.m));
    unwrap(await setCashierDiscountLimit(env.deps, t.m, { limit: d("20"), version }));
    env.clock.advance(60_000);
    const r = unwrap(
      await giveCourtesy(env.deps, t.cashier, {
        tabId: t.tabId,
        orderId: t.juice,
        line: 0,
        quantity: 1,
        reason: "  Demora na cozinha  ",
        version: await t.version(),
      }),
    );
    const tab = unwrap(await getTab(env.deps, t.cashier, t.tabId));
    expect(totals(tab)).toEqual(["77.00", "9.00", "0.00", "6.80", "74.80"]);
    expect(tab.courtesies).toEqual([
      {
        id: r.courtesyId,
        orderId: t.juice,
        line: 0,
        quantity: 1,
        amount: d("9.00"),
        reason: "Demora na cozinha",
        byName: "Caixa Carla",
        at: env.clock.now(),
      },
    ]);
    expect(tab.events.at(-1)).toEqual({
      kind: "COURTESY_GIVEN",
      reason: "Demora na cozinha",
      details: { product: "Suco", quantity: 1, amount: "9.00" },
      userName: "Caixa Carla",
      at: env.clock.now(),
    });
    const audit = await db().query(
      "select action, changes from audit_log where entity = 'table_tab' and entity_id = $1 order by occurred_at",
      [t.tabId],
    );
    expect(audit.rows).toEqual([
      {
        action: "UPDATE",
        changes: { courtesy: [null, { orderId: t.juice, line: 0, quantity: 1, amount: "9.00" }] },
      },
    ]);
  });

  it("1 de 2 X-Burger: cortesia de R$ 34,00; tirar devolve o valor e deixa dar de novo", async () => {
    const env = testEnv();
    const t = await setup(env);
    const given = unwrap(
      await giveCourtesy(env.deps, t.m, {
        tabId: t.tabId,
        orderId: t.burgers,
        line: 0,
        quantity: 1,
        reason: "Aniversário",
        version: await t.version(),
      }),
    );
    expect(totals(unwrap(await getTab(env.deps, t.m, t.tabId)))).toEqual([
      "77.00",
      "34.00",
      "0.00",
      "4.30",
      "47.30",
    ]);
    unwrap(
      await removeCourtesy(env.deps, t.m, {
        tabId: t.tabId,
        courtesyId: given.courtesyId,
        version: await t.version(),
      }),
    );
    const back = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(back)).toEqual(["77.00", "0.00", "0.00", "7.70", "84.70"]);
    expect(back.courtesies).toEqual([]);
    expect(back.events.at(-1)).toMatchObject({
      kind: "COURTESY_REMOVED",
      reason: null,
      details: { product: "X-Burger", quantity: 1, amount: "34.00" },
    });
    // Tirar de novo: a cortesia já não está ativa.
    expect(
      code(
        await removeCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          courtesyId: given.courtesyId,
          version: back.version,
        }),
      ),
    ).toBe("NOT_FOUND");
    expect(
      code(
        await giveCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          orderId: t.burgers,
          line: 0,
          quantity: 2,
          reason: "Aniversário",
          version: back.version,
        }),
      ),
    ).toBe("OK");
  });

  it("recusas: linha com cortesia, quantidade, linha que não existe, motivo, pedido cancelado", async () => {
    const env = testEnv();
    const t = await setup(env);
    const give = async (input: Partial<Parameters<typeof giveCourtesy>[2]>) =>
      code(
        await giveCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          orderId: t.burgers,
          line: 0,
          quantity: 1,
          reason: "Aniversário",
          version: await t.version(),
          ...input,
        }),
      );
    expect(await give({ quantity: 3 })).toBe("INVALID_QUANTITY");
    expect(await give({ line: 1 })).toBe("NOT_FOUND");
    expect(await give({ orderId: crypto.randomUUID() })).toBe("NOT_FOUND");
    expect(await give({ orderId: "x" })).toBe("NOT_FOUND");
    expect(await give({ tabId: "x" })).toBe("NOT_FOUND");
    expect(await give({ tabId: crypto.randomUUID() })).toBe("NOT_FOUND");
    expect(await give({ reason: "   " })).toBe("REASON_REQUIRED");
    expect(await give({ reason: "x".repeat(141) })).toBe("NOTE_TOO_LONG");
    expect(await give({})).toBe("OK");
    expect(await give({})).toBe("COURTESY_EXISTS");

    const v = (await db().query("select version from orders where id = $1", [t.juice])).rows[0].version;
    unwrap(
      await cancelOrder(env.deps, t.chef, {
        id: t.juice,
        reason: "CUSTOMER_GAVE_UP",
        note: null,
        version: v,
      }),
    );
    expect(await give({ orderId: t.juice })).toBe("ORDER_CANCELLED");
  });

  it("pedido cancelado depois da cortesia: a cortesia deixa de contar", async () => {
    const env = testEnv();
    const t = await setup(env);
    unwrap(
      await giveCourtesy(env.deps, t.m, {
        tabId: t.tabId,
        orderId: t.juice,
        line: 0,
        quantity: 1,
        reason: "Demora",
        version: await t.version(),
      }),
    );
    const v = (await db().query("select version from orders where id = $1", [t.juice])).rows[0].version;
    unwrap(
      await cancelOrder(env.deps, t.chef, {
        id: t.juice,
        reason: "CUSTOMER_GAVE_UP",
        note: null,
        version: v,
      }),
    );
    const tab = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(tab)).toEqual(["68.00", "0.00", "0.00", "6.80", "74.80"]);
  });
});

describe("desconto da conta (spec 024, US2)", () => {
  it("10%: −R$ 7,70, serviço 6,93, total 76,23; trocar para R$ 5,00; tirar; histórico e auditoria", async () => {
    const env = testEnv();
    const t = await setup(env);
    unwrap(
      await setDiscount(env.deps, t.m, {
        tabId: t.tabId,
        kind: "PERCENT",
        value: d("10"),
        reason: "Cliente da casa",
        version: await t.version(),
      }),
    );
    const ten = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(ten)).toEqual(["77.00", "0.00", "7.70", "6.93", "76.23"]);
    expect(ten.discountRule).toEqual({ kind: "PERCENT", value: d("10"), reason: "Cliente da casa" });

    unwrap(
      await setDiscount(env.deps, t.m, {
        tabId: t.tabId,
        kind: "AMOUNT",
        value: d("5"),
        reason: "Combinado",
        version: ten.version,
      }),
    );
    const five = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(five)).toEqual(["77.00", "0.00", "5.00", "7.20", "79.20"]);

    unwrap(await removeDiscount(env.deps, t.m, { tabId: t.tabId, version: five.version }));
    const none = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(none)).toEqual(["77.00", "0.00", "0.00", "7.70", "84.70"]);
    expect(none.discountRule).toBe(null);
    expect(none.events.slice(-3).map((e) => [e.kind, e.reason, e.details])).toEqual([
      ["DISCOUNT_SET", "Cliente da casa", { kind: "PERCENT", value: "10.00", amount: "7.70" }],
      ["DISCOUNT_SET", "Combinado", { kind: "AMOUNT", value: "5.00", amount: "5.00" }],
      ["DISCOUNT_REMOVED", null, { kind: "AMOUNT", value: "5.00" }],
    ]);
    const audit = await db().query(
      "select changes from audit_log where entity = 'table_tab' and entity_id = $1 order by occurred_at",
      [t.tabId],
    );
    expect(audit.rows.map((r) => r.changes)).toEqual([
      { discount: [null, { kind: "PERCENT", value: "10.00", reason: "Cliente da casa" }] },
      {
        discount: [
          { kind: "PERCENT", value: "10.00", reason: "Cliente da casa" },
          { kind: "AMOUNT", value: "5.00", reason: "Combinado" },
        ],
      },
      { discount: [{ kind: "AMOUNT", value: "5.00", reason: "Combinado" }, null] },
    ]);
    expect(code(await removeDiscount(env.deps, t.m, { tabId: t.tabId, version: none.version }))).toBe(
      "NO_DISCOUNT",
    );
  });

  it("desconto vale sobre o subtotal menos as cortesias; R$ acima da base é recusado", async () => {
    const env = testEnv();
    const t = await setup(env);
    unwrap(
      await giveCourtesy(env.deps, t.m, {
        tabId: t.tabId,
        orderId: t.juice,
        line: 0,
        quantity: 1,
        reason: "Demora",
        version: await t.version(),
      }),
    );
    const set = async (kind: "AMOUNT" | "PERCENT", value: string) =>
      code(
        await setDiscount(env.deps, t.m, {
          tabId: t.tabId,
          kind,
          value: d(value),
          reason: "Teste",
          version: await t.version(),
        }),
      );
    expect(await set("AMOUNT", "68.01")).toBe("DISCOUNT_ABOVE_BASE");
    const noReason = await setDiscount(env.deps, t.m, {
      tabId: t.tabId,
      kind: "AMOUNT",
      value: d("1"),
      reason: "  ",
      version: await t.version(),
    });
    expect(code(noReason)).toBe("REASON_REQUIRED");
    expect(await set("AMOUNT", "0")).toBe("INVALID_DISCOUNT");
    expect(await set("PERCENT", "101")).toBe("INVALID_DISCOUNT");
    expect(await set("PERCENT", "50")).toBe("OK");
    expect(totals(unwrap(await getTab(env.deps, t.m, t.tabId)))).toEqual([
      "77.00",
      "9.00",
      "34.00",
      "3.40",
      "37.40",
    ]);
  });
});

describe("quem pode e limite do caixa (spec 024, US3)", () => {
  it("caixa: até 10% (R$ 7,70) entre cortesias e desconto; gerente sem limite; garçom não", async () => {
    const env = testEnv();
    const t = await setup(env);
    const discount = async (ctx: typeof t.m, value: string) =>
      setDiscount(env.deps, ctx, {
        tabId: t.tabId,
        kind: "AMOUNT",
        value: d(value),
        reason: "Teste",
        version: await t.version(),
      });
    const over = await discount(t.cashier, "7.71");
    expect(code(over)).toBe("DISCOUNT_LIMIT");
    if (!over.ok) expect(over.error.details).toEqual({ limit: "10", max: "7.70" });
    expect(code(await discount(t.cashier, "7.70"))).toBe("OK");
    // Cortesia do Suco (R$ 9,00) pelo caixa passaria do limite com o desconto já dado.
    const courtesy = async (ctx: typeof t.m) =>
      code(
        await giveCourtesy(env.deps, ctx, {
          tabId: t.tabId,
          orderId: t.juice,
          line: 0,
          quantity: 1,
          reason: "Demora",
          version: await t.version(),
        }),
      );
    expect(await courtesy(t.cashier)).toBe("DISCOUNT_LIMIT");
    expect(await courtesy(t.m)).toBe("OK");
    expect(code(await discount(t.waiter, "1"))).toBe("FORBIDDEN");
    const denied = await db().query(
      "select changes from audit_log where entity = 'table_tab' and action = 'DENIED' and entity_id = $1",
      [t.tabId],
    );
    expect(denied.rows).toEqual([{ changes: { action: "tab.discount" } }]);
  });

  it("gerente muda o limite (0 = caixa não dá nada); caixa não muda; auditoria", async () => {
    const env = testEnv();
    const t = await setup(env);
    const s = unwrap(await getServiceChargeSettings(env.deps, t.cashier));
    expect(money(s.cashierDiscountLimit)).toBe("10.00");
    expect(
      code(await setCashierDiscountLimit(env.deps, t.cashier, { limit: d("0"), version: s.version })),
    ).toBe("FORBIDDEN");
    expect(code(await setCashierDiscountLimit(env.deps, t.m, { limit: d("101"), version: s.version }))).toBe(
      "INVALID_LIMIT",
    );
    unwrap(await setCashierDiscountLimit(env.deps, t.m, { limit: d("0"), version: s.version }));
    expect(code(await setCashierDiscountLimit(env.deps, t.m, { limit: d("5"), version: s.version }))).toBe(
      "STALE_RECORD",
    );
    const after = unwrap(await getServiceChargeSettings(env.deps, t.m));
    unwrap(await setCashierDiscountLimit(env.deps, t.m, { limit: d("0"), version: after.version }));
    const audit = await db().query(
      "select changes from audit_log where entity = 'restaurant' and changes ? 'cashierDiscountLimit'",
    );
    expect(audit.rows).toEqual([{ changes: { cashierDiscountLimit: ["10.00", "0.00"] } }]);
    const r = await setDiscount(env.deps, t.cashier, {
      tabId: t.tabId,
      kind: "AMOUNT",
      value: d("0.01"),
      reason: "Teste",
      version: await t.version(),
    });
    expect(r.ok ? null : r.error.details).toEqual({ limit: "0", max: "0.00" });
  });
});

describe("casos-limite (spec 024)", () => {
  it("pago acima do novo total é recusado, com o pago e o total", async () => {
    const env = testEnv();
    const t = await setup(env);
    await pay(env, t, "80.00");
    const r = await setDiscount(env.deps, t.m, {
      tabId: t.tabId,
      kind: "PERCENT",
      value: d("10"),
      reason: "Teste",
      version: await t.version(),
    });
    expect(code(r)).toBe("PAID_ABOVE_TOTAL");
    if (!r.ok) expect(r.error.details).toEqual({ paid: "80.00", total: "76.23" });
    const c = await giveCourtesy(env.deps, t.m, {
      tabId: t.tabId,
      orderId: t.juice,
      line: 0,
      quantity: 1,
      reason: "Demora",
      version: await t.version(),
    });
    expect(c.ok ? null : c.error.details).toEqual({ paid: "80.00", total: "74.80" });
  });

  it("versão antiga e conta fechada são recusadas", async () => {
    const env = testEnv();
    const t = await setup(env);
    const old = await t.version();
    await t.s.place([t.s.juice()]);
    const input = { tabId: t.tabId, kind: "AMOUNT" as const, value: d("1"), reason: "x", version: old };
    expect(code(await setDiscount(env.deps, t.m, input))).toBe("STALE_RECORD");
    expect(code(await removeDiscount(env.deps, t.m, { tabId: t.tabId, version: old }))).toBe("STALE_RECORD");
    expect(
      code(
        await removeCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          courtesyId: crypto.randomUUID(),
          version: old,
        }),
      ),
    ).toBe("STALE_RECORD");
    await db().query(
      "update table_tabs set status = 'CLOSED', closed_at = now(), closed_by = $1, closed_day = '2026-11-11', subtotal = 86, service_charge = 0, total = 86 where id = $2",
      [t.m.userId, t.tabId],
    );
    const v = await t.version();
    expect(code(await setDiscount(env.deps, t.m, { ...input, version: v }))).toBe("TAB_CLOSED");
    expect(code(await removeDiscount(env.deps, t.m, { tabId: t.tabId, version: v }))).toBe("TAB_CLOSED");
    expect(
      code(
        await removeCourtesy(env.deps, t.m, { tabId: t.tabId, courtesyId: crypto.randomUUID(), version: v }),
      ),
    ).toBe("TAB_CLOSED");
    expect(
      code(
        await giveCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          orderId: t.juice,
          line: 0,
          quantity: 1,
          reason: "x",
          version: v,
        }),
      ),
    ).toBe("TAB_CLOSED");
    expect(code(await removeDiscount(env.deps, t.m, { tabId: "x", version: v }))).toBe("NOT_FOUND");
    expect(code(await removeDiscount(env.deps, t.m, { tabId: crypto.randomUUID(), version: v }))).toBe(
      "NOT_FOUND",
    );
    expect(code(await setDiscount(env.deps, t.m, { ...input, tabId: crypto.randomUUID() }))).toBe(
      "NOT_FOUND",
    );
    expect(code(await setDiscount(env.deps, t.m, { ...input, tabId: "x" }))).toBe("NOT_FOUND");
    expect(code(await removeCourtesy(env.deps, t.m, { tabId: "x", courtesyId: "y", version: v }))).toBe(
      "NOT_FOUND",
    );
    expect(code(await setDiscount(env.deps, t.waiter, input))).toBe("FORBIDDEN");
    expect(code(await removeDiscount(env.deps, t.waiter, { tabId: t.tabId, version: v }))).toBe("FORBIDDEN");
    expect(
      code(
        await removeCourtesy(env.deps, t.waiter, {
          tabId: t.tabId,
          courtesyId: crypto.randomUUID(),
          version: v,
        }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      code(
        await giveCourtesy(env.deps, t.waiter, {
          tabId: t.tabId,
          orderId: t.juice,
          line: 0,
          quantity: 1,
          reason: "x",
          version: v,
        }),
      ),
    ).toBe("FORBIDDEN");
  });

  it("tudo em cortesia: total R$ 0,00 e fecha sem pagamento", async () => {
    const env = testEnv();
    const t = await setup(env);
    for (const [orderId, quantity] of [
      [t.burgers, 2],
      [t.juice, 1],
    ] as const)
      unwrap(
        await giveCourtesy(env.deps, t.m, {
          tabId: t.tabId,
          orderId,
          line: 0,
          quantity,
          reason: "Inauguração",
          version: await t.version(),
        }),
      );
    await t.deliver(t.burgers);
    await t.deliver(t.juice);
    unwrap(await closeTab(env.deps, t.cashier, { tabId: t.tabId, version: await t.version() }));
    const closed = await db().query(
      "select subtotal, courtesy, discount, service_charge, total from table_tabs where id = $1",
      [t.tabId],
    );
    expect(closed.rows[0]).toEqual({
      subtotal: "77.00",
      courtesy: "77.00",
      discount: "0.00",
      service_charge: "0.00",
      total: "0.00",
    });
  });
});

describe("fechar, consultar e reabrir (spec 024, US4)", () => {
  it("o retrato guarda desconto e cortesias; contas fechadas somam; reabrir guarda os valores de antes", async () => {
    const env = testEnv();
    const t = await setup(env);
    unwrap(
      await giveCourtesy(env.deps, t.m, {
        tabId: t.tabId,
        orderId: t.juice,
        line: 0,
        quantity: 1,
        reason: "Demora",
        version: await t.version(),
      }),
    );
    unwrap(
      await setDiscount(env.deps, t.m, {
        tabId: t.tabId,
        kind: "AMOUNT",
        value: d("8"),
        reason: "Cliente da casa",
        version: await t.version(),
      }),
    );
    // 77 − 9 − 8 = 60; serviço 6,00; total 66,00.
    const open = unwrap(await listOpenTabs(env.deps, t.cashier)).tabs[0]!;
    expect(money(open.total)).toBe("66.00");
    const table = unwrap(await listTableOrders(env.deps, t.waiter, t.s.table.tableId));
    expect(table.tab?.total).toBe("66.00");

    await pay(env, t, "66.00");
    await t.deliver(t.burgers);
    await t.deliver(t.juice);
    unwrap(await closeTab(env.deps, t.cashier, { tabId: t.tabId, version: await t.version() }));
    const closed = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(totals(closed)).toEqual(["77.00", "9.00", "8.00", "6.00", "66.00"]);
    expect(closed.events.at(-1)?.details).toEqual({
      subtotal: "77.00",
      courtesy: "9.00",
      discount: "8.00",
      serviceCharge: "6.00",
      total: "66.00",
      paid: "66.00",
    });

    const day = (await db().query("select closed_day::text from table_tabs where id = $1", [t.tabId])).rows[0]
      .closed_day as string;
    const report = unwrap(await listTabs(env.deps, t.m, { from: day, to: day }));
    expect(report.tabs.map((x) => [money(x.discount), money(x.courtesy), money(x.total)])).toEqual([
      ["8.00", "9.00", "66.00"],
    ]);
    expect([report.summary.discount, report.summary.courtesy].map(money)).toEqual(["8.00", "9.00"]);

    unwrap(await reopenTab(env.deps, t.m, { tabId: t.tabId, reason: "Pix errado", version: closed.version }));
    const reopened = unwrap(await getTab(env.deps, t.m, t.tabId));
    expect(reopened.events.at(-1)?.details).toMatchObject({
      previous: {
        subtotal: "77.00",
        courtesy: "9.00",
        discount: "8.00",
        serviceCharge: "6.00",
        total: "66.00",
      },
    });
    expect(totals(reopened)).toEqual(["77.00", "9.00", "8.00", "6.00", "66.00"]);
    const row = await db().query("select courtesy, discount from table_tabs where id = $1", [t.tabId]);
    expect(row.rows[0]).toEqual({ courtesy: "0.00", discount: "0.00" });
  });
});
