import { describe, it, expect } from "vitest";
import { newRestaurant, testEnv, type TestEnv } from "../harness";
import { code, tablet, tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { db, inRepos } from "./fixtures";
import { createCards, listCards, setCardActive } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { getMenu, listAccessOrders } from "../../../src/application/ordering/menu";
import { tabletStatus, type MenuCookies } from "../../../src/application/ordering/menu-access";
import { listTabletCardOrders, peekTabletCard } from "../../../src/application/ordering/tablet-cards";
import { listKitchenOrders } from "../../../src/application/ordering/kitchen";
import { releaseTablet } from "../../../src/application/ordering/tablets";
import { setTableActive, listTables } from "../../../src/application/ordering/tables";
import { getOrderingSettings, setAcceptingQrOrders } from "../../../src/application/ordering/orders";
import { closeTab, getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { orderPlace } from "../../../src/domain/ordering/order-origin";
import { messageFor } from "../../../src/components/forms/error-messages";

/**
 * Spec 021, US5 (T042): o tablet da Mesa 12 pede pela comanda. O cliente monta o carrinho, toca
 * Enviar, mostra a comanda para a câmera frontal e confirma "Enviar para a Comanda 045?". O tablet
 * só aceita a leitura do cartão (research R9): com o número digitado, qualquer um pediria na comanda
 * de outra pessoa.
 */

/** Código bem formado que não é de nenhuma comanda. */
const UNKNOWN = "A".repeat(43);

/** Modo Comanda (ou mesa), o tablet ligado na Mesa 12 e as Comandas 045 a 047. */
async function scenario(env: TestEnv, mode: "CARD" | "TABLE" = "CARD") {
  const b = await billingScenario(env);
  const cookie = await tablet(env, b.m, b.s.table.tableId);
  if (mode === "CARD") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  }
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const cards = unwrap(await listCards(env.deps, b.m, {})).cards;
  const cardId = (n: number) => cards.find((c) => c.number === n)!.id;
  const printed = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 47));
  const qr = (n: number) => printed.find((c) => c.number === n)!.qrToken;
  const device: MenuCookies = { qr: null, tablet: cookie };
  /** O envio do tablet: o carrinho, o id do envio e o código lido da comanda. */
  const send = (
    cardCode: unknown,
    lines: unknown[] = [b.s.juice()],
    clientRequestId: string = crypto.randomUUID(),
  ) =>
    submitOrder(env.deps, device, {
      clientRequestId,
      lines,
      ...(cardCode !== undefined && { cardCode }),
    });
  const peek = (raw: unknown, c: MenuCookies = device) => peekTabletCard(env.deps, c, raw);
  const list = (raw: unknown, c: MenuCookies = device) => listTabletCardOrders(env.deps, c, raw);
  /** A conta aberta da comanda, direto do banco. */
  const cardTab = async (n: number) =>
    (
      await db().query<{ id: string }>("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
        cardId(n),
      ])
    ).rows[0]?.id ?? null;
  const orderCount = async () =>
    (
      await db().query<{ n: number }>("select count(*)::int as n from orders where restaurant_id = $1", [
        b.m.restaurantId,
      ])
    ).rows[0]!.n;
  async function deactivate(n: number) {
    const row = unwrap(await listCards(env.deps, b.m, { search: String(n) })).cards[0]!;
    unwrap(await setCardActive(env.deps, b.m, { id: row.id, active: false, version: row.version }));
  }
  /** Entrega o que falta, recebe o resto em Pix e fecha a conta. */
  async function settle(tabId: string) {
    const before = unwrap(await getTab(env.deps, b.cashier, tabId));
    for (const o of before.orders)
      if (o.status !== "DELIVERED" && o.status !== "CANCELLED") await b.deliver(o.id);
    const due = unwrap(await getTab(env.deps, b.cashier, tabId));
    if (due.remaining.gt(0))
      unwrap(
        await addPayment(env.deps, b.cashier, {
          tabId,
          method: "PIX",
          amount: due.remaining,
          received: null,
          clientRequestId: crypto.randomUUID(),
        }),
      );
    const { version } = unwrap(await getTab(env.deps, b.cashier, tabId));
    unwrap(await closeTab(env.deps, b.cashier, { tabId, version }));
  }
  return { ...b, cookie, device, cardId, qr, send, peek, list, cardTab, orderCount, deactivate, settle };
}

describe("tablet da mesa com a comanda (spec 021, US5)", () => {
  it("teste independente: o pedido do tablet da Mesa 12 entra na conta da Comanda 045, e a cozinha mostra de onde veio", async () => {
    const env = testEnv();
    const t = await scenario(env);
    expect(unwrap(await t.peek({ code: t.qr(45) }))).toEqual({ label: "Comanda 045" });
    // Ler a comanda não abre conta.
    expect(await t.cardTab(45)).toBeNull();

    const sent = unwrap(await t.send(t.qr(45), [t.s.burger()]));
    const row = (
      await db().query("select source, table_id, card_id, tab_id, menu_access_id from orders where id = $1", [
        sent.orderId,
      ])
    ).rows[0];
    expect(row).toMatchObject({
      source: "TABLET",
      table_id: t.s.table.tableId,
      card_id: t.cardId(45),
      tab_id: await t.cardTab(45),
    });
    expect(row.menu_access_id).not.toBeNull();
    expect(sent.total).toBe("34.00");

    const kitchen = unwrap(await listKitchenOrders(env.deps, t.chef)).orders;
    expect(kitchen.map((o) => orderPlace(o))).toEqual(["Mesa 12 · tablet · Comanda 045"]);

    // A conta da Comanda 045 tem o pedido e a taxa; a mesa não tem conta.
    const tab = unwrap(await getTab(env.deps, t.cashier, (await t.cardTab(45))!));
    expect([tab.cardNumber, tab.subtotal.toFixed(2), tab.total.toFixed(2)]).toEqual([45, "34.00", "37.40"]);
    expect(
      (await db().query("select count(*)::int as n from table_tabs where table_id = $1", [t.s.table.tableId]))
        .rows[0].n,
    ).toBe(0);
  });

  it("cada envio vai para a comanda lida nele: outra comanda, outra conta; a mesma, a mesma conta", async () => {
    const env = testEnv();
    const t = await scenario(env);
    unwrap(await t.send(t.qr(45)));
    unwrap(await t.send(t.qr(46)));
    unwrap(await t.send(t.qr(45), [t.s.burger()]));
    const of = async (n: number) => unwrap(await getTab(env.deps, t.cashier, (await t.cardTab(n))!));
    expect((await of(45)).orders.map((o) => o.total.toFixed(2))).toEqual(["9.00", "34.00"]);
    expect((await of(46)).orders.map((o) => o.total.toFixed(2))).toEqual(["9.00"]);
    expect(await t.cardTab(47)).toBeNull();
  });

  it("toque duplo devolve o mesmo pedido; o mesmo envio com outra comanda é recusado sem gravar nada", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const id = crypto.randomUUID();
    const [a, c] = await Promise.all([
      t.send(t.qr(45), [t.s.juice()], id),
      t.send(t.qr(45), [t.s.juice()], id),
    ]);
    expect(unwrap(a).orderId).toBe(unwrap(c).orderId);
    expect(unwrap(await t.send(t.qr(45), [t.s.juice()], id)).orderId).toBe(unwrap(a).orderId);
    // A rede caiu, o cliente cancelou e leu outra comanda com o mesmo envio: o pedido já foi para a 045.
    expect(code(await t.send(t.qr(46), [t.s.juice()], id))).toBe("REQUEST_REUSED");
    expect(code(await t.send(UNKNOWN, [t.s.juice()], id))).toBe("REQUEST_REUSED");
    expect(await t.cardTab(46)).toBeNull();
    expect(await t.orderCount()).toBe(1);
  });

  it("primeiro pedido da comanda pelo garçom e pelo tablet ao mesmo tempo: uma conta só", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    const [staff, fromTablet] = await Promise.all([
      placeStaffOrder(env.deps, t.waiter, {
        tableId: seven.tableId,
        clientRequestId: crypto.randomUUID(),
        tabIdSeen: null,
        card: { number: 45 },
        lines: [{ ...t.s.juice(), kitchenNote: null }],
      }),
      t.send(t.qr(45)),
    ]);
    unwrap(staff);
    unwrap(fromTablet);
    const open = await db().query("select id from table_tabs where card_id = $1", [t.cardId(45)]);
    expect(open.rows).toHaveLength(1);
    const tab = unwrap(await getTab(env.deps, t.cashier, open.rows[0].id));
    const places = tab.orders.map((o) =>
      orderPlace({ tableName: o.tableName ?? null, source: o.source, cardNumber: 45 }),
    );
    expect(places.sort()).toEqual(["Mesa 12 · tablet · Comanda 045", "Mesa 7 · Comanda 045"]);
  });

  it("recusas do envio: comanda inativa, inválida ou de outro restaurante, formato; nada é gravado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    await t.deactivate(47);
    const inactive = await t.send(t.qr(47));
    expect(code(inactive)).toBe("CARD_INACTIVE");
    expect(inactive.ok ? null : messageFor(inactive.error)).toBe("Comanda 047 inativa. Use outra comanda.");
    expect(code(await t.send(UNKNOWN))).toBe("CARD_INVALID");

    const other = await newRestaurant(env, "TABLE");
    unwrap(await createCards(env.deps, other, { from: 45, to: 45 }));
    const [theirs] = await inRepos(env, other, (repos) => repos.tabCards.codes(45, 45));
    expect(code(await t.send(theirs!.qrToken))).toBe("CARD_INVALID");

    for (const cardCode of [45, "", "x".repeat(101), { code: t.qr(45) }, null])
      expect(code(await t.send(cardCode)), JSON.stringify(cardCode)).toBe("VALIDATION");
    // Sem comanda no modo Comanda: a tela é de antes da troca.
    expect(code(await t.send(undefined))).toBe("TAB_MODE_CHANGED");
    expect(await t.orderCount()).toBe(0);
    expect(
      (
        await db().query("select count(*)::int as n from table_tabs where restaurant_id = $1", [
          t.m.restaurantId,
        ])
      ).rows[0].n,
    ).toBe(0);
  });

  it("no modo mesa, o tablet com comanda é tela velha (TAB_MODE_CHANGED) e o celular não manda comanda", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    expect(code(await t.send(t.qr(45)))).toBe("TAB_MODE_CHANGED");
    expect(code(await t.peek({ code: t.qr(45) }))).toBe("TAB_MODE_CHANGED");
    expect(code(await t.list({ code: t.qr(45) }))).toBe("TAB_MODE_CHANGED");
    const phone = await submitOrder(env.deps, t.s.cookie, {
      clientRequestId: crypto.randomUUID(),
      lines: [t.s.juice()],
      cardCode: t.qr(45),
    });
    expect(code(phone)).toBe("VALIDATION");
    expect(await t.orderCount()).toBe(0);
    // Sem comanda, o tablet segue como na spec 016.
    unwrap(await t.send(undefined));
    expect(await t.orderCount()).toBe(1);
  });

  it("a leitura: só a câmera (o número digitado não vale), só o tablet ligado, as mesmas recusas do garçom", async () => {
    const env = testEnv();
    const t = await scenario(env);
    expect(unwrap(await t.peek({ code: t.qr(46) }))).toEqual({ label: "Comanda 046" });
    for (const raw of [{ number: 45 }, { code: 45 }, { code: t.qr(45), number: 45 }, { code: "" }, null, "x"])
      expect(code(await t.peek(raw)), JSON.stringify(raw)).toBe("VALIDATION");
    expect(code(await t.peek({ code: UNKNOWN }))).toBe("CARD_INVALID");
    await t.deactivate(47);
    const inactive = await t.peek({ code: t.qr(47) });
    expect(inactive).toEqual({ ok: false, error: { code: "CARD_INACTIVE", details: { number: 47 } } });

    // O celular (acesso do QR code da mesa, encerrado pela troca de modo) e quem não tem cookie.
    expect(code(await t.peek({ code: t.qr(45) }, t.s.cookie))).toBe("ACCESS_EXPIRED");
    expect(code(await t.peek({ code: t.qr(45) }, null))).toBe("ACCESS_EXPIRED");
    expect(code(await t.list({ code: t.qr(45) }, t.s.cookie))).toBe("ACCESS_EXPIRED");
    expect(code(await t.list({ code: t.qr(45) }, null))).toBe("ACCESS_EXPIRED");
  });

  it("a leitura segue a mesa e a chave da spec 016: mesa inativa, pedidos pausados e tablet liberado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const table = unwrap(await listTables(env.deps, t.m, {})).find((x) => x.id === t.s.table.tableId)!;
    unwrap(await setTableActive(env.deps, t.m, { id: table.id, active: false, version: table.version }));
    expect(code(await t.peek({ code: t.qr(45) }))).toBe("TABLE_INACTIVE");
    expect(code(await t.send(t.qr(45)))).toBe("TABLE_INACTIVE");
    unwrap(await setTableActive(env.deps, t.m, { id: table.id, active: true, version: table.version + 1 }));

    const { version } = unwrap(await getOrderingSettings(env.deps, t.m));
    unwrap(await setAcceptingQrOrders(env.deps, t.m, { accepting: false, version }));
    expect(code(await t.peek({ code: t.qr(45) }))).toBe("ORDERING_PAUSED");
    expect(code(await t.send(t.qr(45)))).toBe("ORDERING_PAUSED");
    unwrap(await setAcceptingQrOrders(env.deps, t.m, { accepting: true, version: version + 1 }));
    expect(code(await t.peek({ code: t.qr(45) }))).toBe("OK");

    unwrap(await releaseTablet(env.deps, t.m, { tableId: t.s.table.tableId }));
    expect(code(await t.peek({ code: t.qr(45) }))).toBe("TABLET_RELEASED");
    expect(code(await t.list({ code: t.qr(45) }))).toBe("TABLET_RELEASED");
    expect(code(await t.send(t.qr(45)))).toBe("TABLET_RELEASED");
    expect(await t.orderCount()).toBe(0);
  });

  it("Pedidos enviados: só depois da leitura, os da conta aberta da comanda, de todos os canais, mais novo primeiro", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const seven = await tableWithQr(env, t.m, "7");
    unwrap(
      await placeStaffOrder(env.deps, t.waiter, {
        tableId: seven.tableId,
        clientRequestId: crypto.randomUUID(),
        tabIdSeen: null,
        card: { number: 45 },
        lines: [{ ...t.s.juice(2), kitchenNote: null }],
      }),
    );
    env.clock.advance(60_000);
    unwrap(await t.send(t.qr(45), [t.s.burger()]));
    unwrap(await t.send(t.qr(46)));

    // Sem leitura, nada: o tablet atende várias comandas (clarify Q1).
    expect(unwrap(await listAccessOrders(env.deps, t.device))).toEqual([]);

    const seen = unwrap(await t.list({ code: t.qr(45) }));
    expect(seen.label).toBe("Comanda 045");
    expect(
      seen.orders.map((o) => [o.total, o.status, o.lines.map((l) => `${l.quantity} × ${l.productName}`)]),
    ).toEqual([
      ["34.00", "RECEIVED", ["1 × X-Burger"]],
      ["18.00", "RECEIVED", ["2 × Suco"]],
    ]);
    expect(unwrap(await t.list({ code: t.qr(47) }))).toEqual({ label: "Comanda 047", orders: [] });

    // Comanda inativada com conta aberta: ainda mostra os pedidos dela.
    await t.deactivate(46);
    expect(unwrap(await t.list({ code: t.qr(46) })).orders).toHaveLength(1);

    // Conta fechada: os pedidos dela saem; o próximo pedido abre outra conta e é o único na lista.
    await t.settle((await t.cardTab(45))!);
    expect(unwrap(await t.list({ code: t.qr(45) })).orders).toEqual([]);
    unwrap(await t.send(t.qr(45)));
    expect(unwrap(await t.list({ code: t.qr(45) })).orders.map((o) => o.total)).toEqual(["9.00"]);

    for (const raw of [{ number: 45 }, { code: 45 }, null])
      expect(code(await t.list(raw)), JSON.stringify(raw)).toBe("VALIDATION");
    expect(code(await t.list({ code: UNKNOWN }))).toBe("CARD_INVALID");
  });

  it("fechar a comanda não mexe no tablet: continua ligado, sem conta da mesa, sem voltar às boas-vindas", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const before = (await tabletStatus(env.deps, t.cookie))!;
    expect(before).toMatchObject({ state: "OK", tableName: "12", tabId: null });

    unwrap(await t.send(t.qr(45)));
    const ordered = (await tabletStatus(env.deps, t.cookie))!;
    expect(ordered.tabId).toBeNull();

    await t.settle((await t.cardTab(45))!);
    const after = (await tabletStatus(env.deps, t.cookie))!;
    expect(after).toMatchObject({ state: "OK", tabId: null });
    const tablets = await db().query(
      "select ended_at from menu_accesses where kind = 'TABLET' and restaurant_id = $1",
      [t.m.restaurantId],
    );
    expect(tablets.rows.map((a) => a.ended_at)).toEqual([null]);
    unwrap(await t.send(t.qr(45)));
  });

  it("o cardápio do tablet diz o modo Comanda; no modo mesa não muda nada; a troca muda o carimbo do tablet", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    const table = unwrap(await getMenu(env.deps, t.device));
    expect(table.mode).toBe("TABLET");
    expect("tabMode" in table).toBe(false);

    const stamp = (await tabletStatus(env.deps, t.cookie))!.stamp;
    const { version } = unwrap(await getTabMode(env.deps, t.m));
    unwrap(await setTabMode(env.deps, t.m, { mode: "CARD", version }));
    // A tela do tablet se atualiza sozinha com o carimbo novo (spec 016, R5).
    expect((await tabletStatus(env.deps, t.cookie))!.stamp).not.toBe(stamp);
    const cards = unwrap(await getMenu(env.deps, t.device));
    expect([cards.mode, cards.tabMode, cards.tableName]).toEqual(["TABLET", "CARD", "12"]);
  });

  it("acesso que a busca acha mas o restaurante não tem: ACCESS_EXPIRED", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const deps = {
      ...env.deps,
      global: {
        ...env.deps.global,
        menuAccessByTokenHash: async () => ({
          restaurantId: t.m.restaurantId,
          menuAccessId: crypto.randomUUID(),
          kind: "TABLET" as const,
        }),
      },
    };
    expect(code(await peekTabletCard(deps, "x", { code: t.qr(45) }))).toBe("ACCESS_EXPIRED");
    expect(code(await listTabletCardOrders(deps, "x", { code: t.qr(45) }))).toBe("ACCESS_EXPIRED");
  });

  it("a comanda de outro restaurante não aparece nem na leitura nem nos pedidos enviados", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const other = await scenario(env);
    unwrap(await other.send(other.qr(45)));
    // O mesmo número, outro cartão: cada tablet só vê as comandas do seu restaurante.
    expect(code(await t.peek({ code: other.qr(45) }))).toBe("CARD_INVALID");
    expect(code(await t.list({ code: other.qr(45) }))).toBe("CARD_INVALID");
    expect(unwrap(await other.list({ code: other.qr(45) })).orders).toHaveLength(1);
    expect(unwrap(await t.list({ code: t.qr(45) })).orders).toEqual([]);
  });
});
