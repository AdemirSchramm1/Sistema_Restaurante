import { describe, it, expect } from "vitest";
import { sql } from "drizzle-orm";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { code, orderingScenario, unwrap } from "../ordering/fixtures";
import type { Repos } from "../../../src/application/ports";
import type { RequestContext } from "../../../src/application/context";
import { d } from "../../../src/domain/shared/decimal";
import { ok } from "../../../src/domain/shared/result";

/** Spec 021, T017: repositórios da comanda contra o PostgreSQL de verdade. */

const inRepos = async <T>(env: TestEnv, ctx: RequestContext, fn: (repos: Repos) => Promise<T>): Promise<T> =>
  unwrap(await env.deps.tenant(ctx.restaurantId, async (repos) => ok(await fn(repos))));

const db = () => ownerTestDb().$client;

/** Comandas `numbers` com código "codigo-{número}-{restaurante}". */
async function cards(env: TestEnv, m: RequestContext, numbers: number[]) {
  const created = await inRepos(env, m, (repos) =>
    repos.tabCards.insertMissing(
      numbers.map((number) => ({
        id: env.deps.ids.next(),
        number,
        qrToken: `codigo-${number}-${m.restaurantId}`,
      })),
      { at: env.clock.now(), by: m.userId },
    ),
  );
  const rows = await db().query<{ id: string; number: number }>(
    "select id, number from tab_cards where restaurant_id = $1",
    [m.restaurantId],
  );
  return { created, id: (n: number) => rows.rows.find((r) => r.number === n)!.id };
}

/** Pedido gravado direto pelo repositório, na conta dada. */
async function order(
  env: TestEnv,
  m: RequestContext,
  s: { suco: string; sucoVersion: string },
  o: { tabId: string; tableId: string | null; cardId: string | null; total: string; accessId?: string },
) {
  const id = env.deps.ids.next();
  await inRepos(env, m, (repos) =>
    repos.orders.insert({
      id,
      tableId: o.tableId,
      cardId: o.cardId,
      tabId: o.tabId,
      origin: o.accessId
        ? { source: "QR", menuAccessId: o.accessId }
        : { source: "STAFF", placedBy: m.userId },
      clientRequestId: crypto.randomUUID(),
      businessDay: "2026-10-31",
      total: d(o.total),
      submittedAt: env.clock.now(),
      lines: [
        {
          recipeId: s.suco,
          versionId: s.sucoVersion,
          quantity: 1,
          basePrice: d(o.total),
          unitPrice: d(o.total),
          addons: [],
          removals: [],
          kitchenNote: null,
        },
      ],
    }),
  );
  return id;
}

async function scenario(env: TestEnv) {
  const m = await newRestaurant(env);
  const s = await orderingScenario(env, m);
  const version = await db().query<{ id: string }>(
    "select id from recipe_versions where recipe_id = $1 order by number desc limit 1",
    [s.suco],
  );
  return { m, s: { ...s, sucoVersion: version.rows[0]!.id } };
}

describe("repositório das comandas (spec 021, data-model.md)", () => {
  it("cria só as comandas que faltam e devolve os números criados", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    expect((await cards(env, m, [45, 46, 47])).created).toEqual([45, 46, 47]);
    expect((await cards(env, m, [46, 47, 48, 49])).created).toEqual([48, 49]);
    const rows = await db().query(
      "select number, active, version, qr_token from tab_cards where restaurant_id = $1 order by number",
      [m.restaurantId],
    );
    expect(rows.rows.map((r) => r.number)).toEqual([45, 46, 47, 48, 49]);
    expect(rows.rows[0]).toMatchObject({ active: true, version: 1, qr_token: `codigo-45-${m.restaurantId}` });
  });

  it("lista Livre e Em uso, com a conta aberta e o total sem os cancelados, por número", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const c = await cards(env, m, [46, 45]);
    const tab = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), d("10")),
    );
    await order(env, m, s, { tabId: tab.id, tableId: s.table.tableId, cardId: c.id(45), total: "34.00" });
    const cancelled = await order(env, m, s, {
      tabId: tab.id,
      tableId: s.table.tableId,
      cardId: c.id(45),
      total: "9.00",
    });
    await db().query(
      "update orders set status = 'CANCELLED', cancel_reason = 'CUSTOMER_GAVE_UP' where id = $1",
      [cancelled],
    );
    const list = await inRepos(env, m, (repos) => repos.tabCards.list());
    expect(list.map((r) => [r.number, r.active, r.openTab?.total.toFixed(2) ?? null])).toEqual([
      [45, true, "34.00"],
      [46, true, null],
    ]);
    expect(list[0]!.openTab).toMatchObject({ id: tab.id, openedAt: env.clock.now() });
    expect(list[0]).not.toHaveProperty("qrToken");
  });

  it("acha pelo código ou pelo número, com a conta aberta; comanda de outro restaurante não aparece", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const other = await newRestaurant(env, "Outro Restaurante");
    const c = await cards(env, m, [45, 46]);
    await cards(env, other, [47]);
    const tab = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), null),
    );
    await order(env, m, s, { tabId: tab.id, tableId: s.table.tableId, cardId: c.id(45), total: "34.00" });
    const find = (by: { code: string } | { number: number }) =>
      inRepos(env, m, (repos) => repos.tabCards.find(by));
    expect(await find({ code: `codigo-45-${m.restaurantId}` })).toMatchObject({
      id: c.id(45),
      number: 45,
      active: true,
      version: 1,
      openTab: { id: tab.id },
    });
    expect((await find({ number: 45 }))!.openTab!.total.toFixed(2)).toBe("34.00");
    expect(await find({ number: 46 })).toMatchObject({ number: 46, openTab: null });
    expect(await find({ number: 47 })).toBeNull();
    expect(await find({ code: `codigo-47-${other.restaurantId}` })).toBeNull();
  });

  it("inativa, reativa e troca o código com trava otimista", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const c = await cards(env, m, [45]);
    const audit = { at: env.clock.now(), by: m.userId };
    await inRepos(env, m, async (repos) => {
      expect(code(await repos.tabCards.setActive(c.id(45), false, 1, audit))).toBe("OK");
      expect(await repos.tabCards.get(c.id(45))).toEqual({
        id: c.id(45),
        number: 45,
        active: false,
        version: 2,
      });
      expect(code(await repos.tabCards.setActive(c.id(45), true, 1, audit))).toBe("STALE_RECORD");
      expect(code(await repos.tabCards.rotateQr(c.id(45), "codigo-novo", 2, audit))).toBe("OK");
      expect(code(await repos.tabCards.rotateQr(crypto.randomUUID(), "outro", 1, audit))).toBe("NOT_FOUND");
      expect(await repos.tabCards.get(crypto.randomUUID())).toBeNull();
      expect(await repos.tabCards.codes(1, 100)).toEqual([
        { id: c.id(45), number: 45, qrToken: "codigo-novo", active: false },
      ]);
      expect(await repos.tabCards.codes(46, 100)).toEqual([]);
    });
    const row = await db().query("select version, updated_by, qr_rotated_at from tab_cards where id = $1", [
      c.id(45),
    ]);
    expect(row.rows[0]).toEqual({ version: 3, updated_by: m.userId, qr_rotated_at: env.clock.now() });
  });

  it("a conta da comanda: abrir de novo devolve a mesma; dois primeiros pedidos ao mesmo tempo abrem uma só", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const c = await cards(env, m, [45, 46]);
    const first = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), d("10")),
    );
    expect(first.opened).toBe(true);
    expect(
      await inRepos(env, m, (repos) => repos.tabs.openForCardOrder(c.id(45), env.clock.now(), d("10"))),
    ).toEqual({
      id: first.id,
      opened: false,
    });
    const both = await Promise.all(
      [1, 2, 3].map(() =>
        inRepos(env, m, (repos) => repos.tabs.openForCardOrder(c.id(46), env.clock.now(), null)),
      ),
    );
    expect(new Set(both.map((t) => t.id)).size).toBe(1);
    expect(both.filter((t) => t.opened)).toHaveLength(1);
    const tabs = await db().query(
      "select card_id, table_id, service_rate from table_tabs where restaurant_id = $1 order by service_rate",
      [m.restaurantId],
    );
    expect(tabs.rows).toEqual([
      { card_id: c.id(45), table_id: null, service_rate: "10.00" },
      { card_id: c.id(46), table_id: null, service_rate: null },
    ]);
  });

  it("pedido na comanda: com e sem mesa; a conta e o pedido dizem o número da comanda", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const c = await cards(env, m, [45]);
    const tab = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), d("10")),
    );
    const access = env.deps.ids.next();
    await inRepos(env, m, (repos) =>
      repos.menuAccesses.insert({
        id: access,
        tableId: null,
        cardId: c.id(45),
        kind: "QR",
        tokenHash: "hash-da-045",
        openedAt: env.clock.now(),
        expiresAt: new Date(env.clock.now().getTime() + 20 * 60_000),
        endedAt: null,
        ip: null,
        userAgent: null,
      }),
    );
    const atTable = await order(env, m, s, {
      tabId: tab.id,
      tableId: s.table.tableId,
      cardId: c.id(45),
      total: "34.00",
    });
    const phone = await order(env, m, s, {
      tabId: tab.id,
      tableId: null,
      cardId: c.id(45),
      total: "9.00",
      accessId: access,
    });
    await inRepos(env, m, async (repos) => {
      expect(await repos.orders.get(atTable)).toMatchObject({
        tableName: "12",
        cardId: c.id(45),
        cardNumber: 45,
      });
      expect(await repos.orders.get(phone)).toMatchObject({
        tableId: null,
        tableName: null,
        cardNumber: 45,
        source: "QR",
        menuAccessId: access,
      });
      expect((await repos.orders.listForTab(tab.id)).map((o) => o.id)).toEqual([atTable, phone]);
      expect(await repos.menuAccesses.get(access)).toMatchObject({ tableId: null, cardId: c.id(45) });
      expect(await repos.tabs.get(tab.id)).toMatchObject({
        tableId: null,
        tableName: null,
        cardId: c.id(45),
        cardNumber: 45,
      });
      const [open] = await repos.tabs.listOpen();
      expect(open).toMatchObject({ id: tab.id, tableId: null, tableName: null, cardNumber: 45 });
      expect(open!.orders.map((o) => [o.tableId, o.tableName, o.total.toFixed(2)])).toEqual([
        [s.table.tableId, "12", "34.00"],
        [null, null, "9.00"],
      ]);
      expect(
        await repos.orders.list({ fromDay: "2026-10-31", toDay: "2026-10-31", cardNumber: 45 }),
      ).toHaveLength(2);
      expect(await repos.orders.list({ fromDay: "2026-10-31", toDay: "2026-10-31", cardNumber: 46 })).toEqual(
        [],
      );
    });
    // Lançamentos do estoque: a venda do pedido diz a comanda, com ou sem mesa (FR-006).
    await inRepos(env, m, (repos) =>
      repos.movements.insertMany(
        [atTable, phone].map((orderId) => ({
          id: env.deps.ids.next(),
          type: "SALE_RECIPE" as const,
          itemId: s.queijo,
          quantity: d("-0.03"),
          enteredQuantity: d("0.03"),
          enteredUnit: "kg",
          unitCost: d("50"),
          totalCost: d("-1.5"),
          reasonId: null,
          notes: null,
          occurredAt: env.clock.now(),
          recordedBy: m.userId,
          recordedAt: env.clock.now(),
          reversesId: null,
          approvedBy: null,
          idempotencyKey: null,
          orderId,
        })),
      ),
    );
    const sales = await inRepos(env, m, (repos) => repos.movements.list({ type: "SALE_RECIPE" }));
    expect(sales.map((x) => x.order)).toEqual(
      expect.arrayContaining([
        { id: atTable, number: 1, tableName: "12", cardNumber: 45, source: "STAFF" },
        { id: phone, number: 2, tableName: null, cardNumber: 45, source: "QR" },
      ]),
    );
  });

  it("garçom no modo Comanda: as contas abertas de comanda com pedido nesta mesa e os pedidos delas aqui", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const c = await cards(env, m, [45, 46, 47]);
    const other = unwrap(
      await (
        await import("../../../src/application/ordering/tables")
      ).createTable(env.deps, m, { name: "14" }),
    ).id;
    const tab = (n: number) =>
      inRepos(env, m, (repos) => repos.tabs.openForCardOrder(c.id(n), env.clock.now(), null));
    const t45 = await tab(45);
    const t46 = await tab(46);
    await tab(47);
    const here = await order(env, m, s, {
      tabId: t45.id,
      tableId: s.table.tableId,
      cardId: c.id(45),
      total: "34.00",
    });
    await order(env, m, s, { tabId: t45.id, tableId: other, cardId: c.id(45), total: "9.00" });
    await order(env, m, s, { tabId: t46.id, tableId: other, cardId: c.id(46), total: "9.00" });
    await inRepos(env, m, async (repos) => {
      const atTable = await repos.tabs.openCardTabsAtTable(s.table.tableId);
      expect(atTable.map((t) => [t.cardNumber, t.orders.length])).toEqual([[45, 2]]);
      expect((await repos.tabs.openCardTabsAtTable(other)).map((t) => t.cardNumber)).toEqual([45, 46]);
      expect(
        (await repos.orders.listOpenCardsAtTable(s.table.tableId)).map((o) => [o.id, o.cardNumber]),
      ).toEqual([[here, 45]]);
    });
  });

  it("acessos: encerra os do QR code da comanda e, na troca do modo, todos os do QR code (o tablet fica)", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const c = await cards(env, m, [45, 46]);
    const open = (tokenHash: string, owner: { tableId: string | null; cardId: string | null }) =>
      inRepos(env, m, async (repos) => {
        const id = env.deps.ids.next();
        await repos.menuAccesses.insert({
          id,
          ...owner,
          kind: "QR",
          tokenHash,
          openedAt: env.clock.now(),
          expiresAt: new Date(env.clock.now().getTime() + 20 * 60_000),
          endedAt: null,
          ip: null,
          userAgent: null,
        });
        return id;
      });
    await open("h45a", { tableId: null, cardId: c.id(45) });
    await open("h45b", { tableId: null, cardId: c.id(45) });
    await open("h46", { tableId: null, cardId: c.id(46) });
    const tablet = env.deps.ids.next();
    await inRepos(env, m, (repos) =>
      repos.menuAccesses.insertTablet({
        id: tablet,
        tableId: s.table.tableId,
        tokenHash: "tablet",
        openedAt: env.clock.now(),
        ip: null,
        userAgent: null,
      }),
    );
    expect(
      await inRepos(env, m, (repos) =>
        repos.menuAccesses.endOpenForCard(c.id(45), env.clock.now(), "TAB_CLOSED"),
      ),
    ).toBe(2);
    expect(
      await inRepos(env, m, (repos) => repos.menuAccesses.endOpenQr(env.clock.now(), "MODE_CHANGED")),
    ).toBe(2);
    const reasons = await db().query(
      "select token_hash, end_reason from menu_accesses where restaurant_id = $1 order by token_hash",
      [m.restaurantId],
    );
    expect(reasons.rows.map((r) => [r.token_hash, r.end_reason])).toEqual(
      expect.arrayContaining([
        ["h45a", "TAB_CLOSED"],
        ["h45b", "TAB_CLOSED"],
        ["h46", "MODE_CHANGED"],
        ["tablet", null],
      ]),
    );
    expect(reasons.rows.filter((r) => r.end_reason === null).map((r) => r.token_hash)).toEqual(["tablet"]);
  });

  it("modo de conta: lido com as configurações, travado para trocar e gravado com trava otimista", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const audit = { at: env.clock.now(), by: m.userId };
    await inRepos(env, m, async (repos) => {
      expect((await repos.orderingSettings.get()).tabMode).toBe("TABLE");
      expect(await repos.billingSettings.forOrder()).toEqual({
        serviceChargeRate: d("10"),
        tabMode: "TABLE",
      });
      const locked = await repos.orderingSettings.lockTabMode();
      expect(locked.tabMode).toBe("TABLE");
      expect(code(await repos.orderingSettings.setTabMode("CARD", locked.version, audit))).toBe("OK");
      expect(code(await repos.orderingSettings.setTabMode("TABLE", locked.version, audit))).toBe(
        "STALE_RECORD",
      );
      expect((await repos.billingSettings.forOrder()).tabMode).toBe("CARD");
    });
  });

  it("rota pública: a comanda pelo código do QR code, de qualquer restaurante", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const c = await cards(env, m, [45]);
    expect(await env.deps.global.tabCardByQrToken(`codigo-45-${m.restaurantId}`)).toEqual({
      restaurantId: m.restaurantId,
      cardId: c.id(45),
      active: true,
    });
    expect(await env.deps.global.tabCardByQrToken("nada")).toBeNull();
  });

  it("contas fechadas e pagamentos filtram pela comanda; a conta da mesa continua com a mesa", async () => {
    const env = testEnv();
    const { m, s } = await scenario(env);
    const c = await cards(env, m, [45, 46]);
    const close = async (tabId: string) =>
      db().query(
        `update table_tabs set status = 'CLOSED', closed_at = $2, closed_by = $3, closed_day = '2026-10-31',
           subtotal = 9, service_charge = 0, total = 9 where id = $1`,
        [tabId, env.clock.now(), m.userId],
      );
    const t45 = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), null),
    );
    const t46 = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(46), env.clock.now(), null),
    );
    const table = await inRepos(env, m, (repos) =>
      repos.tabs.openForOrder(s.table.tableId, env.clock.now(), null),
    );
    for (const t of [t45, t46, table]) await close(t.id);
    await inRepos(env, m, async (repos) => {
      const all = await repos.tabs.listClosed({ fromDay: "2026-10-31", toDay: "2026-10-31" });
      expect(all.map((t) => [t.tableName, t.cardNumber])).toEqual(
        expect.arrayContaining([
          ["12", null],
          [null, 45],
          [null, 46],
        ]),
      );
      expect(all).toHaveLength(3);
      const only45 = await repos.tabs.listClosed({
        fromDay: "2026-10-31",
        toDay: "2026-10-31",
        cardNumber: 45,
      });
      expect(only45.map((t) => t.id)).toEqual([t45.id]);
      expect(
        await repos.tabs.paidByMethod({ fromDay: "2026-10-31", toDay: "2026-10-31", cardNumber: 45 }),
      ).toEqual([]);
    });
  });

  it("reabrir a conta da comanda que já tem outra aberta: CARD_HAS_OPEN_TAB", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const c = await cards(env, m, [45]);
    const old = await inRepos(env, m, (repos) =>
      repos.tabs.openForCardOrder(c.id(45), env.clock.now(), null),
    );
    await db().query(
      `update table_tabs set status = 'CLOSED', closed_at = $2, closed_by = $3, closed_day = '2026-10-31',
         subtotal = 0, service_charge = 0, total = 0 where id = $1`,
      [old.id, env.clock.now(), m.userId],
    );
    await inRepos(env, m, (repos) => repos.tabs.openForCardOrder(c.id(45), env.clock.now(), null));
    const reopened = await env.deps.tenant(m.restaurantId, (repos) =>
      repos.tabs.reopen(old.id, { at: env.clock.now(), by: m.userId }),
    );
    expect(code(reopened)).toBe("CARD_HAS_OPEN_TAB");
  });

  it("nada disto mexe no restaurante de fora: o carimbo da tela do caixa vê a conta da comanda", async () => {
    const env = testEnv();
    const m = await newRestaurant(env);
    const c = await cards(env, m, [45]);
    const before = await inRepos(env, m, (repos) => repos.stamps.read({ kind: "cash" }));
    await inRepos(env, m, (repos) => repos.tabs.openForCardOrder(c.id(45), env.clock.now(), null));
    expect(await inRepos(env, m, (repos) => repos.stamps.read({ kind: "cash" }))).not.toBe(before);
    const n = await ownerTestDb().execute(
      sql`select count(*)::int as n from table_tabs where card_id is not null`,
    );
    expect((n.rows[0] as { n: number }).n).toBeGreaterThan(0);
  });
});
