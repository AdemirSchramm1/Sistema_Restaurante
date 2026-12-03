import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { code, tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { countingEnv } from "../performance/counting";
import { cardAccess, cardOrder, db, inRepos, recipeVersion } from "./fixtures";
import { createCards, listCards, setCardActive } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import {
  getStaffMenu,
  listTableOrders,
  listTablesForStaff,
  peekCard,
  placeStaffOrder,
} from "../../../src/application/ordering/staff-orders";
import { cancelOrder } from "../../../src/application/ordering/kitchen";
import { addPayment } from "../../../src/application/billing/payments";
import { closeTab, getTab } from "../../../src/application/billing/tabs";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Spec 021, US3 (T032): o garçom lança o pedido na comanda. Mesa 12 da spec 011 (X-Burger com 2
 * Fatia de queijo a R$ 34,00, Suco a R$ 9,00, taxa de 10%) e as Comandas 045 a 047.
 */
async function scenario(env: TestEnv, mode: "CARD" | "TABLE" = "CARD") {
  const b = await billingScenario(env);
  if (mode === "CARD") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  }
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const printed = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 47));
  const card = (n: number) => printed.find((c) => c.number === n)!;
  const burger = (quantity = 2, kitchenNote: string | null = null) => ({
    ...b.s.burger(quantity),
    kitchenNote,
  });
  const juice = (quantity = 1) => ({ ...b.s.juice(quantity), kitchenNote: null });
  /** O envio do garçom na Mesa 12 (ou em `over.tableId`), na comanda `n`. */
  const input = (n: number | null, lines: unknown[], over: Record<string, unknown> = {}) => ({
    tableId: b.s.table.tableId,
    clientRequestId: crypto.randomUUID(),
    tabIdSeen: null,
    lines,
    ...(n !== null && { card: { number: n } }),
    ...over,
  });
  const place = async (n: number, lines: unknown[], over: Record<string, unknown> = {}) =>
    unwrap(await placeStaffOrder(env.deps, b.waiter, input(n, lines, over)));
  const cardTab = async (n: number) =>
    (
      await db().query<{ id: string }>("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
        card(n).id,
      ])
    ).rows[0]?.id ?? null;
  const deactivate = async (n: number) => {
    const row = unwrap(await listCards(env.deps, b.m, { search: String(n) })).cards[0]!;
    unwrap(await setCardActive(env.deps, b.m, { id: row.id, active: false, version: row.version }));
  };
  const count = async (table: "orders" | "table_tabs") =>
    (
      await db().query<{ n: number }>(`select count(*)::int as n from ${table} where restaurant_id = $1`, [
        b.m.restaurantId,
      ])
    ).rows[0]!.n;
  return { ...b, card, burger, juice, input, place, cardTab, deactivate, count };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

describe("garçom lança o pedido na comanda (spec 021, US3)", () => {
  it("lê a comanda pelo código e pelo número: livre, em uso, inválida, de outro restaurante, que não existe e inativa", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const other = await scenario(env);
    expect(unwrap(await peekCard(env.deps, t.waiter, { code: t.card(45).qrToken }))).toEqual({
      number: 45,
      label: "Comanda 045",
      tabId: null,
    });
    await t.place(45, [t.juice()]);
    expect(unwrap(await peekCard(env.deps, t.waiter, { number: 45 }))).toEqual({
      number: 45,
      label: "Comanda 045",
      tabId: await t.cardTab(45),
    });
    // Código de outro restaurante e código que não existe: a mesma resposta, nada vaza (FR-014).
    for (const unknown of [other.card(45).qrToken, "A".repeat(43)])
      expect(await peekCard(env.deps, t.waiter, { code: unknown })).toEqual({
        ok: false,
        error: { code: "CARD_INVALID" },
      });
    expect(await peekCard(env.deps, t.waiter, { number: 999 })).toEqual({
      ok: false,
      error: { code: "CARD_NOT_FOUND", details: { number: 999 } },
    });
    await t.deactivate(47);
    for (const by of [{ code: t.card(47).qrToken }, { number: 47 }])
      expect(await peekCard(env.deps, t.waiter, by)).toEqual({
        ok: false,
        error: { code: "CARD_INACTIVE", details: { number: 47 } },
      });
    for (const bad of [
      null,
      {},
      { number: 0 },
      { number: 10_000 },
      { number: 4.5 },
      { number: "45" },
      { code: 45 },
      { code: t.card(45).qrToken, number: 45 },
    ])
      expect(code(await peekCard(env.deps, t.waiter, bad))).toBe("VALIDATION");
    expect(code(await peekCard(env.deps, t.chef, { number: 45 }))).toBe("FORBIDDEN");
  });

  it("o primeiro pedido abre a conta da comanda; o de outra mesa entra nela; o pedido tem mesa, comanda e quem lançou", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    const first = unwrap(
      await placeStaffOrder(env.deps, t.waiter, t.input(45, [t.burger(2, "mal passado")])),
    );
    expect(first).toEqual({
      orderId: expect.any(String),
      number: 1,
      total: "68.00",
      tableName: "12",
      cardLabel: "Comanda 045",
      previousTabClosed: false,
    });
    const tab45 = await t.cardTab(45);
    const second = await t.place(45, [t.juice()], { tableId: seven.tableId });
    expect(second).toMatchObject({ number: 2, tableName: "7", cardLabel: "Comanda 045" });
    const third = await t.place(46, [t.juice()]);

    const rows = await db().query(
      "select id, table_id, card_id, tab_id, source, placed_by from orders where restaurant_id = $1 order by number",
      [t.m.restaurantId],
    );
    const staff = { source: "STAFF", placed_by: t.waiter.userId };
    expect(rows.rows).toEqual([
      { id: first.orderId, table_id: t.s.table.tableId, card_id: t.card(45).id, tab_id: tab45, ...staff },
      { id: second.orderId, table_id: seven.tableId, card_id: t.card(45).id, tab_id: tab45, ...staff },
      {
        id: third.orderId,
        table_id: t.s.table.tableId,
        card_id: t.card(46).id,
        tab_id: await t.cardTab(46),
        ...staff,
      },
    ]);
    const tabs = await db().query(
      `select c.number, t.table_id from table_tabs t join tab_cards c on c.id = t.card_id
        where t.restaurant_id = $1 and t.status = 'OPEN' order by c.number`,
      [t.m.restaurantId],
    );
    expect(tabs.rows).toEqual([
      { number: 45, table_id: null },
      { number: 46, table_id: null },
    ]);
    expect(await t.count("table_tabs")).toBe(2);
    const opened = await db().query(
      "select user_id, details from tab_events where tab_id = $1 and kind = 'OPENED'",
      [tab45],
    );
    expect(opened.rows).toEqual([
      { user_id: t.waiter.userId, details: { orderId: first.orderId, source: "STAFF" } },
    ]);
    const audit = await db().query(
      "select changes from audit_log where entity = 'order' and entity_id = $1",
      [first.orderId],
    );
    expect(audit.rows).toEqual([
      { changes: { source: "STAFF", tableId: t.s.table.tableId, number: 1, total: "68.00", card: 45 } },
    ]);
  });

  it("toque duplo lança uma vez; o mesmo envio com outra comanda é recusado; comanda que não existe ou inativa não grava nada", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const input = t.input(45, [t.juice()]);
    const sent = unwrap(await placeStaffOrder(env.deps, t.waiter, input));
    expect(unwrap(await placeStaffOrder(env.deps, t.waiter, input))).toEqual(sent);
    expect(code(await placeStaffOrder(env.deps, t.waiter, { ...input, card: { number: 46 } }))).toBe(
      "REQUEST_REUSED",
    );

    await t.deactivate(47);
    expect(await placeStaffOrder(env.deps, t.waiter, t.input(999, [t.juice()]))).toEqual({
      ok: false,
      error: { code: "CARD_NOT_FOUND", details: { number: 999 } },
    });
    expect(await placeStaffOrder(env.deps, t.waiter, t.input(47, [t.juice()]))).toEqual({
      ok: false,
      error: { code: "CARD_INACTIVE", details: { number: 47 } },
    });
    for (const card of [{ number: 0 }, { number: 10_000 }, { code: t.card(45).qrToken }, null])
      expect(code(await placeStaffOrder(env.deps, t.waiter, t.input(null, [t.juice()], { card })))).toBe(
        "VALIDATION",
      );
    expect(await t.count("orders")).toBe(1);
    expect(await t.count("table_tabs")).toBe(1);
  });

  it("no modo mesa, o envio com comanda (tela de antes da troca) é recusado sem gravar nada", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    expect(code(await placeStaffOrder(env.deps, t.waiter, t.input(45, [t.juice()])))).toBe(
      "TAB_MODE_CHANGED",
    );
    expect(await t.count("orders")).toBe(0);
    expect(await t.count("table_tabs")).toBe(0);
  });

  it("a conta da comanda fechou depois da leitura: o pedido abre uma conta nova e avisa", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const first = await t.place(45, [t.juice()]);
    const seen = unwrap(await peekCard(env.deps, t.waiter, { number: 45 })).tabId!;
    await t.deliver(first.orderId);
    unwrap(
      await addPayment(env.deps, t.cashier, {
        tabId: seen,
        method: "PIX",
        amount: d("9.90"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    const { version } = unwrap(await getTab(env.deps, t.cashier, seen));
    unwrap(await closeTab(env.deps, t.cashier, { tabId: seen, version }));

    expect((await t.place(45, [t.juice()], { tabIdSeen: seen })).previousTabClosed).toBe(true);
    const now = (await t.cardTab(45))!;
    expect(now).not.toBe(seen);
    expect((await t.place(45, [t.juice()], { tabIdSeen: now })).previousTabClosed).toBe(false);
  });
});

/**
 * Mesa 12 com a Comanda 045 (R$ 68,00) e a 046 (R$ 52,00, pronto para levar); a 047 só com um pedido
 * cancelado. A 045 também pediu na Mesa 7 (R$ 9,00) e a 046, pelo celular (R$ 12,00). Mesa 4 livre.
 */
async function crowded(env: TestEnv) {
  const t = await scenario(env);
  const four = await tableWithQr(env, t.m, "4");
  const seven = await tableWithQr(env, t.m, "7");
  const a = await t.place(45, [t.burger(2)]);
  env.clock.advance(60_000);
  const b = await t.place(46, [t.burger(1), t.juice(2)]);
  env.clock.advance(60_000);
  const c = await t.place(47, [t.juice()]);
  const v = (await db().query("select version from orders where id = $1", [c.orderId])).rows[0].version;
  unwrap(
    await cancelOrder(env.deps, t.m, { id: c.orderId, reason: "ENTERED_BY_MISTAKE", note: null, version: v }),
  );
  env.clock.advance(60_000);
  const atSeven = await t.place(45, [t.juice()], { tableId: seven.tableId });
  const phone = await cardAccess(env, t.m, t.card(46).id);
  await cardOrder(
    env,
    t.m,
    { suco: t.s.suco, sucoVersion: await recipeVersion(t.s.suco) },
    { tabId: (await t.cardTab(46))!, tableId: null, cardId: t.card(46).id, total: "12.00", accessId: phone },
  );
  await t.advance(b.orderId, "PREPARING");
  await t.advance(b.orderId, "READY");
  return { ...t, four, seven, a, b, c, atSeven };
}

describe("Lançar pedido no modo Comanda (spec 021, US3-6 e US3-7)", () => {
  it("grade: quantas comandas abertas pediram na mesa e a soma do que pediram ali, sem contar duas vezes", async () => {
    const env = testEnv();
    const t = await crowded(env);
    const grid = unwrap(await listTablesForStaff(env.deps, t.waiter));
    expect(grid.tables.map((x) => [x.name, x.tab, x.cards, x.readyCount])).toEqual([
      ["4", null, null, 0],
      ["7", null, { count: 1, amount: "9.00" }, 0],
      ["12", null, { count: 2, amount: "120.00" }, 1],
    ]);
  });

  it("mesa: as comandas abertas com pedido nela, com o total da conta de cada uma, para escolher no envio", async () => {
    const env = testEnv();
    const t = await crowded(env);
    const menu = unwrap(await getStaffMenu(env.deps, t.waiter, t.s.table.tableId));
    expect(menu.tab).toBeNull();
    expect(menu.cards).toEqual([
      { number: 45, label: "Comanda 045", tabId: await t.cardTab(45), total: "84.70" },
      { number: 46, label: "Comanda 046", tabId: await t.cardTab(46), total: "70.40" },
    ]);
    expect(unwrap(await getStaffMenu(env.deps, t.waiter, t.four.tableId)).cards).toEqual([]);
  });

  it("pedidos da mesa: os feitos nela nas comandas abertas, cada um com a comanda, e a conta de cada comanda", async () => {
    const env = testEnv();
    const t = await crowded(env);
    const view = unwrap(await listTableOrders(env.deps, t.waiter, t.s.table.tableId));
    expect(view.tab).toBeNull();
    expect(view.cards).toEqual(unwrap(await getStaffMenu(env.deps, t.waiter, t.s.table.tableId)).cards);
    expect(view.orders.map((o) => [o.number, o.cardLabel, o.status, o.total, o.canDeliver])).toEqual([
      [t.c.number, "Comanda 047", "CANCELLED", "9.00", false],
      [t.b.number, "Comanda 046", "READY", "52.00", true],
      [t.a.number, "Comanda 045", "RECEIVED", "68.00", false],
    ]);
    const seven = unwrap(await listTableOrders(env.deps, t.waiter, t.seven.tableId));
    expect(seven.orders.map((o) => [o.number, o.cardLabel])).toEqual([[t.atSeven.number, "Comanda 045"]]);
    expect(seven.cards?.map((c) => c.label)).toEqual(["Comanda 045"]);
    expect(unwrap(await listTableOrders(env.deps, t.waiter, t.four.tableId))).toEqual({
      table: { id: t.four.tableId, name: "4" },
      tab: null,
      orders: [],
    });
  });

  it("no modo mesa nada muda: sem comandas na grade, na mesa, nos pedidos da mesa e no envio", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    const sent = unwrap(await placeStaffOrder(env.deps, t.waiter, t.input(null, [t.juice()])));
    expect("cardLabel" in sent).toBe(false);
    const grid = unwrap(await listTablesForStaff(env.deps, t.waiter));
    expect(grid.tables.map((x) => [x.name, "cards" in x])).toEqual([["12", false]]);
    const menu = unwrap(await getStaffMenu(env.deps, t.waiter, t.s.table.tableId));
    expect("cards" in menu).toBe(false);
    expect(menu.tab).toEqual({ id: expect.any(String), total: "9.90" });
    const orders = unwrap(await listTableOrders(env.deps, t.waiter, t.s.table.tableId));
    expect("cards" in orders).toBe(false);
    expect(orders.orders.map((o) => "cardLabel" in o)).toEqual([false]);
  });
});

describe("Lançar pedido no modo Comanda vai ao banco tanto quanto no modo mesa (spec 021, SC-005)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("grade, mesa e pedidos da mesa: no máximo as consultas do modo mesa, com 1 ou 8 comandas abertas", async () => {
    const take = async (load: () => Promise<{ ok: boolean }>) => {
      counting.take();
      expect((await load()).ok).toBe(true);
      return counting.take();
    };
    const loads = async (t: Scenario) => ({
      grid: await take(() => listTablesForStaff(counting.deps, t.waiter)),
      menu: await take(() => getStaffMenu(counting.deps, t.waiter, t.s.table.tableId)),
      orders: await take(() => listTableOrders(counting.deps, t.waiter, t.s.table.tableId)),
    });

    const byTable = await scenario(env, "TABLE");
    unwrap(await placeStaffOrder(env.deps, byTable.waiter, byTable.input(null, [byTable.juice()])));
    const tableMode = await loads(byTable);

    const t = await scenario(env);
    await t.place(45, [t.juice()]);
    const alone = await loads(t);
    const peek = await take(() => peekCard(counting.deps, t.waiter, { number: 45 }));
    const seven = await tableWithQr(env, t.m, "7");
    unwrap(await createCards(env.deps, t.m, { from: 1, to: 6 }));
    for (const n of [1, 2, 3, 4, 5, 6]) await t.place(n, [t.juice()], { tableId: seven.tableId });
    await t.place(46, [t.juice()]);
    const many = await loads(t);

    expect(many).toEqual(alone);
    expect(await take(() => peekCard(counting.deps, t.waiter, { number: 45 }))).toBe(peek);
    expect(alone.grid).toBeLessThanOrEqual(tableMode.grid);
    expect(alone.menu).toBeLessThanOrEqual(tableMode.menu);
    expect(alone.orders).toBeLessThanOrEqual(tableMode.orders);
  });
});
