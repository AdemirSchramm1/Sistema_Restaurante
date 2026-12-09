import { describe, expect, it } from "vitest";
import { addMember, testEnv } from "../harness";
import { code, unwrap } from "../ordering/fixtures";
import { db } from "../comandas/fixtures";
import { cardModeScenario, sleep, tally } from "./fixtures";
import { getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import type { PaymentMethod } from "../../../src/domain/billing/payment";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Validação B7.2 da comanda (docs/validacao/021-comanda-main-3eec604.md): dois caixas recebem o resto
 * inteiro da mesma comanda ao mesmo tempo. Um recebe e o outro ouve que o valor passa do que falta;
 * a conta nunca recebe mais que o total.
 */

const RUNS = 20;

describe("dois caixas pagando a mesma comanda (validação B7.2)", () => {
  it(`${RUNS} corridas: um pagamento entra, o outro é PAYMENT_EXCEEDS_REMAINING; nunca paga além do total`, async () => {
    const env = testEnv();
    const seen = tally();
    const problems: string[] = [];
    for (let i = 0; i < RUNS; i++) {
      const t = await cardModeScenario(env);
      const second = await addMember(env, t.m, ["CASHIER"], "Caixa 2");
      await t.staff(45, [t.burger(), t.juice()]);
      const tabId = (await t.cardTab(45))!;
      const before = unwrap(await getTab(env.deps, t.cashier, tabId));
      const pay = (ctx: typeof t.cashier, method: PaymentMethod) =>
        addPayment(env.deps, ctx, {
          tabId,
          method,
          amount: before.remaining,
          received: null,
          clientRequestId: crypto.randomUUID(),
        });
      const [a, b] = await Promise.all([
        sleep(Math.random() * 5).then(() => pay(t.cashier, "PIX")),
        sleep(Math.random() * 5).then(() => pay(second, i % 2 ? "CREDIT_CARD" : "PIX")),
      ]);
      const outcome = [code(a), code(b)].sort().join(" + ");
      seen.add(`${code(a)} + ${code(b)}`);
      if (outcome !== "OK + PAYMENT_EXCEEDS_REMAINING") problems.push(`${i}: ${outcome}`);

      const paid = (
        await db().query(
          `select coalesce(sum(p.amount), 0)::text as s from tab_payments p
            where p.tab_id = $1 and not exists (select 1 from tab_payment_removals r where r.payment_id = p.id)`,
          [tabId],
        )
      ).rows[0].s as string;
      const after = unwrap(await getTab(env.deps, t.cashier, tabId));
      if (!d(paid).eq(before.total)) problems.push(`${i}: pago ${paid} ≠ total ${before.total.toFixed(2)}`);
      if (!after.remaining.eq(0))
        problems.push(`${i}: falta ${after.remaining.toFixed(2)} depois da corrida`);
    }
    expect(problems, `desfechos: ${seen}`).toEqual([]);
  }, 300_000);
});
