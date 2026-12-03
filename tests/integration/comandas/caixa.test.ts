import { describe, it, expect } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { tablet, tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { cardAccess, cardOrder, db, inRepos, recipeVersion } from "./fixtures";
import { createCards, listCards } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { closeTab, getTab, listOpenTabs } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { d } from "../../../src/domain/shared/decimal";

/** Spec 021, US4 (T038): o caixa recebe pela comanda. */

/** Modo Comanda, comandas 45 a 47 e o caixa aberto. `order` grava o pedido na comanda, numa mesa ou no celular. */
async function scenario(env: TestEnv) {
  const b = await billingScenario(env);
  const { version } = unwrap(await getTabMode(env.deps, b.m));
  unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const cards = unwrap(await listCards(env.deps, b.m, {})).cards;
  const cardId = (n: number) => cards.find((c) => c.number === n)!.id;
  const s = { ...b.s, sucoVersion: await recipeVersion(b.s.suco) };
  async function order(n: number, tableId: string | null, total: string) {
    const tab = await inRepos(env, b.m, (repos) =>
      repos.tabs.openForCardOrder(cardId(n), env.clock.now(), null),
    );
    const accessId = tableId === null ? await cardAccess(env, b.m, cardId(n)) : undefined;
    const id = await cardOrder(env, b.m, s, { tabId: tab.id, tableId, cardId: cardId(n), total, accessId });
    env.clock.advance(60_000);
    return { id, tabId: tab.id };
  }
  return { ...b, cardId, order };
}

describe("caixa com comandas (spec 021, US4)", () => {
  it("cada comanda com conta aberta diz as mesas onde pediu e se pediu pelo celular", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    await t.order(45, t.s.table.tableId, "34.00");
    await t.order(45, seven.tableId, "9.00");
    await t.order(45, t.s.table.tableId, "9.00");
    await t.order(45, null, "9.00");
    await t.order(46, null, "12.00");
    const open = unwrap(await listOpenTabs(env.deps, t.cashier)).tabs;
    expect(open.map((x) => [x.cardNumber, x.tableName, x.tables, x.phone, x.total.toFixed(2)])).toEqual([
      [45, null, ["12", "7"], true, "61.00"],
      [46, null, [], true, "12.00"],
    ]);
  });

  it("fechar a conta da comanda acaba com os acessos do celular dela, deixa a comanda livre e o tablet ligado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const tabletCookie = await tablet(env, t.m, t.s.table.tableId);
    const o = await t.order(45, t.s.table.tableId, "34.00");
    const phone = await cardAccess(env, t.m, t.cardId(45));
    const other = await cardAccess(env, t.m, t.cardId(46));
    await t.deliver(o.id);
    unwrap(
      await addPayment(env.deps, t.cashier, {
        tabId: o.tabId,
        method: "PIX",
        amount: d("34.00"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    const { version } = unwrap(await getTab(env.deps, t.cashier, o.tabId));
    env.clock.advance(60_000);
    unwrap(await closeTab(env.deps, t.cashier, { tabId: o.tabId, version }));

    const ended = await db().query<{ id: string; end_reason: string | null }>(
      "select id, end_reason from menu_accesses where id = any($1)",
      [[phone, other]],
    );
    expect(Object.fromEntries(ended.rows.map((r) => [r.id, r.end_reason]))).toEqual({
      [phone]: "TAB_CLOSED",
      [other]: null,
    });
    const tabletAccess = await db().query("select ended_at from menu_accesses where token_hash = $1", [
      env.deps.tokens.hash(tabletCookie),
    ]);
    expect(tabletAccess.rows[0].ended_at).toBeNull();
    expect(unwrap(await listCards(env.deps, t.m, { search: "45" })).cards[0]!.tab).toBeNull();
    expect(unwrap(await listOpenTabs(env.deps, t.cashier)).tabs).toEqual([]);
  });
});
