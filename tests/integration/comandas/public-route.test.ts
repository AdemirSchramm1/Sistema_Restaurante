import { describe, it, expect } from "vitest";
import { newRestaurant, testEnv, type TestEnv } from "../harness";
import { code, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { db, inRepos } from "./fixtures";
import { GET as cardLink } from "../../../app/c/[code]/route";
import { cardScanResponse, qrScanResponse } from "../../../src/actions/_qr-scan";
import {
  createCards,
  listCards,
  rotateCardQr,
  setCardActive,
} from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { openCardAccess } from "../../../src/application/ordering/menu-access";
import { getMenu, listAccessOrders } from "../../../src/application/ordering/menu";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { listKitchenOrders } from "../../../src/application/ordering/kitchen";
import { getOrderingSettings, setAcceptingQrOrders } from "../../../src/application/ordering/orders";
import { closeTab, getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { orderPlace } from "../../../src/domain/ordering/order-origin";
import { messageFor } from "../../../src/components/forms/error-messages";

/**
 * Spec 021, US6 (T046): o cliente lê a comanda com o celular e pede sozinho. O endereço do cartão é
 * `/c/{código}`; o acesso é o de 20 minutos do QR code da mesa (spec 009), com a comanda no lugar da
 * mesa, e o pedido vai para a comanda sem mesa.
 */

const MIN = 60_000;
/** Código bem formado que não é de nenhuma comanda. */
const UNKNOWN = "A".repeat(43);
const phone = { ip: "203.0.113.7", userAgent: "Celular", secure: true };

/** O texto da recusa, como o celular mostra. */
const shown = (r: { ok: boolean; error?: { code: string } }) =>
  r.ok ? "OK" : messageFor(r.error as Parameters<typeof messageFor>[0]);

/** Modo Comanda (ou mesa), as Comandas 045 a 047 e o caixa aberto. */
async function scenario(env: TestEnv, mode: "CARD" | "TABLE" = "CARD") {
  const b = await billingScenario(env);
  async function toMode(next: "CARD" | "TABLE") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: next, version }));
  }
  if (mode === "CARD") await toMode("CARD");
  unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
  const row = async (n: number) => unwrap(await listCards(env.deps, b.m, { search: String(n) })).cards[0]!;
  const ids = new Map<number, string>();
  for (const n of [45, 46, 47]) ids.set(n, (await row(n)).id);
  const cardId = (n: number) => ids.get(n)!;
  /** O código impresso agora no cartão (muda com Trocar QR code). */
  const qr = async (n: number) =>
    (await inRepos(env, b.m, (repos) => repos.tabCards.codes(n, n)))[0]!.qrToken;
  /** `GET /cardapio/comanda/{código}`, com o cookie que o celular já tinha. */
  const read = (code: string, cookie: string | null = null) =>
    cardScanResponse(env.deps, { ...phone, code, cookie });
  const open = (code: string, previousCookie: string | null = null) =>
    openCardAccess(env.deps, { code, previousCookie, origin: { ip: phone.ip, userAgent: phone.userAgent } });
  /** O celular leu a comanda: o cookie do acesso. */
  const scanCard = async (code: string, previousCookie: string | null = null) =>
    unwrap(await open(code, previousCookie)).cookie;
  const order = (cookie: string, lines: unknown[] = [b.s.juice()]) =>
    submitOrder(env.deps, cookie, { clientRequestId: crypto.randomUUID(), lines });
  /** A conta aberta da comanda, direto do banco. */
  const cardTab = async (n: number) =>
    (
      await db().query<{ id: string }>("select id from table_tabs where card_id = $1 and status = 'OPEN'", [
        cardId(n),
      ])
    ).rows[0]?.id ?? null;
  const count = async (sql: string) => (await db().query<{ n: number }>(sql, [b.m.restaurantId])).rows[0]!.n;
  const orderCount = () => count("select count(*)::int as n from orders where restaurant_id = $1");
  const cardAccesses = () =>
    count("select count(*)::int as n from menu_accesses where restaurant_id = $1 and card_id is not null");
  /** Por que os acessos da comanda acabaram, do mais antigo ao mais novo. */
  const endReasons = async (n: number) =>
    (
      await db().query<{ end_reason: string | null }>(
        "select end_reason from menu_accesses where card_id = $1 order by opened_at, id",
        [cardId(n)],
      )
    ).rows.map((r) => r.end_reason);
  async function setActive(n: number, active: boolean) {
    const r = await row(n);
    unwrap(await setCardActive(env.deps, b.m, { id: r.id, active, version: r.version }));
  }
  async function accepting(on: boolean) {
    const { version } = unwrap(await getOrderingSettings(env.deps, b.m));
    unwrap(await setAcceptingQrOrders(env.deps, b.m, { accepting: on, version }));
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
  return {
    ...b,
    toMode,
    row,
    cardId,
    qr,
    read,
    open,
    scanCard,
    order,
    cardTab,
    orderCount,
    cardAccesses,
    endReasons,
    setActive,
    accepting,
    settle,
  };
}

describe("celular pela comanda (spec 021, US6)", () => {
  it("teste independente: a leitura da Comanda 045 abre o cardápio dela, e o pedido vai para a comanda sem mesa", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const res = await t.read(await t.qr(45));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/cardapio");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/^menu_access=[A-Za-z0-9_-]{43}; /);
    for (const part of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/cardapio", "Max-Age=1200"])
      expect(setCookie).toContain(part);
    const cookie = /^menu_access=([^;]+);/.exec(setCookie)![1]!;

    const access = await db().query(
      `select table_id, card_id, kind, ip, user_agent, ended_at,
              extract(epoch from expires_at - opened_at)::int as seconds
         from menu_accesses where card_id = $1`,
      [t.cardId(45)],
    );
    expect(access.rows).toEqual([
      {
        table_id: null,
        card_id: t.cardId(45),
        kind: "QR",
        ip: "203.0.113.7",
        user_agent: "Celular",
        ended_at: null,
        seconds: 20 * 60,
      },
    ]);
    // Ler a comanda não abre conta.
    expect(await t.cardTab(45)).toBeNull();

    const menu = unwrap(await getMenu(env.deps, cookie));
    expect(menu).toMatchObject({
      mode: "QR",
      restaurantName: "Restaurante Sabor",
      tableName: null,
      cardLabel: "Comanda 045",
      ordersLeft: 10,
      expiresAt: new Date(env.clock.now().getTime() + 20 * MIN).toISOString(),
    });
    expect(menu.sections.flatMap((s) => s.products.map((p) => p.name)).sort()).toEqual(["Suco", "X-Burger"]);

    const sent = unwrap(await t.order(cookie, [t.s.burger()]));
    expect(sent.total).toBe("34.00");
    const saved = await db().query("select source, table_id, card_id, tab_id from orders where id = $1", [
      sent.orderId,
    ]);
    expect(saved.rows).toEqual([
      { source: "QR", table_id: null, card_id: t.cardId(45), tab_id: await t.cardTab(45) },
    ]);
    const kitchen = unwrap(await listKitchenOrders(env.deps, t.chef)).orders;
    expect(kitchen.map((o) => orderPlace(o))).toEqual(["Comanda 045 · celular"]);
    const tab = unwrap(await getTab(env.deps, t.cashier, (await t.cardTab(45))!));
    expect([tab.cardNumber, tab.subtotal.toFixed(2), tab.total.toFixed(2)]).toEqual([45, "34.00", "37.40"]);
    expect(unwrap(await getMenu(env.deps, cookie)).ordersLeft).toBe(9);
  });

  it("o endereço do cartão /c/{código} passa para /cardapio/comanda/{código}, onde o navegador manda o cookie anterior", async () => {
    const code = "k".repeat(43);
    const res = await cardLink(new Request(`http://localhost/c/${code}`), {
      params: Promise.resolve({ code }),
    });
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`/cardapio/comanda/${code}`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const odd = await cardLink(new Request("http://localhost/c/x"), {
      params: Promise.resolve({ code: "a/b?c" }),
    });
    expect(odd.headers.get("location")).toBe("/cardapio/comanda/a%2Fb%3Fc");
  });

  it("recusas da leitura, na ordem: código, modo, comanda ativa, chave; nenhum acesso é aberto", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    await t.setActive(47, false);

    // Modo Conta por mesa: vale antes de a comanda estar inativa.
    const tableMode = await t.read(await t.qr(45));
    expect(tableMode.status).toBe(200);
    expect(tableMode.headers.get("set-cookie")).toBeNull();
    expect(tableMode.headers.get("cache-control")).toBe("no-store");
    expect(await tableMode.text()).toContain("O restaurante não usa comandas agora. Chame um garçom.");
    expect(code(await t.open(await t.qr(47)))).toBe("CARD_MODE_OFF");

    await t.toMode("CARD");
    // Código que não é de nenhuma comanda, mal formado ou vazio.
    for (const bad of [UNKNOWN, "abc", ""]) {
      const res = await t.read(bad);
      expect(res.status).toBe(404);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(await res.text()).toContain("Comanda inválida. Chame um garçom.");
    }
    const inactive = await t.read(await t.qr(47));
    expect(inactive.status).toBe(200);
    expect(await inactive.text()).toContain("Esta comanda não está recebendo pedidos. Chame um garçom.");

    // Chave "Recebendo pedidos pelo QR code" desligada: a comanda inativa ainda diz que está inativa.
    await t.accepting(false);
    expect(code(await t.open(await t.qr(47)))).toBe("CARD_QR_INACTIVE");
    const paused = await t.read(await t.qr(45));
    expect(paused.status).toBe(200);
    expect(await paused.text()).toContain("O restaurante não está recebendo pedidos agora. Chame um garçom.");

    expect(await t.cardAccesses()).toBe(0);
    await t.accepting(true);
    expect(code(await t.open(await t.qr(45)))).toBe("OK");
  });

  it("a comanda 045 de outro restaurante abre o cardápio dele, e o pedido vai para a conta dele", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const other = await billingScenario(env);
    const { version } = unwrap(await getTabMode(env.deps, other.m));
    unwrap(await setTabMode(env.deps, other.m, { mode: "CARD", version }));
    unwrap(await createCards(env.deps, other.m, { from: 45, to: 45 }));
    const [theirs] = await inRepos(env, other.m, (repos) => repos.tabCards.codes(45, 45));

    const cookie = await t.scanCard(theirs!.qrToken);
    const menu = unwrap(await getMenu(env.deps, cookie));
    expect(menu.cardLabel).toBe("Comanda 045");
    // O cardápio é o do outro restaurante: o produto deste não existe lá.
    expect(code(await t.order(cookie, [t.s.juice()]))).toBe("PRODUCT_UNAVAILABLE");
    unwrap(await t.order(cookie, [other.s.juice()]));
    expect(await t.cardTab(45)).toBeNull();
    expect(await t.orderCount()).toBe(0);
    const tabs = await db().query("select restaurant_id from table_tabs where card_id = $1", [theirs!.id]);
    expect(tabs.rows).toEqual([{ restaurant_id: other.m.restaurantId }]);
  });

  it("Trocar QR code: o código antigo é 'Comanda inválida', e quem estava com o cardápio aberto perde o acesso", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const old = await t.qr(45);
    const cookie = await t.scanCard(old);
    const r = await t.row(45);
    unwrap(await rotateCardQr(env.deps, t.m, { id: r.id, version: r.version }));

    expect(await t.endReasons(45)).toEqual(["CARD_ROTATED"]);
    const menu = await getMenu(env.deps, cookie);
    expect(code(menu)).toBe("CARD_QR_INVALID");
    expect(shown(menu)).toBe("Comanda inválida. Chame um garçom.");
    expect(code(await t.order(cookie))).toBe("CARD_QR_INVALID");
    expect(await t.orderCount()).toBe(0);

    const again = await t.read(old, cookie);
    expect(again.status).toBe(404);
    expect(await again.text()).toContain("Comanda inválida. Chame um garçom.");
    const fresh = await t.scanCard(await t.qr(45), cookie);
    expect(unwrap(await getMenu(env.deps, fresh)).cardLabel).toBe("Comanda 045");
  });

  it("sem o código certo a resposta é uma só; inativa e modo mesa têm texto próprio, sem número nem acesso (ADR 0007)", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const old = await t.qr(45);
    const r = await t.row(45);
    unwrap(await rotateCardQr(env.deps, t.m, { id: r.id, version: r.version }));

    // Código desconhecido, trocado ou o número da comanda digitado: a mesma página, byte a byte.
    const reads = await Promise.all([UNKNOWN, old, "045", "45"].map((c) => t.read(c)));
    const bodies = await Promise.all(reads.map((res) => res.text()));
    for (const res of reads) {
      expect(res.status).toBe(404);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(new Set(bodies).size).toBe(1);
    expect(bodies[0]).toContain("Comanda inválida. Chame um garçom.");

    // A exceção: só quem tem o código certo (o cartão) vê o motivo; nem o número nem um acesso.
    await t.setActive(47, false);
    const inactive = await t.read(await t.qr(47));
    await t.toMode("TABLE");
    const tableMode = await t.read(await t.qr(46));
    for (const [res, text] of [
      [inactive, "Esta comanda não está recebendo pedidos. Chame um garçom."],
      [tableMode, "O restaurante não usa comandas agora. Chame um garçom."],
    ] as const) {
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("cache-control")).toBe("no-store");
      const body = await res.text();
      expect(body).toContain(text);
      expect(body).not.toMatch(/04[67]/);
    }
    const opened = await db().query(
      "select count(*)::int as n from menu_accesses where restaurant_id = $1 and ended_at is null and kind = 'QR'",
      [t.m.restaurantId],
    );
    expect(opened.rows[0].n).toBe(0);
  });

  it("valem as regras do QR code da mesa: 20 minutos fixos, 15 s de tolerância no envio, até 10 pedidos", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const many = await t.scanCard(await t.qr(45));
    for (let i = 0; i < 10; i++) unwrap(await t.order(many));
    expect(unwrap(await getMenu(env.deps, many)).ordersLeft).toBe(0);
    expect(code(await t.order(many))).toBe("ACCESS_ORDER_LIMIT");

    const cookie = await t.scanCard(await t.qr(46));
    env.clock.advance(20 * MIN - 1);
    unwrap(await getMenu(env.deps, cookie));
    env.clock.advance(1);
    const late = await getMenu(env.deps, cookie);
    expect(code(late)).toBe("CARD_QR_EXPIRED");
    expect(shown(late)).toBe("Seu tempo acabou. Escaneie o QR code da comanda de novo para continuar.");
    expect(code(await listAccessOrders(env.deps, cookie))).toBe("ACCESS_EXPIRED");
    // Quem tocou em Confirmar no último segundo ainda envia.
    env.clock.advance(15_000);
    unwrap(await t.order(cookie));
    env.clock.advance(1);
    expect(code(await t.order(cookie))).toBe("CARD_QR_EXPIRED");
  });

  it("nova leitura no mesmo celular encerra o acesso anterior (RESCAN), seja da comanda ou da mesa", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const first = await t.scanCard(await t.qr(45));
    const second = await t.scanCard(await t.qr(46), first);
    expect(await t.endReasons(45)).toEqual(["RESCAN"]);
    expect(code(await getMenu(env.deps, first))).toBe("CARD_QR_EXPIRED");
    expect(code(await t.order(first))).toBe("CARD_QR_EXPIRED");
    expect(unwrap(await getMenu(env.deps, second)).cardLabel).toBe("Comanda 046");

    // O celular que estava pela mesa antes da troca de modo lê a comanda: o acesso dele não volta.
    const res = await t.read(await t.qr(47), t.s.cookie);
    expect(res.status).toBe(303);
    expect(code(await getMenu(env.deps, t.s.cookie))).toBe("CARD_MODE");
  });

  it("fechar a conta da comanda encerra o acesso do celular: 'Esta comanda foi fechada.'; a próxima leitura abre conta nova", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const cookie = await t.scanCard(await t.qr(45));
    unwrap(await t.order(cookie, [t.s.burger()]));
    const first = (await t.cardTab(45))!;
    await t.settle(first);

    expect(await t.endReasons(45)).toEqual(["TAB_CLOSED"]);
    const menu = await getMenu(env.deps, cookie);
    expect(code(menu)).toBe("CARD_TAB_CLOSED");
    expect(shown(menu)).toBe("Esta comanda foi fechada.");
    expect(code(await t.order(cookie))).toBe("CARD_TAB_CLOSED");
    expect(await t.cardTab(45)).toBeNull();

    const next = await t.scanCard(await t.qr(45), cookie);
    unwrap(await t.order(next));
    const second = await t.cardTab(45);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  });

  it("com o cardápio aberto: comanda inativada, pedidos pausados e volta ao modo mesa; nada é gravado", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const cookie = await t.scanCard(await t.qr(45));

    await t.setActive(45, false);
    await t.accepting(false);
    const inactive = await getMenu(env.deps, cookie);
    expect(code(inactive)).toBe("CARD_QR_INACTIVE");
    expect(shown(inactive)).toBe("Esta comanda não está recebendo pedidos. Chame um garçom.");
    expect(code(await t.order(cookie))).toBe("CARD_QR_INACTIVE");

    await t.setActive(45, true);
    expect(code(await getMenu(env.deps, cookie))).toBe("ORDERING_PAUSED");
    expect(code(await t.order(cookie))).toBe("ORDERING_PAUSED");
    await t.accepting(true);
    expect(code(await getMenu(env.deps, cookie))).toBe("OK");

    await t.toMode("TABLE");
    expect(await t.endReasons(45)).toEqual(["MODE_CHANGED"]);
    const off = await getMenu(env.deps, cookie);
    expect(code(off)).toBe("CARD_MODE_OFF");
    expect(shown(off)).toBe("O restaurante não usa comandas agora. Chame um garçom.");
    expect(code(await t.order(cookie))).toBe("CARD_MODE_OFF");
    expect(await t.orderCount()).toBe(0);
  });

  it("Meus pedidos mostra só os pedidos deste celular, como na 009", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const cookie = await t.scanCard(await t.qr(45));
    unwrap(
      await placeStaffOrder(env.deps, t.waiter, {
        tableId: t.s.table.tableId,
        clientRequestId: crypto.randomUUID(),
        tabIdSeen: null,
        card: { number: 45 },
        lines: [{ ...t.s.juice(), kitchenNote: null }],
      }),
    );
    unwrap(await t.order(cookie, [t.s.burger()]));
    const mine = unwrap(await listAccessOrders(env.deps, cookie));
    expect(mine.map((o) => [o.total, o.lines.map((l) => l.productName)])).toEqual([["34.00", ["X-Burger"]]]);
    // O celular não manda comanda: ela vem do acesso.
    expect(
      code(
        await submitOrder(env.deps, cookie, {
          clientRequestId: crypto.randomUUID(),
          lines: [t.s.juice()],
          cardCode: await t.qr(46),
        }),
      ),
    ).toBe("VALIDATION");
  });

  it("o QR code da mesa no modo Comanda diz para usar a comanda, sem abrir acesso", async () => {
    const env = testEnv();
    const t = await scenario(env);
    const res = await qrScanResponse(env.deps, { ...phone, token: t.s.table.token, cookie: null });
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.text()).toContain("Use o QR code da sua comanda para pedir.");
    const opened = await db().query(
      "select count(*)::int as n from menu_accesses where restaurant_id = $1 and ended_at is null and kind = 'QR'",
      [t.m.restaurantId],
    );
    expect(opened.rows[0].n).toBe(0);
  });

  it("restaurante sem comandas: a leitura de um código qualquer é 'Comanda inválida'", async () => {
    const env = testEnv();
    await newRestaurant(env, "TABLE");
    const res = await cardScanResponse(env.deps, { ...phone, code: UNKNOWN, cookie: null });
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Comanda inválida. Chame um garçom.");
  });
});
