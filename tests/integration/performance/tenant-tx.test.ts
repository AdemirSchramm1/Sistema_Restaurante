import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import { sql } from "drizzle-orm";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "./counting";
import { ok } from "../../../src/domain/shared/result";
import { createDb, withTenantTx } from "../../../src/infra/db/db";

/**
 * Spec 020, US2 cenário 3 (research.md, H5): a transação do restaurante manda `begin` e o
 * restaurante do RLS numa ida só. Antes: `begin`, `set_config`, a leitura e `commit` = 4 idas.
 */
describe("transação do restaurante com uma ida a menos (spec 020, FR-003)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;

  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("uma leitura dentro da transação faz 3 idas (begin com o restaurante, leitura, commit)", async () => {
    const m = await newRestaurant(env);
    counting.take();
    const r = await counting.deps.tenant(m.restaurantId, async (repos) => ok(await repos.restaurants.get()));
    expect(r.ok && r.value?.id).toBe(m.restaurantId);
    expect(counting.take()).toBe(3);
  });

  it("erro no meio desfaz o que foi gravado e a conexão volta limpa para a próxima", async () => {
    const m = await newRestaurant(env);
    const audits = async () =>
      (
        await ownerTestDb().$client.query(
          "select count(*)::int as n from audit_log where entity = 'teste-020'",
        )
      ).rows[0].n as number;
    await expect(
      counting.deps.tenant(m.restaurantId, async (repos) => {
        await repos.audit.record({
          entity: "teste-020",
          entityId: null,
          action: "CREATE",
          changes: {},
          userId: m.userId,
          origin: m.origin,
        });
        throw new Error("falhou no meio");
      }),
    ).rejects.toThrow(/falhou no meio/);
    expect(await audits()).toBe(0);
    const again = await counting.deps.tenant(m.restaurantId, async (repos) =>
      ok(await repos.restaurants.get()),
    );
    expect(again.ok && again.value?.id).toBe(m.restaurantId);
  });

  it("id de restaurante que não é UUID é recusado antes de ir ao banco", async () => {
    await expect(counting.deps.tenant("x'); drop table orders; --", async () => ok(null))).rejects.toThrow();
  });

  it("conexão derrubada no meio da transação: a ação falha, o processo não recebe erro solto e o pool segue (validação 020, A2.3)", async () => {
    const m = await newRestaurant(env);
    // Pool de uma conexão: a próxima transação só funciona se a quebrada saiu do pool.
    const db = createDb(inject("appUrl"), 1);
    const loose: unknown[] = [];
    const onLoose = (e: unknown) => loose.push(e);
    process.on("uncaughtException", onLoose);
    try {
      const pid = (
        await withTenantTx(db, m.restaurantId, (tx) =>
          tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`),
        )
      ).rows[0]!.pid;
      await expect(
        withTenantTx(db, m.restaurantId, async (tx) => {
          await ownerTestDb().execute(sql`select pg_terminate_backend(${pid})`);
          // O fn ainda trabalha fora do banco quando a conexão cai: o erro chega pelo evento.
          await new Promise((r) => setTimeout(r, 200));
          return tx.execute(sql`select 1`);
        }),
      ).rejects.toThrow();
      await new Promise((r) => setTimeout(r, 100));
      expect(loose).toEqual([]);
      const again = await withTenantTx(db, m.restaurantId, (tx) =>
        tx.execute<{ r: string }>(sql`select current_setting('app.restaurant_id') as r`),
      );
      expect(again.rows[0]!.r).toBe(m.restaurantId);
      expect(db.$client.totalCount).toBe(1);
    } finally {
      process.off("uncaughtException", onLoose);
      await db.$client.end();
    }
  });
});
