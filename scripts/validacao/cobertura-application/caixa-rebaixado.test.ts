import { describe, it, expect } from "vitest";
import { testEnv } from "../harness";
import { code } from "../ordering/fixtures";
import { cashScenario } from "../cash/fixtures";
import { closeCashSession, countCash, getCashClosing } from "../../../src/application/cash/closing";
import { d } from "../../../src/domain/shared/decimal";

// Medição (não vai para o repositório): o caixa que abriu o turno e perdeu o papel CASHIER.
describe("medição: caixa rebaixado", () => {
  it("Ana abre o turno, vira só garçom e não conta, não vê o fechamento e não fecha", async () => {
    const env = testEnv();
    const s = await cashScenario(env);
    const sessionId = await s.openSession();
    const demoted = { ...s.ana, roles: ["WAITER" as const] };
    expect(code(await countCash(env.deps, demoted, { sessionId, counted: d("150.00"), denominations: null }))).toBe("FORBIDDEN");
    expect(code(await getCashClosing(env.deps, demoted))).toBe("FORBIDDEN");
    expect(code(await closeCashSession(env.deps, demoted, { sessionId, kept: null, note: null }))).toBe("FORBIDDEN");
  });
});
