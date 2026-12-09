import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { newRestaurant, testDb, testEnv } from "./harness";
import { withTenantTx } from "../../src/infra/db/db";
import { isUniqueViolation, withSavepoint } from "../../src/infra/db/repositories/util";

/** `withSavepoint` (spec 026): a falha dentro do savepoint não estraga a transação de fora. */
describe("withSavepoint", () => {
  it("erro dentro do savepoint sobe, é desfeito sozinho e a transação continua gravando", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Antes");
    const caught = await withTenantTx(testDb(), m.restaurantId, async (tx) => {
      const e = await withSavepoint(tx, async () => {
        await tx.execute(sql`update restaurants set name = 'No savepoint' where id = ${m.restaurantId}`);
        await tx.execute(sql`insert into restaurants select * from restaurants where id = ${m.restaurantId}`);
      }).catch((x: unknown) => x);
      await tx.execute(sql`update restaurants set name = 'Depois' where id = ${m.restaurantId}`);
      return e;
    });
    expect(isUniqueViolation(caught)).toBe(true);
    const r = await withTenantTx(testDb(), m.restaurantId, (tx) =>
      tx.execute(sql`select name from restaurants where id = ${m.restaurantId}`),
    );
    expect(r.rows).toEqual([{ name: "Depois" }]);
  });

  it("sem erro, devolve o resultado e mantém o que gravou", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Antes");
    const v = await withTenantTx(testDb(), m.restaurantId, (tx) =>
      withSavepoint(tx, async () => {
        await tx.execute(sql`update restaurants set name = 'Dentro' where id = ${m.restaurantId}`);
        return 42;
      }),
    );
    expect(v).toBe(42);
    const r = await withTenantTx(testDb(), m.restaurantId, (tx) =>
      tx.execute(sql`select name from restaurants where id = ${m.restaurantId}`),
    );
    expect(r.rows).toEqual([{ name: "Dentro" }]);
  });
});
