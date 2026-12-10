import { describe, expect, it } from "vitest";
import type { PoolClient } from "pg";
import { newRestaurant, testDb, testEnv } from "../harness";
import { tableWithQr, unwrap } from "../ordering/fixtures";
import { db } from "../comandas/fixtures";
import { createCards } from "../../../src/application/ordering/tab-cards";

/**
 * Validações B1.1 e B1.2 da comanda (docs/validacao/021-comanda-main-3eec604.md, script original
 * `b1-ataque.sql`): conectado com o papel da aplicação e com o restaurante A na sessão, quem sabe o id
 * da Comanda 045 do restaurante B tenta usá-la numa conta, num acesso e num pedido de A. A chave
 * estrangeira com o restaurante recusa os três; o RLS esconde e protege as comandas de B.
 */

/** Roda `fn` com o papel da aplicação (sujeito ao RLS), na transação de `restaurantId`, desfeita no fim. */
async function asApp<T>(restaurantId: string, fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await testDb().$client.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.restaurant_id', $1, true)", [restaurantId]);
    return await fn(c);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

/** "OK", o nome da regra que recusou, ou a mensagem do banco; desfaz só o comando. */
async function attempt(c: PoolClient, text: string, params: unknown[] = []) {
  await c.query("savepoint s");
  try {
    const r = await c.query(text, params);
    await c.query("release savepoint s");
    return r.rowCount === 0 ? "0 linhas" : "OK";
  } catch (e) {
    await c.query("rollback to savepoint s");
    const pg = e as { constraint?: string; message: string };
    return pg.constraint ?? pg.message;
  }
}

const tab = `insert into table_tabs (id, restaurant_id, created_at, updated_at, table_id, card_id, status, opened_at, service_rate)
  values (gen_random_uuid(), $1, now(), now(), null, $2, 'OPEN', now(), 10) returning id`;
const access = `insert into menu_accesses (id, restaurant_id, created_at, table_id, card_id, token_hash, opened_at, expires_at, kind)
  values (gen_random_uuid(), $1, now(), null, $2, md5(random()::text), now(), now() + interval '20 min', 'QR') returning id`;
const order = `insert into orders (id, restaurant_id, created_at, table_id, card_id, client_request_id, business_day, number,
    status, total, submitted_at, status_changed_at, tab_id, source, placed_by, menu_access_id)
  values (gen_random_uuid(), $1, now(), $2, $3, gen_random_uuid(), current_date, $8, 'RECEIVED', 10, now(), now(), $4, $5, $6, $7)`;

async function scenario() {
  const env = testEnv();
  const a = await newRestaurant(env, "CARD", "Restaurante A");
  const b = await newRestaurant(env, "CARD", "Restaurante B");
  unwrap(await createCards(env.deps, a, { from: 45, to: 47 }));
  unwrap(await createCards(env.deps, b, { from: 45, to: 45 }));
  const card = async (restaurantId: string, n: number) =>
    (await db().query("select id from tab_cards where restaurant_id = $1 and number = $2", [restaurantId, n]))
      .rows[0].id as string;
  const table = await tableWithQr(env, a, "12");
  return { a, b, ours: await card(a.restaurantId, 46), theirs: await card(b.restaurantId, 45), table };
}

describe("comanda de outro restaurante pelo papel da aplicação (validações B1.1 e B1.2)", () => {
  it("conta, acesso e pedido de A com a comanda de B: recusados pela chave estrangeira; com a de A, aceitos", async () => {
    const { a, ours, theirs, table } = await scenario();
    await asApp(a.restaurantId, async (c) => {
      expect(await attempt(c, tab, [a.restaurantId, theirs])).toBe("table_tabs_card_fk");
      expect(await attempt(c, access, [a.restaurantId, theirs])).toBe("menu_accesses_card_fk");

      // O pedido leva conta e acesso válidos de A; só a comanda é de B. Do celular (sem mesa) e do garçom.
      const ownTab = (await c.query(tab, [a.restaurantId, ours])).rows[0].id as string;
      const ownAccess = (await c.query(access, [a.restaurantId, ours])).rows[0].id as string;
      const qr = (card: string) => [a.restaurantId, null, card, ownTab, "QR", null, ownAccess, 9001];
      const staff = (card: string) => [
        a.restaurantId,
        table.tableId,
        card,
        ownTab,
        "STAFF",
        a.userId,
        null,
        9002,
      ];
      expect(await attempt(c, order, qr(theirs))).toBe("orders_card_fk");
      expect(await attempt(c, order, staff(theirs))).toBe("orders_card_fk");

      // Controle: os mesmos pedidos com a comanda de A passam.
      expect(await attempt(c, order, qr(ours))).toBe("OK");
      expect(await attempt(c, order, staff(ours))).toBe("OK");
    });
    const leftovers = await db().query("select count(*)::int as n from orders where number > 9000");
    expect(leftovers.rows[0].n).toBe(0);
  });

  it("A não vê, não muda e não cria comanda de B; não troca a sua de restaurante", async () => {
    const { a, b, theirs } = await scenario();
    await asApp(a.restaurantId, async (c) => {
      const seen = await c.query(
        "select count(*)::int as total, count(*) filter (where restaurant_id = $1)::int as theirs from tab_cards",
        [b.restaurantId],
      );
      expect(seen.rows[0]).toEqual({ total: 3, theirs: 0 });
      expect(await attempt(c, "update tab_cards set active = false where id = $1", [theirs])).toBe(
        "0 linhas",
      );
      expect(
        await attempt(c, "update tab_cards set active = false where restaurant_id = $1", [b.restaurantId]),
      ).toBe("0 linhas");
      expect(
        await attempt(
          c,
          `insert into tab_cards (id, restaurant_id, created_at, updated_at, number, qr_token, qr_rotated_at)
            values (gen_random_uuid(), $1, now(), now(), 777, md5(random()::text), now())`,
          [b.restaurantId],
        ),
      ).toMatch(/row-level security/);
      expect(
        await attempt(c, "update tab_cards set restaurant_id = $1 where number = 47", [b.restaurantId]),
      ).not.toBe("OK");
    });
    const active = await db().query("select active from tab_cards where id = $1", [theirs]);
    expect(active.rows[0].active).toBe(true);
  });
});
