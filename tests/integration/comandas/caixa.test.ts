import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { code, tablet, tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { booksMismatches } from "../cash/money-checks";
import { countingEnv } from "../performance/counting";
import { cardAccess, cardOrder, db, inRepos, recipeVersion } from "./fixtures";
import { createCards, listCards, setCardActive } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import {
  closeTab,
  getTab,
  listOpenTabs,
  listTabs,
  openCardTab,
  reopenTab,
} from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { closeCashSession, countCash, getCashClosing } from "../../../src/application/cash/closing";
import { getCashSessionReport } from "../../../src/application/cash/reports";
import { getCurrentCashSession } from "../../../src/application/cash/sessions";
import { salesReport } from "../../../src/application/cash/sales";
import { salesCsvResponse } from "../../../src/actions/_sales-csv";
import type { PaymentMethod } from "../../../src/domain/billing/payment";
import { d } from "../../../src/domain/shared/decimal";
import { err } from "../../../src/domain/shared/result";

/**
 * Spec 021, US4 (T038): o caixa recebe pela comanda. Mesa 12 da spec 011 (X-Burger com 2 Fatia de
 * queijo a R$ 34,00, Suco a R$ 9,00, taxa de 10%), as Comandas 045 a 047 e o caixa aberto.
 */

/** Dia local do relógio dos testes (31/10/2026, 9h em São Paulo). */
const DAY = "2026-10-31";

/**
 * Modo Comanda (ou mesa), comandas 45 a 47 e o caixa aberto. `order` grava o pedido na comanda, numa
 * mesa ou no celular, direto pelo repositório; `staff` lança pelo garçom.
 */
async function scenario(env: TestEnv, mode: "CARD" | "TABLE" = "CARD") {
  const b = await billingScenario(env);
  if (mode === "CARD") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  }
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const cards = unwrap(await listCards(env.deps, b.m, {})).cards;
  const cardId = (n: number) => cards.find((c) => c.number === n)!.id;
  const printed = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 47));
  const qr = (n: number) => printed.find((c) => c.number === n)!.qrToken;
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
  const burger = () => ({ ...b.s.burger(), kitchenNote: null });
  const juice = () => ({ ...b.s.juice(), kitchenNote: null });
  /** O envio do garçom na comanda `n`, na Mesa 12 ou em `tableId`. */
  const input = (n: number, lines: unknown[], tableId = b.s.table.tableId) => ({
    tableId,
    clientRequestId: crypto.randomUUID(),
    tabIdSeen: null,
    card: { number: n },
    lines,
  });
  async function staff(n: number, lines: unknown[], tableId?: string) {
    const r = unwrap(await placeStaffOrder(env.deps, b.waiter, input(n, lines, tableId)));
    env.clock.advance(60_000);
    return r;
  }
  /** A conta aberta da comanda, direto do banco. */
  const cardTab = async (n: number) =>
    (
      await db().query<{ id: string }>("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
        cardId(n),
      ])
    ).rows[0]?.id ?? null;
  async function pay(tabId: string, method: PaymentMethod, amount: string, received: string | null = null) {
    return unwrap(
      await addPayment(env.deps, b.cashier, {
        tabId,
        method,
        amount: d(amount),
        received: received === null ? null : d(received),
        clientRequestId: crypto.randomUUID(),
      }),
    );
  }
  async function close(tabId: string) {
    const { version } = unwrap(await getTab(env.deps, b.cashier, tabId));
    env.clock.advance(60_000);
    return closeTab(env.deps, b.cashier, { tabId, version });
  }
  /** Entrega o que falta, recebe o resto em Pix e fecha a conta. */
  async function settle(tabId: string) {
    const before = unwrap(await getTab(env.deps, b.cashier, tabId));
    for (const o of before.orders)
      if (o.status !== "DELIVERED" && o.status !== "CANCELLED") await b.deliver(o.id);
    if (before.remaining.gt(0)) await pay(tabId, "PIX", before.remaining.toFixed(2));
    unwrap(await close(tabId));
  }
  async function deactivate(n: number) {
    const row = unwrap(await listCards(env.deps, b.m, { search: String(n) })).cards[0]!;
    unwrap(await setCardActive(env.deps, b.m, { id: row.id, active: false, version: row.version }));
  }
  return { ...b, cardId, qr, order, burger, juice, input, staff, cardTab, pay, close, settle, deactivate };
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

  it("lê a Comanda 045 (R$ 74,80 com serviço, pedidos de duas mesas), recebe em Pix e fecha: a comanda fica livre e o próximo pedido abre uma conta nova, vazia", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    const first = await t.staff(45, [t.burger()]);
    const second = await t.staff(45, [t.burger()], seven.tableId);
    // Outra comanda na mesma mesa: a conta dela é outra.
    await t.staff(46, [t.juice()]);
    await t.deliver(first.orderId);
    await t.deliver(second.orderId);

    const { tabId } = unwrap(await openCardTab(env.deps, t.cashier, { code: t.qr(45) }));
    const tab = unwrap(await getTab(env.deps, t.cashier, tabId));
    expect([tab.cardNumber, tab.tableId, tab.orders.map((o) => [o.id, o.tableName])]).toEqual([
      45,
      null,
      [
        [first.orderId, "12"],
        [second.orderId, "7"],
      ],
    ]);
    expect([tab.subtotal, tab.serviceCharge, tab.total, tab.remaining].map((x) => x.toFixed(2))).toEqual([
      "68.00",
      "6.80",
      "74.80",
      "74.80",
    ]);
    await t.pay(tabId, "PIX", "74.80");
    unwrap(await t.close(tabId));

    expect(unwrap(await listCards(env.deps, t.m, { search: "45" })).cards[0]!.tab).toBeNull();
    expect(await openCardTab(env.deps, t.cashier, { number: 45 })).toEqual(
      err("CARD_FREE", undefined, { number: 45 }),
    );
    const next = await t.staff(45, [t.juice()]);
    const fresh = unwrap(await openCardTab(env.deps, t.cashier, { number: 45 }));
    expect(fresh.tabId).not.toBe(tabId);
    const view = unwrap(await getTab(env.deps, t.cashier, fresh.tabId));
    expect([view.orders.map((o) => o.id), view.total.toFixed(2), view.paid.toFixed(2)]).toEqual([
      [next.orderId],
      "9.90",
      "0.00",
    ]);
  });
});

describe("caixa lê a comanda (spec 021, US4-1 e US4-5)", () => {
  it("pelo código ou pelo número abre a conta; livre: sem consumo; número que não existe; código desconhecido ou de outro restaurante: inválida", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const other = await scenario(env);
    const mine = await t.staff(45, [t.juice()]);
    await other.staff(47, [other.juice()]);
    const tabId = (await t.cardTab(45))!;
    expect(mine.cardLabel).toBe("Comanda 045");

    for (const by of [{ code: t.qr(45) }, { number: 45 }])
      expect(unwrap(await openCardTab(env.deps, t.cashier, by))).toEqual({ tabId });
    for (const by of [{ code: t.qr(46) }, { number: 46 }])
      expect(await openCardTab(env.deps, t.cashier, by)).toEqual(err("CARD_FREE", undefined, { number: 46 }));
    // A Comanda 047 deste restaurante está livre; a conta aberta da 047 do outro não aparece.
    expect(await openCardTab(env.deps, t.cashier, { number: 47 })).toEqual(
      err("CARD_FREE", undefined, { number: 47 }),
    );
    expect(await openCardTab(env.deps, t.cashier, { number: 48 })).toEqual(
      err("CARD_NOT_FOUND", undefined, { number: 48 }),
    );
    expect(await openCardTab(env.deps, t.cashier, { code: other.qr(47) })).toEqual(err("CARD_INVALID"));
    expect(await openCardTab(env.deps, t.cashier, { code: "A".repeat(43) })).toEqual(err("CARD_INVALID"));
  });

  it("comanda inativa: a conta aberta ainda abre pela leitura; sem conta, sem consumo", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    await t.deactivate(45);
    await t.deactivate(46);
    expect(unwrap(await openCardTab(env.deps, t.cashier, { code: t.qr(45) }))).toEqual({
      tabId: await t.cardTab(45),
    });
    expect(await openCardTab(env.deps, t.cashier, { number: 46 })).toEqual(
      err("CARD_FREE", undefined, { number: 46 }),
    );
  });

  it("garçom e gerente também leem; a cozinha não, e a tentativa vai para a auditoria; o que não é comanda é recusado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    const tabId = await t.cardTab(45);
    expect(unwrap(await openCardTab(env.deps, t.waiter, { number: 45 })).tabId).toBe(tabId);
    expect(unwrap(await openCardTab(env.deps, t.m, { number: 45 })).tabId).toBe(tabId);
    expect(code(await openCardTab(env.deps, t.chef, { number: 45 }))).toBe("FORBIDDEN");
    const denied = await db().query(
      "select entity from audit_log where action = 'DENIED' and user_id = $1 and restaurant_id = $2",
      [t.chef.userId, t.m.restaurantId],
    );
    expect(denied.rows).toEqual([{ entity: "table_tab" }]);
    for (const raw of [
      null,
      "45",
      {},
      { number: 0 },
      { number: 10000 },
      { number: 4.5 },
      { number: "45" },
      { code: 45 },
      { code: "x".repeat(101) },
      { number: 45, code: t.qr(45) },
    ])
      expect(await openCardTab(env.deps, t.cashier, raw), JSON.stringify(raw)).toEqual(err("VALIDATION"));
  });
});

describe("caixa recebe, fecha e reabre a comanda (spec 021, US4-2, US4-3 e US4-7)", () => {
  it("pedido no instante do fechamento: entra na conta que fica aberta, ou abre uma conta nova; nunca numa conta fechada", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const first = await t.staff(45, [t.juice()]);
    await t.deliver(first.orderId);
    const tabId = (await t.cardTab(45))!;
    await t.pay(tabId, "PIX", "9.90");
    const { version } = unwrap(await getTab(env.deps, t.cashier, tabId));

    const [closed, placed] = await Promise.all([
      closeTab(env.deps, t.cashier, { tabId, version }),
      placeStaffOrder(env.deps, t.waiter, t.input(45, [t.juice()])),
    ]);
    const where = await db().query<{ id: string; status: string }>(
      "select t.id, t.status from orders o join table_tabs t on t.id = o.tab_id where o.id = $1",
      [unwrap(placed).orderId],
    );
    expect(where.rows[0]!.status).toBe("OPEN");
    if (closed.ok) expect(where.rows[0]!.id).not.toBe(tabId);
    else {
      expect(closed.error.code).toBe("STALE_RECORD");
      expect(where.rows[0]!.id).toBe(tabId);
    }
    const open = await db().query("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
      t.cardId(45),
    ]);
    expect(open.rows).toEqual([{ id: where.rows[0]!.id }]);
  });

  it("reabrir a conta da comanda que já abriu outra: 'A comanda já tem outra conta aberta.'; sem outra conta, reabre", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    await t.staff(46, [t.juice()]);
    const old45 = (await t.cardTab(45))!;
    const old46 = (await t.cardTab(46))!;
    await t.settle(old45);
    await t.settle(old46);
    await t.staff(45, [t.juice()]);

    const reopen = async (tabId: string) =>
      reopenTab(env.deps, t.m, {
        tabId,
        reason: "Pagamento lançado na forma errada",
        version: unwrap(await getTab(env.deps, t.m, tabId)).version,
      });
    expect(await reopen(old45)).toEqual(err("CARD_HAS_OPEN_TAB"));
    expect(unwrap(await getTab(env.deps, t.m, old45)).status).toBe("CLOSED");
    unwrap(await reopen(old46));
    expect(unwrap(await openCardTab(env.deps, t.cashier, { number: 46 }))).toEqual({ tabId: old46 });
  });
});

describe("Contas fechadas, Vendas e Fechar caixa com comandas (spec 021, US4-6)", () => {
  it("Contas fechadas filtra pela comanda, com o resumo só dela; número fora de 1 a 9999 é recusado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    await t.settle((await t.cardTab(45))!);
    await t.staff(46, [t.burger()]);
    await t.settle((await t.cardTab(46))!);
    await t.staff(45, [t.burger()]);
    const second45 = (await t.cardTab(45))!;
    await t.deliver(unwrap(await getTab(env.deps, t.cashier, second45)).orders[0]!.id);
    await t.pay(second45, "CREDIT_CARD", "37.40");
    unwrap(await t.close(second45));

    const only45 = unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 45 }));
    expect(only45.tabs.map((x) => [x.cardNumber, x.tableName, x.total.toFixed(2)])).toEqual([
      [45, null, "37.40"],
      [45, null, "9.90"],
    ]);
    expect(only45.summary.byMethod.map((m) => [m.method, m.amount.toFixed(2)])).toEqual(
      expect.arrayContaining([
        ["PIX", "9.90"],
        ["CREDIT_CARD", "37.40"],
      ]),
    );
    expect(only45.summary.total.toFixed(2)).toBe("47.30");
    const all = unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY }));
    expect(all.tabs.map((x) => x.cardNumber)).toEqual([45, 46, 45]);
    expect(unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 47 })).tabs).toEqual([]);
    for (const cardNumber of [0, 10000, 4.5, Number.NaN])
      expect(await listTabs(env.deps, t.m, { from: DAY, to: DAY, cardNumber }), String(cardNumber)).toEqual(
        err("INVALID_CARD_NUMBER", "cardNumber"),
      );
  });

  it("Vendas: o filtro da comanda vale para os produtos e adicionais; o recebido por forma, a taxa e os turnos não mudam", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.burger(), t.juice()]);
    await t.staff(46, [t.juice(), t.juice()]);
    await t.settle((await t.cardTab(45))!);
    await t.settle((await t.cardTab(46))!);
    await t.staff(47, [t.juice()]);

    const all = unwrap(await salesReport(env.deps, t.m, { from: DAY, to: DAY }));
    const only45 = unwrap(await salesReport(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 45 }));
    expect(only45.products.map((p) => [p.name, p.quantity, p.amount.toFixed(2), p.share.toFixed(1)])).toEqual(
      [
        ["X-Burger", 1, "34.00", "79.1"],
        ["Suco", 1, "9.00", "20.9"],
      ],
    );
    expect(only45.productsTotal.toFixed(2)).toBe("43.00");
    expect(only45.addons.map((a) => [a.name, a.times, a.amount.toFixed(2)])).toEqual([
      ["Fatia de queijo", 2, "6.00"],
    ]);
    expect(all.productsTotal.toFixed(2)).toBe("70.00");
    const sameAsAll = ({ byMethod, received, serviceCharge, sessions, pendingOrders }: typeof all) => ({
      byMethod,
      received,
      serviceCharge,
      sessions,
      pendingOrders,
    });
    expect(sameAsAll(only45)).toEqual(sameAsAll(all));
    expect(unwrap(await salesReport(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 46 })).addons).toEqual(
      [],
    );
    expect(unwrap(await salesReport(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 48 })).products).toEqual(
      [],
    );
    expect(await salesReport(env.deps, t.m, { from: DAY, to: DAY, cardNumber: 0 })).toEqual(
      err("INVALID_CARD_NUMBER", "cardNumber"),
    );
  });

  it("a planilha de Vendas leva o filtro da comanda no título, nos produtos e no nome do arquivo", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.burger()]);
    await t.staff(46, [t.juice()]);
    const url = (q: string) => new URL(`http://localhost:3000/vendas/planilha?de=${DAY}&ate=${DAY}${q}`);

    const res = await salesCsvResponse(env.deps, t.m, url("&comanda=045"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="vendas-${DAY}-a-${DAY}-comanda-045.csv"`,
    );
    const lines = (await res.text()).replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toBe("Vendas de 31/10/2026 a 31/10/2026 · produtos da Comanda 045");
    expect(lines.filter((l) => /^(X-Burger|Suco);/.test(l))).toEqual(["X-Burger;1;34,00;100,0"]);

    const bad = await salesCsvResponse(env.deps, t.m, url("&comanda=abc"));
    expect([bad.status, await bad.text()]).toEqual([400, "Digite o número da comanda, de 1 a 9999."]);
    const all = await salesCsvResponse(env.deps, t.m, url("&comanda="));
    expect((await all.text()).replace(/^\uFEFF/, "").split("\r\n")[0]).toBe(
      "Vendas de 31/10/2026 a 31/10/2026",
    );
  });

  it("Fechar caixa avisa quantas comandas ainda têm conta aberta; o Caixa sabe que o restaurante usa comandas", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    await t.staff(46, [t.juice()]);
    await t.settle((await t.cardTab(46))!);
    await t.staff(47, [t.juice()]);

    expect(unwrap(await getCurrentCashSession(env.deps, t.cashier)).tabMode).toBe("CARD");
    const state = unwrap(await getCashClosing(env.deps, t.cashier));
    expect([state.openTabs, state.openCards]).toEqual([0, 2]);
    unwrap(
      await countCash(env.deps, t.cashier, {
        sessionId: t.cashSessionId,
        counted: d("0.00"),
        denominations: null,
      }),
    );
    const closed = unwrap(
      await closeCashSession(env.deps, t.cashier, {
        sessionId: t.cashSessionId,
        kept: d("0.00"),
        note: null,
      }),
    );
    expect(closed).toEqual({ sessionId: t.cashSessionId, openTabs: 0, openCards: 2 });
  });

  it("no modo mesa, Fechar caixa continua falando só em mesas e o Caixa não pede comanda", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    await t.s.place([t.s.juice()]);
    expect(unwrap(await getCurrentCashSession(env.deps, t.cashier)).tabMode).toBe("TABLE");
    const state = unwrap(await getCashClosing(env.deps, t.cashier));
    expect(state.openTabs).toBe(1);
    expect(state).not.toHaveProperty("openCards");
  });
});

describe("o dinheiro bate com as comandas (spec 021, SC-003)", () => {
  it("pedidos ao mesmo tempo em três comandas e duas mesas: cada um na conta da sua comanda, uma conta aberta por comanda; pagas em formas e momentos diferentes, o turno soma as comandas fechadas", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    const twelve = t.s.table.tableId;
    const sent: [number, unknown, string][] = [
      [45, t.juice(), twelve],
      [45, t.burger(), seven.tableId],
      [45, t.juice(), twelve],
      [46, t.burger(), twelve],
      [46, t.burger(), seven.tableId],
      [47, t.juice(), seven.tableId],
    ];
    const placed = await Promise.all(
      sent.map(([n, line, tableId]) => placeStaffOrder(env.deps, t.waiter, t.input(n, [line], tableId))),
    );
    const orders = placed.map((p) => unwrap(p).orderId);

    const owners = await db().query(
      `select o.card_id = t.card_id as same_card, t.status
         from orders o join table_tabs t on t.id = o.tab_id where o.restaurant_id = $1`,
      [t.m.restaurantId],
    );
    expect(owners.rows).toEqual(sent.map(() => ({ same_card: true, status: "OPEN" })));
    const perCard = await db().query(
      `select count(*)::int as n from table_tabs where restaurant_id = $1 and status = 'OPEN' group by card_id`,
      [t.m.restaurantId],
    );
    expect(perCard.rows).toEqual([{ n: 1 }, { n: 1 }, { n: 1 }]);

    for (const id of orders) await t.deliver(id);
    const [tab45, tab46, tab47] = [(await t.cardTab(45))!, (await t.cardTab(46))!, (await t.cardTab(47))!];
    // 45: R$ 57,20 em três formas; 46: R$ 74,80 em Pix; 47: R$ 9,90 em dinheiro, com troco.
    await t.pay(tab45, "CASH", "20.00", "20.00");
    await t.pay(tab46, "PIX", "74.80");
    unwrap(await t.close(tab46));
    await t.pay(tab45, "PIX", "20.00");
    await t.pay(tab47, "CASH", "9.90", "10.00");
    await t.pay(tab45, "CREDIT_CARD", "17.20");
    unwrap(await t.close(tab45));
    unwrap(await t.close(tab47));

    const closed = unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY }));
    expect(closed.tabs.map((x) => [x.cardNumber, x.total.toFixed(2)])).toEqual([
      [47, "9.90"],
      [45, "57.20"],
      [46, "74.80"],
    ]);
    const report = unwrap(await getCashSessionReport(env.deps, t.m, t.cashSessionId));
    expect(report.received.toFixed(2)).toBe("141.90");
    expect(report.received.toFixed(2)).toBe(closed.summary.total.toFixed(2));
    expect(
      await booksMismatches({
        restaurantId: t.m.restaurantId,
        closedTabs: async () => unwrap(await listTabs(env.deps, t.m, { from: DAY, to: DAY })),
        sales: async () => unwrap(await salesReport(env.deps, t.m, { from: DAY, to: DAY })),
        sessionReport: async (id) => unwrap(await getCashSessionReport(env.deps, t.m, id)),
      }),
    ).toEqual([]);
  });
});

describe("Caixa no modo Comanda vai ao banco tanto quanto no modo mesa (spec 021, SC-005 e FR-015)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("lista e situação do caixa: as idas do modo mesa, com 1 ou 8 comandas abertas; a leitura numa consulta, pelo código ou pelo número, livre ou em uso", async () => {
    const take = async (load: () => Promise<{ ok: boolean }>) => {
      counting.take();
      await load();
      return counting.take();
    };
    const loads = async (t: Awaited<ReturnType<typeof scenario>>) => ({
      tabs: await take(() => listOpenTabs(counting.deps, t.cashier)),
      cash: await take(() => getCurrentCashSession(counting.deps, t.cashier)),
    });

    const byTable = await scenario(env, "TABLE");
    await byTable.s.place([byTable.s.juice()]);
    const tableMode = await loads(byTable);

    const t = await scenario(env);
    await t.staff(45, [t.juice()]);
    const alone = await loads(t);
    const seven = await tableWithQr(env, t.m, "7");
    unwrap(await createCards(env.deps, t.m, { from: 1, to: 6 }));
    for (const n of [1, 2, 3, 4, 5, 6]) await t.staff(n, [t.juice()], seven.tableId);
    await t.staff(46, [t.juice()]);
    const many = await loads(t);

    expect(alone).toEqual(tableMode);
    expect(many).toEqual(tableMode);
    const reads = [
      await take(() => openCardTab(counting.deps, t.cashier, { number: 45 })),
      await take(() => openCardTab(counting.deps, t.cashier, { code: t.qr(45) })),
      await take(() => openCardTab(counting.deps, t.cashier, { number: 47 })),
      await take(() => openCardTab(counting.deps, t.cashier, { code: "A".repeat(43) })),
    ];
    // begin, a comanda com a conta aberta, commit.
    expect(reads).toEqual([3, 3, 3, 3]);
  });
});
