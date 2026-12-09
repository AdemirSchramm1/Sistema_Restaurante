import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { ownerTestDb, testEnv } from "../harness";
import { billingScenario } from "./fixtures";

/** Regras do banco da spec 024 (specs/024-desconto-cortesia/data-model.md). Como dono, numa transação desfeita. */
async function inTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await ownerTestDb().$client.connect();
  try {
    await c.query("begin");
    return await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

async function fails(c: PoolClient, q: string, params: unknown[] = []): Promise<string> {
  await c.query("savepoint s");
  try {
    await c.query(q, params);
    await c.query("release savepoint s");
    return "OK";
  } catch (e) {
    await c.query("rollback to savepoint s");
    const pg = e as { constraint?: string; message: string };
    return pg.constraint ?? pg.message;
  }
}

const ID = (n: number) => `0193b024-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** Mesa 12 com 2 X-Burger e 1 Suco num pedido só; devolve a conta, a linha do Suco e quem é o gerente. */
async function scenario() {
  const env = testEnv();
  const b = await billingScenario(env);
  await b.s.place([b.s.burger(2), b.s.juice()]);
  const tabId = await b.tabId();
  const line = await ownerTestDb().$client.query(
    `select l.id from order_lines l join orders o on o.id = l.order_id where o.tab_id = $1 order by l.position desc limit 1`,
    [tabId],
  );
  return { b, tabId, lineId: line.rows[0].id as string, restaurantId: b.m.restaurantId, userId: b.m.userId };
}

const courtesy = `insert into tab_courtesies (id, restaurant_id, created_at, created_by, tab_id, order_line_id, quantity, reason)
  values ($1, $2, now(), $3, $4, $5, $6, $7)`;

describe("banco do desconto e da cortesia (spec 024, data-model.md)", () => {
  it("cortesia: quantidade de 1 a 20, motivo de 1 a 140 letras, quem deu", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const base = [s.restaurantId, s.userId, s.tabId, s.lineId];
      expect(await fails(c, courtesy, [ID(1), ...base, 0, "Demora"])).toBe("tab_courtesies_quantity");
      expect(await fails(c, courtesy, [ID(2), ...base, 21, "Demora"])).toBe("tab_courtesies_quantity");
      expect(await fails(c, courtesy, [ID(3), ...base, 1, ""])).toBe("tab_courtesies_reason");
      expect(await fails(c, courtesy, [ID(4), ...base, 1, "x".repeat(141)])).toBe("tab_courtesies_reason");
      expect(await fails(c, courtesy, [ID(5), s.restaurantId, null, s.tabId, s.lineId, 1, "Demora"])).toBe(
        "tab_courtesies_by",
      );
      expect(await fails(c, courtesy, [ID(6), ...base, 1, "Demora"])).toBe("OK");
    });
  });

  it("uma cortesia ativa por linha; tirada libera a linha; tirar grava quem e quando, juntos", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const base = [s.restaurantId, s.userId, s.tabId, s.lineId];
      expect(await fails(c, courtesy, [ID(10), ...base, 1, "Demora"])).toBe("OK");
      expect(await fails(c, courtesy, [ID(11), ...base, 1, "Outra"])).toBe("tab_courtesies_one_active");
      expect(await fails(c, "update tab_courtesies set removed_at = now()")).toBe("tab_courtesies_removed");
      expect(
        await fails(c, "update tab_courtesies set removed_at = now(), removed_by = $1", [s.userId]),
      ).toBe("OK");
      expect(await fails(c, courtesy, [ID(12), ...base, 1, "Outra"])).toBe("OK");
    });
  });

  it("cortesia pede linha e conta que existem", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const r = await fails(c, courtesy, [ID(20), s.restaurantId, s.userId, s.tabId, ID(99), 1, "x"]);
      expect(r).toMatch(/order_line/);
    });
  });

  it("app_user lê, insere e só marca a cortesia como tirada; não apaga", async () => {
    const s = await scenario();
    const grants = await ownerTestDb().$client.query(
      `select privilege_type, column_name from information_schema.column_privileges
        where table_name = 'tab_courtesies' and grantee = 'app_user' and privilege_type = 'UPDATE'
        order by column_name`,
    );
    expect(grants.rows.map((r) => r.column_name)).toEqual(["removed_at", "removed_by"]);
    const table = await ownerTestDb().$client.query(
      `select privilege_type from information_schema.table_privileges
        where table_name = 'tab_courtesies' and grantee = 'app_user' order by privilege_type`,
    );
    expect(table.rows.map((r) => r.privilege_type)).toEqual(["INSERT", "SELECT"]);
    expect(s.tabId).toBeTruthy();
  });

  it("desconto da conta: tipo, valor e motivo juntos; valor > 0; % até 100; motivo de 1 a 140", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const set = (kind: string | null, value: number | null, reason: string | null) =>
        fails(
          c,
          "update table_tabs set discount_kind = $1, discount_value = $2, discount_reason = $3 where id = $4",
          [kind, value, reason, s.tabId],
        );
      expect(await set("AMOUNT", 5, null)).toBe("table_tabs_discount");
      expect(await set(null, 5, "x")).toBe("table_tabs_discount");
      expect(await set("AMOUNT", 0, "Cliente da casa")).toBe("table_tabs_discount_value");
      expect(await set("PERCENT", 100.01, "Cliente da casa")).toBe("table_tabs_discount_value");
      expect(await set("PERCENT", 10, "x".repeat(141))).toBe("table_tabs_discount_reason");
      expect(await set("AMOUNT", 1000, "Cliente da casa")).toBe("OK");
      expect(await set("PERCENT", 100, "Cliente da casa")).toBe("OK");
      expect(await set(null, null, null)).toBe("OK");
    });
  });

  it("retrato da conta fechada: total = subtotal − cortesias − desconto + serviço; nada negativo", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const close = (subtotal: number, courtesy: number, discount: number, service: number, total: number) =>
        fails(
          c,
          `update table_tabs set status = 'CLOSED', closed_at = now(), closed_by = $1, closed_day = '2026-11-11',
             subtotal = $2, courtesy = $3, discount = $4, service_charge = $5, total = $6 where id = $7`,
          [s.userId, subtotal, courtesy, discount, service, total, s.tabId],
        );
      expect(await close(68, 6, 0, 6.2, 74.2)).toBe("table_tabs_total");
      expect(await close(68, -1, 0, 6.9, 75.9)).toBe("table_tabs_reductions");
      expect(await close(68, 6, 6.2, 5.58, 61.38)).toBe("OK");
    });
  });

  it("conta aberta e conta antiga ficam com desconto e cortesia zero", async () => {
    const s = await scenario();
    const r = await ownerTestDb().$client.query("select discount, courtesy from table_tabs where id = $1", [
      s.tabId,
    ]);
    expect(r.rows[0]).toEqual({ discount: "0.00", courtesy: "0.00" });
  });

  it("limite do caixa: de 0 a 100, restaurante começa com 10%", async () => {
    const s = await scenario();
    const fresh = await ownerTestDb().$client.query(
      "select cashier_discount_limit from restaurants where id = $1",
      [s.restaurantId],
    );
    expect(fresh.rows[0].cashier_discount_limit).toBe("10.00");
    await inTx(async (c) => {
      const set = (v: number | null) =>
        fails(c, "update restaurants set cashier_discount_limit = $1 where id = $2", [v, s.restaurantId]);
      expect(await set(100.01)).toBe("restaurants_cashier_discount_limit");
      expect(await set(-1)).toBe("restaurants_cashier_discount_limit");
      expect(await set(null)).toMatch(/null/);
      expect(await set(0)).toBe("OK");
      expect(await set(100)).toBe("OK");
    });
  });

  it("histórico: dar cortesia e dar desconto pedem motivo; tirar não", async () => {
    const s = await scenario();
    await inTx(async (c) => {
      const q = `insert into tab_events (id, restaurant_id, created_at, tab_id, kind, reason, user_id, at)
        values ($1, $2, now(), $3, $4, $5, $6, now())`;
      const base = [s.restaurantId, s.tabId];
      expect(await fails(c, q, [ID(30), ...base, "COURTESY_GIVEN", null, s.userId])).toBe(
        "tab_events_reason",
      );
      expect(await fails(c, q, [ID(31), ...base, "DISCOUNT_SET", null, s.userId])).toBe("tab_events_reason");
      expect(await fails(c, q, [ID(32), ...base, "COURTESY_REMOVED", "x", s.userId])).toBe(
        "tab_events_reason",
      );
      expect(await fails(c, q, [ID(33), ...base, "DISCOUNT_REMOVED", "x", s.userId])).toBe(
        "tab_events_reason",
      );
      expect(await fails(c, q, [ID(34), ...base, "COURTESY_GIVEN", "Demora", s.userId])).toBe("OK");
      expect(await fails(c, q, [ID(35), ...base, "DISCOUNT_SET", "Cliente da casa", s.userId])).toBe("OK");
      expect(await fails(c, q, [ID(36), ...base, "COURTESY_REMOVED", null, s.userId])).toBe("OK");
      expect(await fails(c, q, [ID(37), ...base, "DISCOUNT_REMOVED", null, s.userId])).toBe("OK");
      expect(await fails(c, q, [ID(38), ...base, "REOPENED", null, s.userId])).toBe("tab_events_reason");
    });
  });
});
