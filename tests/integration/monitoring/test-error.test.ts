import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { MonitoringTestError } from "../../../src/application/monitoring/report";
import { triggerTestError } from "../../../src/application/monitoring/test-error";

/** Erro de teste do gerente (spec 027, US5). */
describe("triggerTestError", () => {
  it("o gerente recebe um erro de verdade, para passar pelo mesmo caminho de um erro real", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    await expect(triggerTestError(env.deps, m)).rejects.toBeInstanceOf(MonitoringTestError);
  });

  it("outro papel recebe FORBIDDEN e a tentativa vai para a auditoria", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const cashier = await addMember(env, m, ["CASHIER", "WAITER", "CHEF"]);
    const r = await triggerTestError(env.deps, cashier);
    expect(r).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    const audit = await ownerTestDb().execute(
      sql`select action, entity, changes from audit_log where restaurant_id = ${m.restaurantId} and action = 'DENIED'`,
    );
    expect(audit.rows).toEqual([
      { action: "DENIED", entity: "monitoring", changes: { action: "monitoring.test_error" } },
    ]);
  });
});
