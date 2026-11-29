import { describe, it, expect } from "vitest";
import { ownerTestDb, testEnv } from "../harness";
import { code, tableWithQr, tablet, unwrap } from "../ordering/fixtures";
import { billingScenario } from "./fixtures";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { advanceOrderStatus, cancelOrder, markDelivered } from "../../../src/application/ordering/kitchen";
import { createRecipe, updateRecipe } from "../../../src/application/inventory/recipes";
import { setRecipeSalePrice } from "../../../src/application/inventory/product-costs";
import { registerPurchase } from "../../../src/application/inventory/movements";
import { closeTab, getTab, reopenTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { getShellInfo } from "../../../src/application/shell";
import { listItems } from "../../../src/application/inventory/list-items";
import { d, type Decimal } from "../../../src/domain/shared/decimal";
import { itemLine, prepLine } from "../../builders/recipe-data";

/**
 * Item 3 da lista de validação (2026-11-29): "o estoque fecha com as vendas". Um dia com pedidos
 * sorteados (X-Burger com e sem queijo extra e cebola, Suco, Porção com o Molho da casa), cozinha
 * tocando duas vezes, cancelamento correndo com o "Começar preparo", cancelamentos em cada situação
 * (usados ou não), a ficha mudando no meio do dia e conta fechada e reaberta. No fim, o saldo de
 * cada item é refeito de um modelo à parte (as fichas escritas à mão, em gramas) e tem de bater com
 * o livro, com o saldo gravado e com o que cada pedido lançou.
 */

const db = () => ownerTestDb().$client;

/** Gerador pseudoaleatório com semente: o mesmo dia se repete quando um teste falha. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type ItemKey = "pao" | "carne" | "queijo" | "cebola" | "bacon" | "laranja";
const KEYS: ItemKey[] = ["pao", "carne", "queijo", "cebola", "bacon", "laranja"];
type Use = Record<ItemKey, Decimal>;
const none = (): Use => ({
  pao: d(0),
  carne: d(0),
  queijo: d(0),
  cebola: d(0),
  bacon: d(0),
  laranja: d(0),
});
const plus = (a: Use, b: Use): Use => Object.fromEntries(KEYS.map((k) => [k, a[k].plus(b[k])])) as Use;

/**
 * As fichas escritas à mão, na medida do item (kg ou un), sem passar pelo código do sistema.
 * X-Burger v1: pão 1, carne 150 g, queijo 30 g, cebola 20 g; Fatia de queijo +20 g; "Sem cebola".
 * X-Burger v2 (mudada no meio do dia): pão 1, carne 180 g, queijo 30 g, cebola 25 g.
 * Suco: laranja 300 g. Porção: 200 g do Molho da casa (rende 1 kg com cebola 500 g e bacon 100 g).
 */
type Line =
  | { kind: "burger"; qty: number; cheese: number; noOnion: boolean }
  | { kind: "juice"; qty: number }
  | { kind: "portion"; qty: number };

function lineUse(l: Line, burgerVersion: 1 | 2): Use {
  const u = none();
  const q = d(l.qty);
  if (l.kind === "burger") {
    const v = burgerVersion === 1 ? { carne: "0.15", cebola: "0.02" } : { carne: "0.18", cebola: "0.025" };
    u.pao = q;
    u.carne = q.times(v.carne);
    u.queijo = q.times(d("0.03").plus(d("0.02").times(l.cheese)));
    u.cebola = l.noOnion ? d(0) : q.times(v.cebola);
  } else if (l.kind === "juice") u.laranja = q.times("0.3");
  else {
    u.cebola = q.times("0.1");
    u.bacon = q.times("0.02");
  }
  return u;
}

type Fate = "RECEIVED" | "PREPARING" | "READY" | "DELIVERED";
type Order = {
  id: string;
  tableId: string;
  use: Use;
  /** Até onde a cozinha leva o pedido antes do fim (ou do cancelamento). */
  reach: Fate;
  /** Cancela no fim; `used` diz se os ingredientes foram usados. */
  cancel: null | { used: boolean };
};

async function day(seed: number) {
  const env = testEnv();
  const b = await billingScenario(env);
  const { m, s, chef, waiter } = b;
  const random = rng(seed);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const ids: Record<ItemKey, string> = {
    pao: s.pao,
    carne: s.carne,
    queijo: s.queijo,
    cebola: s.cebola,
    bacon: s.bacon,
    laranja: s.laranja,
  };

  // Porção com molho (preparo dentro do prato), a R$ 15,00.
  const portion = unwrap(
    await createRecipe(env.deps, m, {
      name: "Porção com molho",
      kind: "DISH",
      yieldQuantity: null,
      yieldUnit: null,
      lines: [prepLine(s.molho, "200", "g")],
    }),
  ).id;
  unwrap(await setRecipeSalePrice(env.deps, m, portion, 1, d("15.00")));

  // Compras da manhã: pouco de carne e de bacon, para alguns itens ficarem negativos.
  const bought: Use = {
    pao: d(30),
    carne: d("2"),
    queijo: d("3"),
    cebola: d("5"),
    bacon: d("0.1"),
    laranja: d("10"),
  };
  for (const k of KEYS)
    unwrap(
      await registerPurchase(env.deps, m, {
        itemId: ids[k],
        quantity: bought[k],
        unit: k === "pao" ? "un" : "kg",
        totalPaid: d("10.00"),
        occurredAt: env.clock.now(),
        notes: null,
        idempotencyKey: null,
      }),
    );

  // Quatro mesas com tablet (sem prazo nem limite de pedidos).
  const tables: { tableId: string; cookie: string }[] = [];
  for (const name of ["1", "2", "3", "4"]) {
    const t = await tableWithQr(env, m, name);
    tables.push({ tableId: t.tableId, cookie: await tablet(env, m, t.tableId) });
  }

  const randomLine = (): Line => {
    const kind = pick(["burger", "burger", "juice", "portion"] as const);
    const qty = 1 + Math.floor(random() * 3);
    if (kind === "burger") return { kind, qty, cheese: Math.floor(random() * 3), noOnion: random() < 0.4 };
    return { kind, qty };
  };
  const payload = (l: Line) => {
    if (l.kind === "burger")
      return {
        recipeId: s.burgerId,
        quantity: l.qty,
        unitPrice: d("28").plus(d(3).times(l.cheese)).toFixed(2),
        addons: l.cheese ? [{ addonId: s.cheese, times: l.cheese, unitPrice: "3.00" }] : [],
        removals: l.noOnion ? [{ kind: "ITEM", id: s.cebola }] : [],
      };
    if (l.kind === "juice")
      return { recipeId: s.suco, quantity: l.qty, unitPrice: "9.00", addons: [], removals: [] };
    return { recipeId: portion, quantity: l.qty, unitPrice: "15.00", addons: [], removals: [] };
  };

  const version = async (id: string) =>
    (await db().query("select version from orders where id = $1", [id])).rows[0].version as number;
  const toPreparing = async (id: string) => {
    // Toque duplo: só um vale, e a baixa sai uma vez.
    const v = await version(id);
    const both = await Promise.all([
      advanceOrderStatus(env.deps, chef, { id, to: "PREPARING", version: v }),
      advanceOrderStatus(env.deps, chef, { id, to: "PREPARING", version: v }),
    ]);
    expect(both.map(code).sort()).toEqual(["OK", "STALE_RECORD"]);
  };
  const advance = async (o: Order, until: Fate) => {
    const steps: Fate[] = ["PREPARING", "READY", "DELIVERED"];
    for (const to of steps.slice(0, steps.indexOf(until as never) + 1)) {
      if (to === "PREPARING") await toPreparing(o.id);
      else if (to === "READY")
        unwrap(await advanceOrderStatus(env.deps, chef, { id: o.id, to, version: await version(o.id) }));
      else unwrap(await markDelivered(env.deps, waiter, { id: o.id, version: await version(o.id) }));
    }
  };

  const orders: Order[] = [];
  const place = async (burgerVersion: 1 | 2) => {
    const table = pick(tables);
    const lines = Array.from({ length: 1 + Math.floor(random() * 3) }, randomLine);
    const sent = unwrap(
      await submitOrder(env.deps, table.cookie, {
        clientRequestId: crypto.randomUUID(),
        lines: lines.map(payload),
      }),
    );
    const reach = pick(["RECEIVED", "PREPARING", "READY", "DELIVERED", "DELIVERED"] as const);
    const cancel = reach === "DELIVERED" || random() < 0.6 ? null : { used: random() < 0.5 };
    const o: Order = {
      id: sent.orderId,
      tableId: table.tableId,
      use: lines.map((l) => lineUse(l, burgerVersion)).reduce(plus, none()),
      reach,
      cancel,
    };
    orders.push(o);
    return o;
  };

  // Manhã: 20 pedidos com a ficha v1; a cozinha leva cada um até onde o sorteio mandou.
  for (let i = 0; i < 20; i++) {
    const o = await place(1);
    if (o.reach !== "RECEIVED") await advance(o, o.reach);
    env.clock.advance(60_000);
  }

  // Seis pedidos v1 ficam esperando a cozinha; a ficha do X-Burger muda antes do preparo deles.
  const waiting: Order[] = [];
  for (let i = 0; i < 6; i++) {
    const o = await place(1);
    o.reach = "DELIVERED";
    o.cancel = null;
    waiting.push(o);
  }
  const burgerRow = (await db().query("select version from recipes where id = $1", [s.burgerId])).rows[0]
    .version as number;
  const changed = unwrap(
    await updateRecipe(env.deps, m, s.burgerId, burgerRow, {
      name: "X-Burger",
      kind: "DISH",
      yieldQuantity: null,
      yieldUnit: null,
      lines: [
        itemLine(s.pao, "1", "un"),
        itemLine(s.carne, "180", "g"),
        itemLine(s.queijo, "30", "g"),
        itemLine(s.cebola, "25", "g"),
      ],
    }),
  );
  // A cozinha começa os seis ao mesmo tempo (duas telas): travas de item em ordem, sem impasse.
  await Promise.all(waiting.map((o) => toPreparing(o.id)));
  for (const o of waiting) {
    unwrap(await advanceOrderStatus(env.deps, chef, { id: o.id, to: "READY", version: await version(o.id) }));
    unwrap(await markDelivered(env.deps, waiter, { id: o.id, version: await version(o.id) }));
  }

  // Tarde: a ficha nova tem preço; mais 14 pedidos com a v2.
  unwrap(await setRecipeSalePrice(env.deps, m, s.burgerId, changed.version, d("28.00")));
  for (let i = 0; i < 14; i++) {
    const o = await place(2);
    if (o.reach !== "RECEIVED") await advance(o, o.reach);
    env.clock.advance(60_000);
  }

  // Cancelamento correndo com o "Começar preparo": um dos dois vence, e o estoque segue quem venceu.
  const raced: Order[] = [];
  for (let i = 0; i < 4; i++) {
    const o = await place(2);
    const v = await version(o.id);
    const [prep, cancel] = await Promise.all([
      advanceOrderStatus(env.deps, chef, { id: o.id, to: "PREPARING", version: v }),
      cancelOrder(env.deps, chef, { id: o.id, reason: "CUSTOMER_GAVE_UP", note: null, version: v }),
    ]);
    expect([code(prep), code(cancel)].sort()).toEqual(["OK", "STALE_RECORD"]);
    o.reach = prep.ok ? "PREPARING" : "RECEIVED";
    o.cancel = prep.ok ? null : { used: false };
    raced.push(o);
  }
  for (const o of raced.filter((r) => r.reach === "PREPARING")) {
    const st = (await db().query("select status from orders where id = $1", [o.id])).rows[0].status;
    if (st === "PREPARING") {
      unwrap(
        await advanceOrderStatus(env.deps, chef, { id: o.id, to: "READY", version: await version(o.id) }),
      );
      unwrap(await markDelivered(env.deps, waiter, { id: o.id, version: await version(o.id) }));
    }
    o.reach = "DELIVERED";
  }

  // Fim do serviço: cancela o que o sorteio mandou (usados ou não) e o que ficou em Recebido.
  for (const o of orders) {
    const st = (await db().query("select status from orders where id = $1", [o.id])).rows[0].status;
    if (st === "CANCELLED" || st === "DELIVERED") continue;
    const used = o.cancel?.used ?? false;
    o.cancel = { used };
    unwrap(
      await cancelOrder(env.deps, chef, {
        id: o.id,
        reason: "OUT_OF_PRODUCT",
        note: null,
        version: await version(o.id),
        ...(o.reach === "RECEIVED" ? {} : { ingredientsUsed: used }),
      }),
    );
  }

  // Fecha a conta de cada mesa e reabre uma: nada disso mexe no estoque.
  const before = await balances(ids);
  let reopened: string | null = null;
  for (const t of tables) {
    const tab = (
      await db().query("select id from table_tabs where table_id = $1 and status = 'OPEN'", [t.tableId])
    ).rows[0]?.id as string | undefined;
    if (!tab) continue;
    const view = unwrap(await getTab(env.deps, b.cashier, tab));
    if (view.remaining.gt(0))
      unwrap(
        await addPayment(env.deps, b.cashier, {
          tabId: tab,
          method: "PIX",
          amount: view.remaining,
          received: null,
          clientRequestId: crypto.randomUUID(),
        }),
      );
    const again = unwrap(await getTab(env.deps, b.cashier, tab));
    unwrap(await closeTab(env.deps, b.cashier, { tabId: tab, version: again.version }));
    if (!reopened) {
      const closed = unwrap(await getTab(env.deps, m, tab));
      unwrap(await reopenTab(env.deps, m, { tabId: tab, reason: "Conferência", version: closed.version }));
      reopened = tab;
    }
  }
  expect(await balances(ids)).toEqual(before);

  return { env, m, ids, bought, orders };
}

async function balances(ids: Record<ItemKey, string>) {
  const out: Record<string, { projected: string; ledger: string }> = {};
  for (const k of KEYS) {
    const r = await db().query(
      `select (select quantity::text from stock_balances where item_id = $1) as projected,
              (select coalesce(sum(quantity), 0)::numeric(14,4)::text from stock_movements where item_id = $1) as ledger`,
      [ids[k]],
    );
    out[k] = r.rows[0];
  }
  return out;
}

/** Soma do livro de um pedido por tipo e item, na medida do item. */
async function orderLedger(orderId: string) {
  const r = await db().query<{ type: string; item_id: string; q: string; n: string }>(
    `select type, item_id, sum(quantity)::text as q, count(*)::text as n
       from stock_movements where order_id = $1 group by type, item_id`,
    [orderId],
  );
  return r.rows;
}

describe("estoque fecha com as vendas (item 3 da validação)", () => {
  for (const seed of [11, 2026, 90210]) {
    it(`dia sorteado ${seed}: saldo de cada item = compras − o que saiu pelas fichas`, async () => {
      const { env, m, ids, bought, orders } = await day(seed);
      const byId = Object.fromEntries(KEYS.map((k) => [ids[k], k])) as Record<string, ItemKey>;

      let consumed = none();
      for (const o of orders) {
        const st = (await db().query("select status from orders where id = $1", [o.id])).rows[0].status;
        const rows = await orderLedger(o.id);
        const shelf = o.reach !== "RECEIVED";
        if (!shelf) {
          // Cancelado antes do preparo: nada no livro.
          expect({ id: o.id, st, rows }).toEqual({ id: o.id, st: "CANCELLED", rows: [] });
          continue;
        }
        // Uma venda por item com consumo, nem uma a mais (toque duplo, duas telas).
        const sale = none();
        for (const r of rows.filter((x) => x.type === "SALE_RECIPE")) {
          expect(r.n).toBe("1");
          sale[byId[r.item_id]!] = d(r.q).negated();
        }
        expect(sale).toEqual(o.use);
        const net = none();
        for (const r of rows) net[byId[r.item_id]!] = net[byId[r.item_id]!].minus(r.q);
        if (o.cancel && !o.cancel.used) {
          expect(st).toBe("CANCELLED");
          expect(net).toEqual(none());
          expect(rows.some((r) => r.type === "LOSS")).toBe(false);
        } else {
          if (o.cancel) {
            expect(st).toBe("CANCELLED");
            const loss = none();
            for (const r of rows.filter((x) => x.type === "LOSS")) loss[byId[r.item_id]!] = d(r.q).negated();
            expect(loss).toEqual(o.use);
          } else expect(st).toBe("DELIVERED");
          expect(net).toEqual(o.use);
          consumed = plus(consumed, o.use);
        }
      }

      const final = await balances(ids);
      for (const k of KEYS) {
        const expected = bought[k].minus(consumed[k]).toFixed(4);
        expect({ item: k, ...final[k] }).toEqual({ item: k, projected: expected, ledger: expected });
      }
      // O dia foi montado para a carne ou o bacon acabarem: o saldo fica negativo, sem travar a venda.
      const negative = KEYS.filter((k) => d(final[k]!.projected).lt(0));
      expect(negative.length).toBeGreaterThan(0);
      // E o negativo não fica escondido na página do item: o menu conta e a lista de itens filtra
      // (nenhum item deste dia tem ponto de reposição, então o Repor não ajudaria).
      expect(unwrap(await getShellInfo(env.deps, m)).negativeCount).toBe(negative.length);
      const listed = unwrap(await listItems(env.deps, m, { page: 1, negativeOnly: true, status: "all" }));
      expect(listed.rows.map((r) => r.id).sort()).toEqual(negative.map((k) => ids[k]).sort());
    }, 120_000);
  }
});
