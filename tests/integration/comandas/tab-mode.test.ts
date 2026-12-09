import { describe, it, expect, vi } from "vitest";
import { addMember, newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { code, scan, tablet, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { createCards } from "../../../src/application/ordering/tab-cards";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { getMenu } from "../../../src/application/ordering/menu";
import { getShellInfo } from "../../../src/application/shell";
import { ok } from "../../../src/domain/shared/result";
import { openMenuAccess } from "../../../src/application/ordering/menu-access";
import { screenStamp } from "../../../src/application/screen-stamp";

/** Spec 021, US1 (T020): o gerente escolhe "Conta por mesa" ou "Comanda". */

const q = (text: string, params: unknown[] = []) => ownerTestDb().$client.query(text, params);

const modeOf = async (restaurantId: string) =>
  (await q("select tab_mode from restaurants where id = $1", [restaurantId])).rows[0].tab_mode as string;

const openTabs = async (restaurantId: string) =>
  (
    await q("select count(*)::int as n from table_tabs where restaurant_id = $1 and status = 'OPEN'", [
      restaurantId,
    ])
  ).rows[0].n as number;

const accessOf = async (env: TestEnv, cookie: string) =>
  (
    await q("select id, ended_at, end_reason from menu_accesses where token_hash = $1", [
      env.deps.tokens.hash(cookie),
    ])
  ).rows[0] as { id: string; ended_at: Date | null; end_reason: string | null };

/** Espera até `n` sessões do banco de teste estarem paradas numa trava (a ordem da corrida). */
async function untilWaiting(n: number) {
  for (let i = 0; i < 500; i++) {
    const r = await q(
      "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
    );
    if (r.rows[0].n >= n) return;
    await new Promise((res) => setTimeout(res, 10));
  }
  throw new Error(`esperava ${n} sessões paradas numa trava`);
}

async function scenario(env: TestEnv) {
  const b = await billingScenario(env);
  const order = (lines: unknown[] = [b.s.juice()]) => ({
    clientRequestId: crypto.randomUUID(),
    lines,
  });
  const staffInput = () => ({
    tableId: b.s.table.tableId,
    clientRequestId: crypto.randomUUID(),
    tabIdSeen: null,
    lines: [{ ...b.s.juice(), kitchenNote: null }],
  });
  const version = async () => unwrap(await getTabMode(env.deps, b.m)).version;
  return { ...b, order, staffInput, version };
}

describe("modo de conta (spec 021, US1)", () => {
  it("o gerente troca para Comanda e volta; a auditoria guarda de, para e quem", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const start = unwrap(await getTabMode(env.deps, b.m));
    expect(start).toEqual({ mode: "TABLE", version: expect.any(Number) });

    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: start.version }));
    const card = unwrap(await getTabMode(env.deps, b.m));
    expect(card).toEqual({ mode: "CARD", version: start.version + 1 });
    unwrap(await setTabMode(env.deps, b.m, { mode: "TABLE", version: card.version }));
    expect(await modeOf(b.m.restaurantId)).toBe("TABLE");

    const audit = await q(
      `select action, entity_id, changes, user_id from audit_log
        where entity = 'restaurant' and restaurant_id = $1 and changes ? 'tabMode' order by occurred_at, id`,
      [b.m.restaurantId],
    );
    expect(audit.rows).toEqual([
      {
        action: "UPDATE",
        entity_id: b.m.restaurantId,
        changes: { tabMode: ["TABLE", "CARD"] },
        user_id: b.m.userId,
      },
      {
        action: "UPDATE",
        entity_id: b.m.restaurantId,
        changes: { tabMode: ["CARD", "TABLE"] },
        user_id: b.m.userId,
      },
    ]);
  });

  it("só o gerente troca; quem vê pedidos ou contas lê o modo; a negação vai para a auditoria", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const version = await b.version();
    for (const who of [b.waiter, b.cashier, b.chef, b.stockkeeper])
      expect(code(await setTabMode(env.deps, who, { mode: "CARD", version }))).toBe("FORBIDDEN");
    expect(await modeOf(b.m.restaurantId)).toBe("TABLE");
    const denied = await q(
      "select count(*)::int as n from audit_log where restaurant_id = $1 and action = 'DENIED' and changes->>'action' = 'tab.mode'",
      [b.m.restaurantId],
    );
    expect(denied.rows[0].n).toBe(4);

    expect(unwrap(await getTabMode(env.deps, b.waiter)).mode).toBe("TABLE");
    expect(unwrap(await getTabMode(env.deps, b.cashier)).mode).toBe("TABLE");
    expect(code(await getTabMode(env.deps, b.stockkeeper))).toBe("FORBIDDEN");
  });

  it("recusa com conta aberta (com quantas), com o mesmo modo, com versão velha e modo que não existe", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const version = await b.version();
    expect(await setTabMode(env.deps, b.m, { mode: "TABLE", version })).toMatchObject({
      ok: false,
      error: { code: "NO_CHANGE", details: { tabMode: "TABLE" } },
    });
    expect(code(await setTabMode(env.deps, b.m, { mode: "MESA", version }))).toBe("VALIDATION");
    expect(code(await setTabMode(env.deps, b.m, { mode: "CARD", version: version - 1 }))).toBe(
      "STALE_RECORD",
    );

    await b.s.place([b.s.juice()]);
    await b.placeAt("14", [b.s.juice()]);
    expect(await setTabMode(env.deps, b.m, { mode: "CARD", version })).toMatchObject({
      ok: false,
      error: { code: "OPEN_TABS_EXIST", details: { open: 2 } },
    });
    expect(await modeOf(b.m.restaurantId)).toBe("TABLE");
  });

  it("a troca encerra os acessos de celular abertos (MODE_CHANGED) e não os tablets", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const other = await scan(env, b.s.table.token);
    const tabletCookie = await tablet(env, b.m, b.s.table.tableId);
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: await b.version() }));

    for (const cookie of [b.s.cookie, other])
      expect(await accessOf(env, cookie)).toMatchObject({
        ended_at: env.clock.now(),
        end_reason: "MODE_CHANGED",
      });
    expect(await accessOf(env, tabletCookie)).toMatchObject({ ended_at: null, end_reason: null });

    // De volta ao modo mesa: o acesso da comanda também é encerrado.
    const access = env.deps.ids.next();
    unwrap(
      await env.deps.tenant(b.m.restaurantId, async (repos) => {
        const card = env.deps.ids.next();
        await repos.tabCards.insertMissing([{ id: card, number: 45, qrToken: `codigo-45-${card}` }], {
          at: env.clock.now(),
          by: b.m.userId,
        });
        await repos.menuAccesses.insert({
          id: access,
          tableId: null,
          cardId: card,
          kind: "QR",
          tokenHash: `h-${access}`,
          openedAt: env.clock.now(),
          expiresAt: new Date(env.clock.now().getTime() + 20 * 60_000),
          endedAt: null,
          ip: null,
          userAgent: null,
        });
        return ok(undefined);
      }),
    );
    env.clock.advance(60_000);
    unwrap(await setTabMode(env.deps, b.m, { mode: "TABLE", version: await b.version() }));
    expect((await q("select end_reason from menu_accesses where id = $1", [access])).rows[0].end_reason).toBe(
      "MODE_CHANGED",
    );
  });

  it("no modo Comanda, o QR code da mesa e o celular que estava com o cardápio aberto dizem para usar a comanda", async () => {
    const env = testEnv();
    const b = await scenario(env);
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: await b.version() }));
    // Com comandas para usar: sem nenhuma, a resposta é outra (no-cards.test.ts, validação B1.6).
    unwrap(await createCards(env.deps, b.m, { from: 45, to: 45 }));

    expect(code(await getMenu(env.deps, b.s.cookie))).toBe("CARD_MODE");
    expect(code(await submitOrder(env.deps, b.s.cookie, b.order()))).toBe("CARD_MODE");
    const scanned = await openMenuAccess(env.deps, {
      qrToken: b.s.table.token,
      previousCookie: null,
      origin: { ip: null, userAgent: null },
    });
    expect(code(scanned)).toBe("CARD_MODE");
    expect(await openTabs(b.m.restaurantId)).toBe(0);
    expect(
      (
        await q(
          "select count(*)::int as n from menu_accesses where restaurant_id = $1 and ended_at is null and kind = 'QR'",
          [b.m.restaurantId],
        )
      ).rows[0].n,
    ).toBe(0);
  });

  it("no modo Comanda, pedido sem comanda do garçom e do tablet é recusado (tela antiga), sem gravar nada", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const tabletCookie = await tablet(env, b.m, b.s.table.tableId);
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: await b.version() }));

    expect(code(await placeStaffOrder(env.deps, b.waiter, b.staffInput()))).toBe("TAB_MODE_CHANGED");
    expect(code(await submitOrder(env.deps, tabletCookie, b.order()))).toBe("TAB_MODE_CHANGED");
    expect(await openTabs(b.m.restaurantId)).toBe(0);
    expect(
      (await q("select count(*)::int as n from orders where restaurant_id = $1", [b.m.restaurantId])).rows[0]
        .n,
    ).toBe(0);
  });

  it("corrida: a troca espera o primeiro pedido em andamento e é recusada; nunca fica conta de mesa no modo Comanda", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const version = await b.version();
    // O pedido para no meio: outra transação segura a Mesa 12 enquanto ele abre a conta.
    const c = await ownerTestDb().$client.connect();
    try {
      await c.query("begin");
      await c.query("select 1 from dining_tables where id = $1 for update", [b.s.table.tableId]);
      const order = placeStaffOrder(env.deps, b.waiter, b.staffInput());
      await untilWaiting(1);
      const change = setTabMode(env.deps, b.m, { mode: "CARD", version });
      await untilWaiting(2);
      await c.query("rollback");
      expect(code(await order)).toBe("OK");
      expect(code(await change)).toBe("OPEN_TABS_EXIST");
    } finally {
      c.release();
    }
    expect(await modeOf(b.m.restaurantId)).toBe("TABLE");
    expect(await openTabs(b.m.restaurantId)).toBe(1);
  });

  it("corrida: o pedido espera a troca e segue o modo novo, recusado sem gravar nada", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const version = await b.version();
    const phone = await scan(env, b.s.table.token);
    // A troca para no meio: outra transação segura o acesso do primeiro celular, que ela encerra.
    const c = await ownerTestDb().$client.connect();
    try {
      await c.query("begin");
      await c.query("select 1 from menu_accesses where id = $1 for update", [
        (await accessOf(env, b.s.cookie)).id,
      ]);
      const change = setTabMode(env.deps, b.m, { mode: "CARD", version });
      await untilWaiting(1);
      const staff = placeStaffOrder(env.deps, b.waiter, b.staffInput());
      const customer = submitOrder(env.deps, phone, b.order());
      await untilWaiting(3);
      await c.query("commit");
      expect(code(await change)).toBe("OK");
      expect(code(await staff)).toBe("TAB_MODE_CHANGED");
      expect(code(await customer)).toBe("CARD_MODE");
    } finally {
      c.release();
    }
    expect(await modeOf(b.m.restaurantId)).toBe("CARD");
    expect(await openTabs(b.m.restaurantId)).toBe(0);
    expect(
      (await q("select count(*)::int as n from orders where restaurant_id = $1", [b.m.restaurantId])).rows[0]
        .n,
    ).toBe(0);
  });

  it("o casco da tela diz o modo Comanda na mesma consulta; no modo mesa, não diz nada", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const before = unwrap(await getShellInfo(env.deps, b.m));
    expect("tabMode" in before).toBe(false);
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: await b.version() }));
    const tenant = vi.spyOn(env.deps, "tenant");
    expect(unwrap(await getShellInfo(env.deps, b.waiter))).toMatchObject({ tabMode: "CARD" });
    expect(tenant).toHaveBeenCalledTimes(1);
  });

  // Restaurante novo nasce no modo Comanda e sem comandas (revisão 2026-12-04): sem elas, nenhum
  // pedido entra. O casco avisa, na mesma consulta, o gerente e quem lança pedido (validação B1.6).
  it("o casco avisa gerente e garçom no modo Comanda sem nenhuma comanda; com uma comanda ou no modo mesa, não", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Cantina");
    const waiter = await addMember(env, m, ["WAITER"], "Garçom");
    const version = async () => unwrap(await getTabMode(env.deps, m)).version;
    expect("noCards" in unwrap(await getShellInfo(env.deps, m))).toBe(false);
    unwrap(await setTabMode(env.deps, m, { mode: "CARD", version: await version() }));
    const tenant = vi.spyOn(env.deps, "tenant");
    expect(unwrap(await getShellInfo(env.deps, m))).toMatchObject({ tabMode: "CARD", noCards: true });
    expect(tenant).toHaveBeenCalledTimes(1);
    expect(unwrap(await getShellInfo(env.deps, waiter))).toMatchObject({ noCards: true });
    unwrap(await createCards(env.deps, m, { from: 1, to: 1 }));
    expect("noCards" in unwrap(await getShellInfo(env.deps, m))).toBe(false);
    expect("noCards" in unwrap(await getShellInfo(env.deps, waiter))).toBe(false);
  });

  it("a troca atualiza sozinhas as telas do Lançar pedido e do Caixa; cozinha e garçom não mudam", async () => {
    const env = testEnv();
    const b = await scenario(env);
    const stamps = async () => ({
      lancar: unwrap(await screenStamp(env.deps, b.waiter, "lancar")),
      caixa: unwrap(await screenStamp(env.deps, b.cashier, "caixa")),
      cozinha: unwrap(await screenStamp(env.deps, b.chef, "cozinha")),
      garcom: unwrap(await screenStamp(env.deps, b.waiter, "garcom")),
    });
    const before = await stamps();
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version: await b.version() }));
    const after = await stamps();
    expect(after.lancar).not.toBe(before.lancar);
    expect(after.caixa).not.toBe(before.caixa);
    expect(after.cozinha).toBe(before.cozinha);
    expect(after.garcom).toBe(before.garcom);
  });

  it("a troca de um restaurante não muda o modo nem encerra os acessos de outro", async () => {
    const env = testEnv();
    const a = await scenario(env);
    const b = await scenario(env);
    unwrap(await setTabMode(env.deps, a.m, { mode: "CARD", version: await a.version() }));
    expect(await modeOf(a.m.restaurantId)).toBe("CARD");
    expect(await modeOf(b.m.restaurantId)).toBe("TABLE");
    expect(unwrap(await getTabMode(env.deps, b.m)).mode).toBe("TABLE");
    expect(await accessOf(env, a.s.cookie)).toMatchObject({ end_reason: "MODE_CHANGED" });
    expect(await accessOf(env, b.s.cookie)).toMatchObject({ ended_at: null, end_reason: null });
    expect(code(await submitOrder(env.deps, b.s.cookie, b.order()))).toBe("OK");
  });
});
