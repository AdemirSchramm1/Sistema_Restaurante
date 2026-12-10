import { describe, expect, it } from "vitest";
import { newRestaurant, ownerTestDb, subgroupId, testEnv } from "../harness";
import { code, orderingScenario } from "../ordering/fixtures";
import { itemData } from "../../builders/item-data";
import { itemLine } from "../../builders/recipe-data";
import { supplierData, supplierItemData } from "../../builders/supplier-data";
import { createItem } from "../../../src/application/inventory/create-item";
import { getItem } from "../../../src/application/inventory/get-item";
import { createRecipe, getRecipe } from "../../../src/application/inventory/recipes";
import { registerPurchase } from "../../../src/application/inventory/movements";
import { setReorderLevels } from "../../../src/application/inventory/reorder";
import { setRecipeSalePrice } from "../../../src/application/inventory/product-costs";
import { createAddon } from "../../../src/application/ordering/addons";
import { setProductCustomization } from "../../../src/application/ordering/customization";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import {
  advanceOrderStatus,
  markDelivered,
  setProductSoldOut,
} from "../../../src/application/ordering/kitchen";
import { getOrder } from "../../../src/application/ordering/orders";
import { addSupplierItem, createSupplier } from "../../../src/application/suppliers/suppliers";
import { getTab } from "../../../src/application/billing/tabs";
import { addPayment } from "../../../src/application/billing/payments";
import { setMemberActive, setMemberRoles } from "../../../src/application/access/members";
import { d } from "../../../src/domain/shared/decimal";

/**
 * Validação de permissões (2026-11-29, item 4): o gerente do restaurante A troca ids na mão e usa
 * os do restaurante B. Tudo que ele mandar com id de B é "não encontrado", e nada de B muda. O
 * banco só tem chave estrangeira de uma coluna, então quem barra a referência cruzada é a leitura
 * com RLS antes de gravar; o fim do teste confere que nenhuma linha aponta para outro restaurante.
 */

const db = () => ownerTestDb().$client;

/** Linhas que apontam (por chave estrangeira) para uma linha de outro restaurante. */
async function crossTenantReferences(): Promise<string[]> {
  const fks = await db().query<{ child: string; col: string; parent: string; pcol: string }>(
    `select c.conrelid::regclass::text as child, a.attname as col,
            c.confrelid::regclass::text as parent, pa.attname as pcol
     from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
     where c.contype = 'f' and array_length(c.conkey, 1) = 1
       and exists (select 1 from pg_attribute x where x.attrelid = c.conrelid and x.attname = 'restaurant_id')
       and exists (select 1 from pg_attribute x where x.attrelid = c.confrelid and x.attname = 'restaurant_id')`,
  );
  // Sem chave nenhuma o teste passaria sem olhar nada.
  expect(fks.rows.length).toBeGreaterThan(40);
  const found: string[] = [];
  for (const fk of fks.rows) {
    const r = await db().query<{ n: number }>(
      `select count(*)::int as n from ${fk.child} c join ${fk.parent} p on p.${fk.pcol} = c.${fk.col}
       where p.restaurant_id <> c.restaurant_id`,
    );
    if (r.rows[0]!.n > 0) found.push(`${fk.child}.${fk.col} → ${fk.parent}`);
  }
  return found;
}

/** Retrato das linhas de B, para conferir que nada mudou. */
async function snapshot(restaurantId: string): Promise<Record<string, string>> {
  const tables = await db().query<{ table_name: string }>(
    `select table_name from information_schema.columns
     where table_schema = 'public' and column_name = 'restaurant_id' order by table_name`,
  );
  const out: Record<string, string> = {};
  for (const { table_name: t } of tables.rows) {
    if (t === "audit_log") continue; // A tentativa negada pode ser registrada no restaurante de quem tentou.
    const r = await db().query<{ h: string }>(
      `select md5(coalesce(string_agg(x::text, ',' order by x::text), '')) as h from ${t} x where restaurant_id = $1`,
      [restaurantId],
    );
    out[t] = r.rows[0]!.h;
  }
  return out;
}

describe("restaurante A não vê nem muda nada de B trocando ids (constituição V)", () => {
  it("todo id de B usado por A dá não encontrado, B continua igual e nenhuma linha cruza restaurantes", async () => {
    const env = testEnv();
    const A = await newRestaurant(env, "TABLE", "Restaurante A");
    const a = await orderingScenario(env, A);
    const B = await newRestaurant(env, "TABLE", "Restaurante B");
    const b = await orderingScenario(env, B);
    const bOrder = await b.place([b.juice()]);
    const bTab = (await db().query("select id from table_tabs where restaurant_id = $1", [B.restaurantId]))
      .rows[0].id as string;
    const bSupplier = (await createSupplier(env.deps, B, supplierData())) as {
      ok: true;
      value: { id: string };
    };
    const bMember = (
      await db().query("select id, version from memberships where restaurant_id = $1", [B.restaurantId])
    ).rows[0] as { id: string; version: number };
    const version = async (id: string) =>
      (await db().query("select version from recipes where id = $1", [id])).rows[0].version as number;
    const aSupplier = (await createSupplier(env.deps, A, supplierData())) as {
      ok: true;
      value: { id: string };
    };
    const before = await snapshot(B.restaurantId);

    const attempts = {
      "ler item de B": getItem(env.deps, A, b.pao),
      "ler produto de B": getRecipe(env.deps, A, b.burgerId),
      "ler pedido de B": getOrder(env.deps, A, bOrder.orderId),
      "ler conta de B": getTab(env.deps, A, bTab),
      "item no subgrupo de B": createItem(
        env.deps,
        A,
        itemData({ subgroupId: await subgroupId(env, B, "01", "02") }),
      ),
      "produto com item de B": createRecipe(env.deps, A, {
        name: "Prato com item de fora",
        kind: "DISH",
        yieldQuantity: null,
        yieldUnit: null,
        lines: [itemLine(b.pao, "1", "un")],
      }),
      "adicional com item de B": createAddon(env.deps, A, {
        name: "Queijo de fora",
        component: { kind: "ITEM", id: b.queijo },
        quantity: d("20"),
        unit: "g",
        price: d("1"),
      }),
      "personalizar produto de B": setProductCustomization(env.deps, A, {
        recipeId: b.burgerId,
        version: await version(b.burgerId),
        addons: [],
        removables: [],
      }),
      "compra de item de B": registerPurchase(env.deps, A, {
        itemId: b.pao,
        quantity: d("1"),
        unit: "un",
        totalPaid: d("1"),
        occurredAt: env.clock.now(),
        notes: null,
        idempotencyKey: crypto.randomUUID(),
      }),
      "compra de fornecedor de B": registerPurchase(env.deps, A, {
        itemId: a.pao,
        supplierId: bSupplier.value.id,
        quantity: d("1"),
        unit: "un",
        totalPaid: d("1"),
        occurredAt: env.clock.now(),
        notes: null,
        idempotencyKey: crypto.randomUUID(),
      }),
      "oferta com item de B": addSupplierItem(env.deps, A, aSupplier.value.id, supplierItemData(b.pao)),
      "oferta no fornecedor de B": addSupplierItem(env.deps, A, bSupplier.value.id, supplierItemData(a.pao)),
      "aviso de reposição de B": setReorderLevels(env.deps, A, b.pao, 1, {
        reorderPoint: d("1"),
        parLevel: d("2"),
      }),
      "preço de produto de B": setRecipeSalePrice(env.deps, A, b.burgerId, await version(b.burgerId), d("1")),
      "esgotar produto de B": setProductSoldOut(env.deps, A, {
        recipeId: b.burgerId,
        soldOut: true,
      }),
      "preparar pedido de B": advanceOrderStatus(env.deps, A, {
        id: bOrder.orderId,
        to: "PREPARING",
        version: 1,
      }),
      "entregar pedido de B": markDelivered(env.deps, A, { id: bOrder.orderId, version: 1 }),
      "lançar pedido na mesa de B": placeStaffOrder(env.deps, A, {
        tableId: b.table.tableId,
        clientRequestId: crypto.randomUUID(),
        tabIdSeen: null,
        lines: [{ ...a.juice(), kitchenNote: null }],
      }),
      "pagamento na conta de B": addPayment(env.deps, A, {
        tabId: bTab,
        method: "CASH",
        amount: d("1"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
      "papéis de membro de B": setMemberRoles(env.deps, A, bMember.id, bMember.version, ["CHEF"]),
      "desativar membro de B": setMemberActive(env.deps, A, bMember.id, bMember.version, false),
    };
    const results: Record<string, string> = {};
    for (const [name, p] of Object.entries(attempts)) results[name] = code(await p);
    expect(results).toEqual(Object.fromEntries(Object.keys(attempts).map((k) => [k, "NOT_FOUND"])));

    // Produto e adicional de B no pedido de A (pelo QR code e pela equipe): indisponível.
    const fromQr = await submitOrder(env.deps, a.cookie, {
      clientRequestId: crypto.randomUUID(),
      lines: [b.juice()],
    });
    const fromStaff = await placeStaffOrder(env.deps, A, {
      tableId: a.table.tableId,
      clientRequestId: crypto.randomUUID(),
      tabIdSeen: null,
      lines: [
        { ...a.burger(), addons: [{ addonId: b.cheese, times: 1, unitPrice: "3.00" }], kitchenNote: null },
      ],
    });
    expect([code(fromQr), code(fromStaff)]).toEqual(["PRODUCT_UNAVAILABLE", "PRODUCT_UNAVAILABLE"]);

    expect(await snapshot(B.restaurantId)).toEqual(before);
    expect(await crossTenantReferences()).toEqual([]);
  });

  it("a conferência de referências cruzadas acha uma linha que aponta para outro restaurante", async () => {
    const env = testEnv();
    const A = await newRestaurant(env, "TABLE", "Restaurante A");
    const B = await newRestaurant(env, "TABLE", "Restaurante B");
    const sub = await subgroupId(env, B, "01", "02");
    const item = code(
      await createItem(env.deps, A, itemData({ subgroupId: await subgroupId(env, A, "01", "02") })),
    );
    expect(item).toBe("OK");
    // Só o dono do banco consegue gravar isso (sem RLS); a aplicação nunca grava.
    await db().query("update items set subgroup_id = $1 where restaurant_id = $2", [sub, A.restaurantId]);
    expect(await crossTenantReferences()).toContain("items.subgroup_id → item_subgroups");
  });
});
