// Validação A5.1 (temporário): idas ao banco do "Começar preparo" e do cancelamento com 1, 5 e 20 itens.
import { it } from "vitest";
import { sql } from "drizzle-orm";
import { addMember, newRestaurant, ownerTestDb, subgroupId, testEnv } from "../harness";
import { orderingScenario, unwrap } from "../ordering/fixtures";
import { countingEnv } from "./counting";
import { itemData } from "../../builders/item-data";
import { itemLine } from "../../builders/recipe-data";
import { createItem } from "../../../src/application/inventory/create-item";
import { createRecipe } from "../../../src/application/inventory/recipes";
import { setRecipeSalePrice } from "../../../src/application/inventory/product-costs";
import { advanceOrderStatus, cancelOrder } from "../../../src/application/ordering/kitchen";
import { d } from "../../../src/domain/shared/decimal";

it("A5.1", async () => {
  const env = testEnv();
  const counting = countingEnv(env);
  const m = await newRestaurant(env);
  const s = await orderingScenario(env, m);
  const chef = await addMember(env, m, ["CHEF"], "Chef Ana");
  const sub = await subgroupId(env, m, "01", "02");
  const ids: string[] = [];
  for (let i = 0; i < 20; i++)
    ids.push(unwrap(await createItem(env.deps, m, itemData({ subgroupId: sub, description: `Insumo ${i}`, stockUnit: "kg", purchaseUnitLabel: null, purchaseFactor: null }))).id);
  const big = unwrap(await createRecipe(env.deps, m, { name: "Prato de 20", kind: "DISH", yieldQuantity: null, yieldUnit: null, lines: ids.map((id) => itemLine(id, "10", "g")) })).id;
  unwrap(await setRecipeSalePrice(env.deps, m, big, 1, d("50.00")));
  const twenty = (quantity = 1) => ({ recipeId: big, quantity, unitPrice: "50.00", addons: [], removals: [] });
  const orders = {
    "1 item": (await s.place([s.juice()])).orderId,
    "5 itens": (await s.place([s.burger(), s.juice(2)])).orderId,
    "20 itens": (await s.place([twenty()])).orderId,
    "20 itens + 5 (3 linhas)": (await s.place([twenty(2), s.burger(), s.juice()])).orderId,
  };
  const out: Record<string, unknown> = {};
  for (const [k, id] of Object.entries(orders)) {
    counting.take();
    unwrap(await advanceOrderStatus(counting.deps, chef, { id, to: "PREPARING", version: 1 }));
    const startQ = counting.take();
    unwrap(await cancelOrder(counting.deps, chef, { id, version: 2, reason: "OTHER", note: "x", ingredientsUsed: true }));
    out[k] = { comecar: startQ, cancelarComPerda: counting.take() };
  }
  (await import("node:fs")).writeFileSync(process.env.VAL_OUT!, JSON.stringify(out));
  void ownerTestDb; void sql;
  await counting.close();
});
