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
import { ownerTestDb } from "../harness";
import { createTable, renameTable, setTableActive } from "../../../src/application/ordering/tables";
import { setServiceChargeRate } from "../../../src/application/billing/settings";
import { closeCashSession, countCash } from "../../../src/application/cash/closing";
import { openCash } from "../cash/fixtures";
import { setRecipeSalePrice } from "../../../src/application/inventory/product-costs";
import { setRecipeActive } from "../../../src/application/inventory/recipes";
import { moveProduct } from "../../../src/application/menu/order";
import { setProductPhoto } from "../../../src/application/menu/photo";
import { createSection } from "../../../src/application/menu/sections";
import { updateAddon } from "../../../src/application/ordering/addons";
import { setItemActive } from "../../../src/application/inventory/set-item-active";
import { readFile } from "node:fs/promises";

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

    const other = await newRestaurant(env, "TABLE", "Outro");
    await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const r = await screenStamp(env.deps, other, "conta", tabId);
    expect(r.ok ? null : r.error.code).toBe("NOT_FOUND");
  });
});

/**
 * Validação da 020 (A3.3): o carimbo também muda com o que a tela mostra e não está em aberto.
 * Sem isso a tela fica com o dado antigo até a atualização inteira (60 s).
 */
describe("carimbo vê mesas, turno, taxa e cardápio (validação 020, A3.3)", () => {
  let env: TestEnv;
  beforeEach(() => {
    env = testEnv();
  });
  const version = async (table: string, id: string) =>
    (await ownerTestDb().$client.query(`select version from ${table} where id = $1`, [id])).rows[0]
      .version as number;

  it("criar, renomear ou inativar mesa muda cozinha, garçom, Lançar e caixa", async () => {
    const b = await billingScenario(env);
    const sent = await b.s.place([b.s.juice()]);
    await b.advance(sent.orderId, "PREPARING");
    await b.advance(sent.orderId, "READY");
    await b.s.place([b.s.juice()]);
    const stamps = async () => ({
      cozinha: unwrap(await screenStamp(env.deps, b.chef, "cozinha")),
      garcom: unwrap(await screenStamp(env.deps, b.waiter, "garcom")),
      lancar: unwrap(await screenStamp(env.deps, b.waiter, "lancar")),
      caixa: unwrap(await screenStamp(env.deps, b.cashier, "caixa")),
    });
    const expectAllChanged = (after: Record<string, string>, before: Record<string, string>) => {
      for (const k of Object.keys(before)) expect(after[k], k).not.toBe(before[k]);
    };

    const start = await stamps();
    const tableId = b.s.table.tableId;
    unwrap(
      await renameTable(env.deps, b.m, {
        id: tableId,
        name: "Varanda 12",
        version: await version("dining_tables", tableId),
      }),
    );
    const renamed = await stamps();
    expectAllChanged(renamed, start);

    const created = unwrap(await createTable(env.deps, b.m, { name: "13" }));
    const more = await stamps();
    expect(more.lancar).not.toBe(renamed.lancar);

    unwrap(
      await setTableActive(env.deps, b.m, {
        id: created.id,
        active: false,
        version: await version("dining_tables", created.id),
      }),
    );
    expect((await stamps()).lancar).not.toBe(more.lancar);
  });

  it("mudar a taxa de serviço muda o caixa e a conta", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const before = {
      caixa: unwrap(await screenStamp(env.deps, b.cashier, "caixa")),
      conta: unwrap(await screenStamp(env.deps, b.cashier, "conta", tabId)),
    };
    unwrap(
      await setServiceChargeRate(env.deps, b.m, {
        rate: d("12.00"),
        version: await version("restaurants", b.m.restaurantId),
      }),
    );
    expect(unwrap(await screenStamp(env.deps, b.cashier, "caixa"))).not.toBe(before.caixa);
    expect(unwrap(await screenStamp(env.deps, b.cashier, "conta", tabId))).not.toBe(before.conta);
  });

  it("fechar ou abrir o turno muda a conta (o pagamento fica bloqueado sem turno)", async () => {
    const b = await billingScenario(env);
    await b.s.place([b.s.juice()]);
    const tabId = await b.tabId();
    const conta = async () => unwrap(await screenStamp(env.deps, b.cashier, "conta", tabId));
    const open = await conta();
    unwrap(
      await countCash(env.deps, b.cashier, {
        sessionId: b.cashSessionId,
        counted: d("0.00"),
        denominations: null,
      }),
    );
    unwrap(
      await closeCashSession(env.deps, b.cashier, { sessionId: b.cashSessionId, kept: null, note: null }),
    );
    const closed = await conta();
    expect(closed).not.toBe(open);
    await openCash(env, b.cashier);
    expect(await conta()).not.toBe(closed);
  });

  it("preço, prato inativado, ordem, foto, seção e adicional mudam o Lançar", async () => {
    const b = await billingScenario(env);
    const lancar = async () => unwrap(await screenStamp(env.deps, b.waiter, "lancar"));
    const changes: [string, () => Promise<unknown>][] = [
      [
        "preço",
        async () =>
          unwrap(
            await setRecipeSalePrice(env.deps, b.m, b.s.suco, await version("recipes", b.s.suco), d("9.50")),
          ),
      ],
      ["ordem", async () => unwrap(await moveProduct(env.deps, b.m, { id: b.s.suco, direction: "up" }))],
      [
        "foto",
        async () =>
          unwrap(
            await setProductPhoto(env.deps, b.m, {
              id: b.s.suco,
              bytes: new Uint8Array(await readFile("tests/screens/photos/prato.png")),
            }),
          ),
      ],
      ["seção", async () => unwrap(await createSection(env.deps, b.m, { name: "Bebidas" }))],
      [
        "adicional",
        async () =>
          unwrap(
            await updateAddon(env.deps, b.m, {
              id: b.s.cheese,
              version: await version("addons", b.s.cheese),
              name: "Fatia de queijo",
              component: { kind: "ITEM", id: b.s.queijo },
              quantity: d("20"),
              unit: "g",
              price: d("3.50"),
            }),
          ),
      ],
      [
        "inativar",
        async () =>
          unwrap(await setRecipeActive(env.deps, b.m, b.s.suco, await version("recipes", b.s.suco), false)),
      ],
    ];
    for (const [name, change] of changes) {
      const before = await lancar();
      await change();
      expect(await lancar(), name).not.toBe(before);
    }
  });

  it("inativar ou reativar o item ou o preparo de um adicional muda o Lançar (o adicional sai ou volta)", async () => {
    // Revalidação da A3.3: o "Bacon extra" ficava no cardápio do Lançar até a atualização inteira
    // (63 s medidos) depois de inativar o bacon no estoque.
    const b = await billingScenario(env);
    const lancar = async () => unwrap(await screenStamp(env.deps, b.waiter, "lancar"));
    const itemActive = async (active: boolean) =>
      unwrap(await setItemActive(env.deps, b.m, b.s.queijo, await version("items", b.s.queijo), active));
    const subRecipeActive = async (active: boolean) =>
      unwrap(await setRecipeActive(env.deps, b.m, b.s.molho, await version("recipes", b.s.molho), active));
    const changes: [string, () => Promise<unknown>][] = [
      ["item inativado", () => itemActive(false)],
      ["item reativado", () => itemActive(true)],
      [
        "adicional passa a ser um preparo",
        async () =>
          unwrap(
            await updateAddon(env.deps, b.m, {
              id: b.s.cheese,
              version: await version("addons", b.s.cheese),
              name: "Molho extra",
              component: { kind: "RECIPE", id: b.s.molho },
              quantity: d("50"),
              unit: "g",
              price: d("2.00"),
            }),
          ),
      ],
      ["preparo inativado", () => subRecipeActive(false)],
      ["preparo reativado", () => subRecipeActive(true)],
    ];
    for (const [name, change] of changes) {
      const before = await lancar();
      await change();
      expect(await lancar(), name).not.toBe(before);
    }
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
