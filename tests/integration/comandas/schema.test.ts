import { describe, it, expect } from "vitest";
import type { PoolClient } from "pg";
import { sql } from "drizzle-orm";
import { newRestaurant, ownerTestDb, testDb, testEnv } from "../harness";
import { withTenantTx } from "../../../src/infra/db/db";

/**
 * Regras do banco da comanda individual (specs/021-comanda-individual/data-model.md): comanda,
 * modo de conta, conta da mesa ou da comanda, pedido e acesso com comanda. Roda como dono, numa
 * transação desfeita.
 */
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

const NOW = "2026-12-03T20:00:00Z";
const IN20 = "2026-12-03T20:20:00Z";
const ID = (n: number) => `0193a021-0000-7000-8000-${String(n).padStart(12, "0")}`;

const table = (c: PoolClient, id: string, restaurantId: string, name: string) =>
  c.query(
    `insert into dining_tables (id, restaurant_id, created_at, updated_at, name, name_normalized, qr_token, qr_rotated_at)
     values ($1, $2, $3, $3, $4, $4, $5, $3)`,
    [id, restaurantId, NOW, name, `qr-${id}`],
  );

const card = `insert into tab_cards (id, restaurant_id, created_at, updated_at, number, qr_token, qr_rotated_at)
  values ($1, $2, $3, $3, $4, $5, $3)`;
const addCard = (c: PoolClient, id: string, restaurantId: string, number: number) =>
  c.query(card, [id, restaurantId, NOW, number, `code-${id}`]);

const tab = `insert into table_tabs (id, restaurant_id, created_at, updated_at, table_id, card_id, opened_at)
  values ($1, $2, $3, $3, $4, $5, $3)`;

const access = `insert into menu_accesses (id, restaurant_id, created_at, table_id, card_id, token_hash, opened_at,
    expires_at, kind)
  values ($1, $2, $3, $4, $5, 'h-' || $8, $3, $6, $7)`;

const order = `insert into orders (id, restaurant_id, created_at, table_id, card_id, menu_access_id, client_request_id,
    business_day, number, status, total, submitted_at, status_changed_at, tab_id, source, placed_by)
  values ($1, $2, $3, $4, $5, $6, $1, '2026-12-03', $7, 'RECEIVED', 30, $3, $3, $8, $9, $10)`;

describe("banco da comanda individual (spec 021, data-model.md)", () => {
  it("comanda: número de 1 a 9999, único no restaurante e não entre restaurantes; código único", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    const other = await newRestaurant(env, "TABLE", "Outro Restaurante");
    await inTx(async (c) => {
      const add = (id: number, restaurantId: string, number: number, code = `code-${id}`) =>
        fails(c, card, [ID(id), restaurantId, NOW, number, code]);
      expect(await add(1, r.restaurantId, 45)).toBe("OK");
      expect(await add(2, r.restaurantId, 9999)).toBe("OK");
      expect(await add(3, r.restaurantId, 0)).toBe("tab_cards_number_range");
      expect(await add(4, r.restaurantId, 10000)).toBe("tab_cards_number_range");
      expect(await add(5, r.restaurantId, 45)).toBe("tab_cards_number");
      expect(await add(6, other.restaurantId, 45)).toBe("OK");
      expect(await add(7, other.restaurantId, 46, "code-1")).toBe("tab_cards_qr_token");
      const row = (await c.query("select active, version from tab_cards where id = $1", [ID(1)])).rows[0];
      expect(row).toEqual({ active: true, version: 1 });
    });
  });

  it("comanda não é apagada e não troca de número nem de restaurante; código e situação mudam", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    const other = await newRestaurant(env, "TABLE", "Outro Restaurante");
    await inTx(async (c) => {
      await addCard(c, ID(1), r.restaurantId, 45);
      for (const set of [
        "number = 46",
        `restaurant_id = '${other.restaurantId}'`,
        `id = '${ID(9)}'`,
        "created_at = now()",
      ])
        expect(await fails(c, `update tab_cards set ${set} where id = $1`, [ID(1)])).toMatch(/APPEND_ONLY/);
      expect(await fails(c, "delete from tab_cards where id = $1", [ID(1)])).toMatch(/APPEND_ONLY/);
      expect(
        await fails(
          c,
          "update tab_cards set qr_token = 'novo', qr_rotated_at = $2, active = false, version = 2 where id = $1",
          [ID(1), IN20],
        ),
      ).toBe("OK");
    });
  });

  it("modo de conta do restaurante: Comanda por padrão (revisão de 2026-12-04)", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await inTx(async (c) => {
      expect(
        (
          await c.query(
            "select column_default from information_schema.columns where table_name = 'restaurants' and column_name = 'tab_mode'",
          )
        ).rows[0],
      ).toEqual({ column_default: "'CARD'::tab_mode" });
      expect(
        await fails(c, "update restaurants set tab_mode = 'TABLE' where id = $1", [r.restaurantId]),
      ).toBe("OK");
      expect(await fails(c, "update restaurants set tab_mode = 'X' where id = $1", [r.restaurantId])).toMatch(
        /invalid input value for enum tab_mode/,
      );
    });
  });

  it("conta da mesa ou da comanda, nunca dos dois; uma aberta por mesa e uma por comanda", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await inTx(async (c) => {
      await table(c, ID(1), r.restaurantId, "12");
      await addCard(c, ID(2), r.restaurantId, 45);
      await addCard(c, ID(3), r.restaurantId, 46);
      const open = (id: number, tableId: string | null, cardId: string | null) =>
        fails(c, tab, [ID(id), r.restaurantId, NOW, tableId, cardId]);
      expect(await open(10, null, null)).toBe("table_tabs_one_owner");
      expect(await open(11, ID(1), ID(2))).toBe("table_tabs_one_owner");
      expect(await open(12, ID(1), null)).toBe("OK");
      expect(await open(13, ID(1), null)).toBe("table_tabs_one_open");
      expect(await open(14, null, ID(2))).toBe("OK");
      expect(await open(15, null, ID(2))).toBe("table_tabs_one_open_card");
      expect(await open(16, null, ID(3))).toBe("OK");
      await c.query(
        `update table_tabs set status = 'CLOSED', closed_at = $2, closed_by = $3, closed_day = '2026-12-03',
           subtotal = 0, service_charge = 0, total = 0 where id = $1`,
        [ID(14), NOW, r.userId],
      );
      expect(await open(15, null, ID(2))).toBe("OK");
      expect(await fails(c, "update table_tabs set card_id = $2 where id = $1", [ID(16), ID(2)])).toMatch(
        /APPEND_ONLY/,
      );
      expect(
        await fails(c, "update table_tabs set card_id = null, table_id = $2 where id = $1", [ID(16), ID(1)]),
      ).toMatch(/APPEND_ONLY/);
    });
  });

  it("pedido: na mesa, ou só na comanda quando vem do celular; a comanda nunca muda", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await inTx(async (c) => {
      await table(c, ID(1), r.restaurantId, "12");
      await addCard(c, ID(2), r.restaurantId, 45);
      await addCard(c, ID(3), r.restaurantId, 46);
      await c.query(tab, [ID(10), r.restaurantId, NOW, null, ID(2)]);
      await c.query(access, [ID(20), r.restaurantId, NOW, null, ID(2), IN20, "QR", "20"]);
      await c.query(access, [ID(21), r.restaurantId, NOW, ID(1), null, null, "TABLET", "21"]);
      const place = (
        id: number,
        tableId: string | null,
        cardId: string | null,
        accessId: string | null,
        source: string,
      ) =>
        fails(c, order, [
          ID(id),
          r.restaurantId,
          NOW,
          tableId,
          cardId,
          accessId,
          id,
          ID(10),
          source,
          source === "STAFF" ? r.userId : null,
        ]);
      expect(await place(30, ID(1), ID(2), null, "STAFF")).toBe("OK");
      expect(await place(31, ID(1), ID(2), ID(21), "TABLET")).toBe("OK");
      expect(await place(32, null, ID(2), ID(20), "QR")).toBe("OK");
      expect(await place(33, null, ID(2), null, "STAFF")).toBe("orders_owner_shape");
      expect(await place(34, null, ID(2), ID(21), "TABLET")).toBe("orders_owner_shape");
      expect(await place(35, null, null, ID(20), "QR")).toBe("orders_owner_shape");
      expect(await fails(c, "update orders set card_id = $2 where id = $1", [ID(30), ID(3)])).toMatch(
        /APPEND_ONLY/,
      );
      expect(await fails(c, "update orders set card_id = null where id = $1", [ID(30)])).toMatch(
        /APPEND_ONLY/,
      );
      expect(
        await fails(c, "update orders set status = 'PREPARING', version = 2 where id = $1", [ID(30)]),
      ).toBe("OK");
    });
  });

  it("acesso pelo QR code: da mesa ou da comanda; o tablet só da mesa; a comanda nunca muda", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await inTx(async (c) => {
      await table(c, ID(1), r.restaurantId, "12");
      await addCard(c, ID(2), r.restaurantId, 45);
      await addCard(c, ID(3), r.restaurantId, 46);
      const open = (id: number, tableId: string | null, cardId: string | null, kind: "QR" | "TABLET") =>
        fails(c, access, [
          ID(id),
          r.restaurantId,
          NOW,
          tableId,
          cardId,
          kind === "QR" ? IN20 : null,
          kind,
          `${id}`,
        ]);
      expect(await open(10, ID(1), null, "QR")).toBe("OK");
      expect(await open(11, null, ID(2), "QR")).toBe("OK");
      expect(await open(12, ID(1), ID(2), "QR")).toBe("menu_accesses_owner");
      expect(await open(13, null, null, "QR")).toBe("menu_accesses_owner");
      expect(await open(14, ID(1), ID(2), "TABLET")).toBe("menu_accesses_owner");
      expect(await open(15, null, ID(2), "TABLET")).toBe("menu_accesses_owner");
      expect(await open(16, ID(1), null, "TABLET")).toBe("OK");
      expect(await fails(c, "update menu_accesses set card_id = $2 where id = $1", [ID(11), ID(3)])).toMatch(
        /APPEND_ONLY/,
      );
      for (const reason of ["MODE_CHANGED", "CARD_ROTATED", "TAB_CLOSED"])
        expect(
          await fails(
            c,
            "update menu_accesses set ended_at = $2, end_reason = $3 where id = $1 and ended_at is null",
            [ID(11), NOW, reason],
          ),
          reason,
        ).toBe("OK");
      expect((await c.query("select end_reason from menu_accesses where id = $1", [ID(11)])).rows[0]).toEqual(
        {
          end_reason: "MODE_CHANGED",
        },
      );
    });
  });

  it("comanda de outro restaurante: conta, acesso e pedido recusados (validação da 021, achado 4)", async () => {
    // A chave estrangeira não passa pelo RLS: só com o restaurante nela o banco recusa a comanda alheia.
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    const other = await newRestaurant(env, "TABLE", "Outro Restaurante");
    await inTx(async (c) => {
      await addCard(c, ID(1), other.restaurantId, 45);
      await addCard(c, ID(2), r.restaurantId, 46);
      await c.query(tab, [ID(10), r.restaurantId, NOW, null, ID(2)]);
      await c.query(access, [ID(20), r.restaurantId, NOW, null, ID(2), IN20, "QR", "20"]);
      const place = (id: number, cardId: string) =>
        fails(c, order, [ID(id), r.restaurantId, NOW, null, cardId, ID(20), id, ID(10), "QR", null]);

      expect(await fails(c, tab, [ID(11), r.restaurantId, NOW, null, ID(1)])).toBe("table_tabs_card_fk");
      expect(await fails(c, access, [ID(21), r.restaurantId, NOW, null, ID(1), IN20, "QR", "21"])).toBe(
        "menu_accesses_card_fk",
      );
      expect(await place(30, ID(1))).toBe("orders_card_fk");
      expect(await place(31, ID(2))).toBe("OK");
    });
  });

  it("as linhas do jeito de antes da 021 continuam valendo: mesa sem comanda", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await inTx(async (c) => {
      await table(c, ID(1), r.restaurantId, "12");
      await c.query(
        `insert into table_tabs (id, restaurant_id, created_at, updated_at, table_id, opened_at)
         values ($1, $2, $3, $3, $4, $3)`,
        [ID(10), r.restaurantId, NOW, ID(1)],
      );
      await c.query(
        `insert into menu_accesses (id, restaurant_id, created_at, table_id, token_hash, opened_at, expires_at)
         values ($1, $2, $3, $4, 'h', $3, $5)`,
        [ID(20), r.restaurantId, NOW, ID(1), IN20],
      );
      expect(
        await fails(
          c,
          `insert into orders (id, restaurant_id, created_at, table_id, menu_access_id, client_request_id, business_day,
             number, status, total, submitted_at, status_changed_at, tab_id)
           values ($1, $2, $3, $4, $5, $1, '2026-12-03', 1, 'RECEIVED', 30, $3, $3, $6)`,
          [ID(30), r.restaurantId, NOW, ID(1), ID(20), ID(10)],
        ),
      ).toBe("OK");
      const rows = await c.query(
        `select (select card_id from table_tabs where id = $1) as tab_card,
                (select card_id from menu_accesses where id = $2) as access_card,
                (select card_id from orders where id = $3) as order_card`,
        [ID(10), ID(20), ID(30)],
      );
      expect(rows.rows[0]).toEqual({ tab_card: null, access_card: null, order_card: null });
    });
  });

  it("rota pública: a comanda pelo código do QR code, só restaurante, comanda e situação", async () => {
    const env = testEnv();
    const r = await newRestaurant(env, "TABLE");
    await ownerTestDb().$client.query(card, [ID(1), r.restaurantId, NOW, 45, "codigo-da-045"]);
    const lookup = (token: string) =>
      testDb()
        .$client.query("select * from app_tab_card_by_qr_token($1)", [token])
        .then((x) => x.rows);
    expect(await lookup("codigo-da-045")).toEqual([
      { restaurant_id: r.restaurantId, card_id: ID(1), active: true },
    ]);
    expect(await lookup("nada")).toEqual([]);
  });

  it("a aplicação lê, cria e muda a comanda do próprio restaurante, mas não apaga", async () => {
    const env = testEnv();
    const a = await newRestaurant(env, "TABLE", "Restaurante A");
    const b = await newRestaurant(env, "TABLE", "Restaurante B");
    await ownerTestDb().$client.query(card, [ID(1), b.restaurantId, NOW, 45, "codigo-b"]);
    const inA = <T>(fn: Parameters<typeof withTenantTx<T>>[2]) => withTenantTx(testDb(), a.restaurantId, fn);
    expect(
      await inA((tx) => tx.execute(sql`select count(*)::int as n from tab_cards`).then((x) => x.rows[0])),
    ).toEqual({
      n: 0,
    });
    await inA((tx) =>
      tx.execute(sql`insert into tab_cards (id, restaurant_id, created_at, updated_at, number, qr_token, qr_rotated_at)
        values (${ID(2)}, ${a.restaurantId}, now(), now(), 45, 'codigo-a', now())`),
    );
    expect(
      await inA((tx) =>
        tx.execute(sql`update tab_cards set active = false where number = 45`).then((x) => x.rowCount),
      ),
    ).toBe(1);
    const deleted = await inA((tx) => tx.execute(sql`delete from tab_cards where id = ${ID(2)}`)).catch(
      (e: Error) => e,
    );
    expect(String((deleted as Error).cause)).toMatch(/permission denied/);
  });
});
