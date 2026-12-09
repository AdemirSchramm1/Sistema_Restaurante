import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import { sql } from "drizzle-orm";
import { newRestaurant, ownerTestDb, testEnv, type TestEnv } from "../harness";
import { countingEnv } from "./counting";
import { ok } from "../../../src/domain/shared/result";
import { createDb, withTenantTx, type Tx } from "../../../src/infra/db/db";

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
    const m = await newRestaurant(env, "TABLE");
    counting.take();
    const r = await counting.deps.tenant(m.restaurantId, async (repos) => ok(await repos.restaurants.get()));
    expect(r.ok && r.value?.id).toBe(m.restaurantId);
    expect(counting.take()).toBe(3);
  });

  it("erro no meio desfaz o que foi gravado e a conexão volta limpa para a próxima", async () => {
    const m = await newRestaurant(env, "TABLE");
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

  /**
   * Validação 020, A2.3 (PR #61) e a revalidação de 2026-12-07: o banco derruba a conexão
   * emprestada (reinício, tempo de transação parada). Em qualquer momento a ação recebe um erro
   * tratado, o que o fn gravou é desfeito, o processo não recebe erro solto e a próxima transação
   * usa uma conexão nova. Pool de uma conexão: a próxima só funciona se a quebrada saiu do pool.
   */
  type DropMoment = (tx: Tx, kill: () => Promise<unknown>) => Promise<unknown>;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const moments: [string, DropMoment][] = [
    [
      "no meio de uma consulta",
      (tx, kill) => Promise.all([tx.execute(sql`select pg_sleep(2)`), sleep(100).then(kill)]),
    ],
    [
      "entre duas consultas",
      async (tx, kill) => {
        await kill();
        // O fn ainda trabalha fora do banco quando a conexão cai: o erro chega pelo evento.
        await sleep(200);
        return tx.execute(sql`select 1`);
      },
    ],
    [
      "logo antes do commit",
      async (_tx, kill) => {
        await kill();
        await sleep(200);
        return "fn terminou";
      },
    ],
  ];

  it.each(moments)(
    "conexão derrubada %s: a ação falha, o gravado é desfeito, nada de erro solto e o pool segue (validação 020, A2.3)",
    async (_name, moment) => {
      const m = await newRestaurant(env, "TABLE");
      const db = createDb(inject("appUrl"), 1);
      const tag = `teste-a23-${crypto.randomUUID()}`;
      const loose: unknown[] = [];
      const onLoose = (e: unknown) => loose.push(e);
      process.on("uncaughtException", onLoose);
      process.on("unhandledRejection", onLoose);
      try {
        let pid = 0;
        const error = await withTenantTx(db, m.restaurantId, async (tx) => {
          await tx.execute(
            sql`insert into audit_log (id, restaurant_id, entity, action, changes, occurred_at, origin)
                values (gen_random_uuid(), ${m.restaurantId}, ${tag}, 'CREATE', '{}'::jsonb, now(), '{}'::jsonb)`,
          );
          pid = (await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!.pid;
          return moment(tx, () => ownerTestDb().execute(sql`select pg_terminate_backend(${pid})`));
        }).then(
          () => null,
          (e: unknown) => e,
        );
        const text = (e: unknown) => `${(e as Error)?.message} ${((e as Error)?.cause as Error)?.message}`;
        expect(text(error)).toMatch(/terminat|not queryable/i);
        await sleep(100);
        expect(loose).toEqual([]);
        const kept = await ownerTestDb().$client.query(
          "select count(*)::int as n from audit_log where entity = $1",
          [tag],
        );
        expect(kept.rows[0].n).toBe(0);
        const again = await withTenantTx(db, m.restaurantId, (tx) =>
          tx.execute<{ r: string; pid: number }>(
            sql`select current_setting('app.restaurant_id') as r, pg_backend_pid() as pid`,
          ),
        );
        expect(again.rows[0]!.r).toBe(m.restaurantId);
        expect(again.rows[0]!.pid).not.toBe(pid);
        expect(db.$client.totalCount).toBe(1);
      } finally {
        process.off("uncaughtException", onLoose);
        process.off("unhandledRejection", onLoose);
        await db.$client.end();
      }
    },
  );

  it("o ouvinte de erro da transação sai em todos os caminhos: sucesso, erro no fn, erro de SQL e queda (validação 020, A2.3)", async () => {
    const m = await newRestaurant(env, "TABLE");
    // Uma conexão só: se o ouvinte ficasse, ela juntaria um por transação.
    const db = createDb(inject("appUrl"), 1);
    const listenersWhenBorrowed = async () => {
      const client = await db.$client.connect();
      try {
        return client.listenerCount("error");
      } finally {
        client.release();
      }
    };
    const paths: ((tx: Tx) => Promise<unknown>)[] = [
      (tx) => tx.execute(sql`select 1`),
      async () => {
        throw new Error("falhou no fn");
      },
      (tx) => tx.execute(sql`select 1/0`),
      async (tx) => {
        const { pid } = (await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!;
        await ownerTestDb().execute(sql`select pg_terminate_backend(${pid})`);
        return tx.execute(sql`select 1`);
      },
    ];
    try {
      // Emprestada fora do withTenantTx, a conexão não tem ouvinte de `error` (o do pool sai).
      expect(await listenersWhenBorrowed()).toBe(0);
      for (let round = 0; round < 3; round++) {
        for (const path of paths) {
          await withTenantTx(db, m.restaurantId, path).catch(() => null);
          expect(await listenersWhenBorrowed()).toBe(0);
        }
      }
    } finally {
      await db.$client.end();
    }
  });
});
