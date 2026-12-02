import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { addMember, newRestaurant, testEnv, type TestEnv } from "../harness";
import { billingScenario } from "../billing/fixtures";
import { unwrap } from "../ordering/fixtures";
import { countingEnv } from "./counting";
import { cancelOrder, setProductSoldOut } from "../../../src/application/ordering/kitchen";
import { addPayment, removePayment } from "../../../src/application/billing/payments";
import { addCashEntry, removeCashEntry } from "../../../src/application/cash/entries";
import { screenStamp, type StampedScreen } from "../../../src/application/screen-stamp";
import { LATE_MINUTES } from "../../../src/domain/ordering/order";
import { supplyInput } from "../../builders/cash-data";
import { d } from "../../../src/domain/shared/decimal";
import type { Result } from "../../../src/domain/shared/result";

/**
 * Spec 020, US4 (FR-006): antes de buscar a tela inteira, a atualização automática pergunta "mudou
 * algo?". O carimbo de cada tela muda com o que a tela mostra, e só com isso; a pergunta é uma
 * transação com uma consulta.
 */
describe("carimbo das telas que se atualizam sozinhas (spec 020, US4)", () => {
  let env: TestEnv;
  beforeEach(() => {
    env = testEnv();
  });

  it("cozinha, garçom e Lançar mudam quando um pedido entra, muda de situação ou é cancelado", async () => {
    const b = await billingScenario(env);
    const stamps = async () => ({
      cozinha: unwrap(await screenStamp(env.deps, b.chef, "cozinha")),
      garcom: unwrap(await screenStamp(env.deps, b.waiter, "garcom")),
      lancar: unwrap(await screenStamp(env.deps, b.waiter, "lancar")),
    });
    const before = await stamps();
    expect(await stamps()).toEqual(before);

    const sent = await b.s.place([b.s.juice()]);
    const placed = await stamps();
    expect(placed.cozinha).not.toBe(before.cozinha);
    expect(placed.lancar).not.toBe(before.lancar);

    await b.advance(sent.orderId, "PREPARING");
    const preparing = await stamps();
    expect(preparing.cozinha).not.toBe(placed.cozinha);

    await b.advance(sent.orderId, "READY");
    const ready = await stamps();
    expect(ready.garcom).not.toBe(preparing.garcom);
    expect(ready.lancar).not.toBe(preparing.lancar);

    await b.advance(sent.orderId, "DELIVERED");
    const delivered = await stamps();
    expect(delivered.cozinha).not.toBe(ready.cozinha);
    expect(delivered.garcom).not.toBe(ready.garcom);

    const other = await b.s.place([b.s.juice()]);
    const second = await stamps();
    unwrap(
      await cancelOrder(env.deps, b.chef, { id: other.orderId, version: 1, reason: "OTHER", note: "teste" }),
    );
    const cancelled = await stamps();
    expect(cancelled.cozinha).not.toBe(second.cozinha);
    expect(cancelled.lancar).not.toBe(second.lancar);
  });

  it("a cozinha muda quando um pedido passa a atrasado e quando um prato esgota", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice()]);
    const fresh = unwrap(await screenStamp(env.deps, b.chef, "cozinha"));
    env.clock.advance(LATE_MINUTES * 60_000 - 1_000);
    expect(unwrap(await screenStamp(env.deps, b.chef, "cozinha"))).toBe(fresh);
    env.clock.advance(2_000);
    const late = unwrap(await screenStamp(env.deps, b.chef, "cozinha"));
    expect(late).not.toBe(fresh);

    unwrap(await setProductSoldOut(env.deps, b.chef, { recipeId: b.s.suco, soldOut: true }));
    expect(unwrap(await screenStamp(env.deps, b.chef, "cozinha"))).not.toBe(late);
  });

  it("caixa e conta mudam com pagamento, pagamento tirado, sangria ou reforço e pedido novo na conta", async () => {
    const b = await billingScenario(env);
    const sent = await b.s.place([b.s.juice()]);
    await b.deliver(sent.orderId);
    const tabId = await b.tabId();
    const stamps = async () => ({
      caixa: unwrap(await screenStamp(env.deps, b.cashier, "caixa")),
      conta: unwrap(await screenStamp(env.deps, b.cashier, "conta", tabId)),
    });
    const start = await stamps();
    expect(await stamps()).toEqual(start);

    const paid = unwrap(
      await addPayment(env.deps, b.cashier, {
        tabId,
        method: "PIX",
        amount: d("1.00"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    const afterPay = await stamps();
    expect(afterPay.caixa).not.toBe(start.caixa);
    expect(afterPay.conta).not.toBe(start.conta);

    unwrap(await removePayment(env.deps, b.cashier, { tabId, paymentId: paid.paymentId }));
    const afterRemoval = await stamps();
    expect(afterRemoval.caixa).not.toBe(afterPay.caixa);
    expect(afterRemoval.conta).not.toBe(afterPay.conta);

    const entry = unwrap(await addCashEntry(env.deps, b.cashier, supplyInput("20.00")));
    const afterSupply = await stamps();
    expect(afterSupply.caixa).not.toBe(afterRemoval.caixa);
    expect(afterSupply.conta).toBe(afterRemoval.conta);
    unwrap(await removeCashEntry(env.deps, b.cashier, { entryId: entry.entryId }));
    expect((await stamps()).caixa).not.toBe(afterSupply.caixa);

    const before = await stamps();
    await b.s.place([b.s.juice()]);
    const more = await stamps();
    expect(more.caixa).not.toBe(before.caixa);
    expect(more.conta).not.toBe(before.conta);
  });

  it("só quem vê a tela pergunta; conta de outro restaurante ou id inválido não existe", async () => {
    const b = await billingScenario(env);
    const stockkeeper = await addMember(env, b.m, ["STOCKKEEPER"]);
    const screens: StampedScreen[] = ["cozinha", "garcom", "lancar", "caixa"];
    for (const s of screens) expect((await screenStamp(env.deps, stockkeeper, s)).ok, s).toBe(false);
    expect((await screenStamp(env.deps, b.chef, "caixa")).ok).toBe(false);
    expect((await screenStamp(env.deps, b.cashier, "conta", "nao-e-id")).ok).toBe(false);

    const other = await newRestaurant(env, "Outro");
    await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const r = await screenStamp(env.deps, other, "conta", tabId);
    expect(r.ok ? null : r.error.code).toBe("NOT_FOUND");
  });
});

describe("a pergunta é leve (spec 020, US4 cenário 2)", () => {
  let env: TestEnv;
  let counting: ReturnType<typeof countingEnv>;
  beforeEach(() => {
    env = testEnv();
    counting = countingEnv(env);
  });
  afterEach(async () => {
    await counting.close();
  });

  it("cada tela pergunta numa transação com uma consulta", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const asks: [string, () => Promise<Result<string>>][] = [
      ["cozinha", () => screenStamp(counting.deps, b.chef, "cozinha")],
      ["garcom", () => screenStamp(counting.deps, b.waiter, "garcom")],
      ["lancar", () => screenStamp(counting.deps, b.waiter, "lancar")],
      ["caixa", () => screenStamp(counting.deps, b.cashier, "caixa")],
      ["conta", () => screenStamp(counting.deps, b.cashier, "conta", tabId)],
    ];
    for (const [name, ask] of asks) {
      counting.take();
      unwrap(await ask());
      expect(counting.take(), name).toBe(3);
    }
  });
});
