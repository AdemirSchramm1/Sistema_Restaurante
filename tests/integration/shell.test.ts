import { describe, expect, it, vi } from "vitest";
import { addMember, newRestaurant, ownerTestDb, subgroupId, testEnv } from "./harness";
import { itemData } from "../builders/item-data";
import { createItem } from "../../src/application/inventory/create-item";
import { getShellInfo } from "../../src/application/shell";

/** Spec 012, US4 cenário 3 e R5: o cabeçalho de toda tela sai de uma transação só. */
describe("cabeçalho da tela: nome do restaurante e número do Repor (spec 012, R5)", () => {
  it("conta os itens com saldo negativo, ativos ou não, mesmo sem ponto de reposição (spec 011, FR-007)", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    const sub = await subgroupId(env, m, "01", "02");
    const ids: string[] = [];
    for (const description of ["Tomate", "Cebola", "Alho", "Sal"]) {
      const created = await createItem(env.deps, m, itemData({ subgroupId: sub, description }));
      if (!created.ok) throw new Error("createItem falhou");
      ids.push(created.value.id);
    }
    const db = ownerTestDb().$client;
    const balance = (id: string, q: string) =>
      db.query(
        "insert into stock_balances (item_id, restaurant_id, quantity, updated_at) values ($1, $2, $3, now())",
        [id, m.restaurantId, q],
      );
    await balance(ids[0]!, "-0.5000");
    await balance(ids[1]!, "-2.0000");
    await balance(ids[2]!, "0.0000");
    // Item inativo que ainda saiu por uma venda (a venda não barra item inativo) também avisa.
    await db.query("update items set active = false where id = $1", [ids[1]]);

    expect(await getShellInfo(env.deps, m)).toMatchObject({ ok: true, value: { negativeCount: 2 } });
    const other = await newRestaurant(env, "TABLE", "Outro");
    expect(await getShellInfo(env.deps, other)).toMatchObject({ ok: true, value: { negativeCount: 0 } });
  });

  it("devolve os dois numa transação só", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    const sub = await subgroupId(env, m, "01", "02");
    const created = await createItem(env.deps, m, itemData({ subgroupId: sub, description: "Tomate" }));
    if (!created.ok) throw new Error("createItem falhou");
    await ownerTestDb().$client.query("update items set reorder_point = 5 where id = $1", [created.value.id]);
    const tenant = vi.spyOn(env.deps, "tenant");

    expect(await getShellInfo(env.deps, m)).toEqual({
      ok: true,
      value: {
        restaurantName: "Cantina da Nona",
        reorderCount: 1,
        negativeCount: 0,
        pendingReviewWeeks: [],
      },
    });
    expect(tenant).toHaveBeenCalledTimes(1);
  });

  it("quem não vê o estoque recebe só o nome, sem contagem e sem tentativa negada na auditoria", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE", "Cantina da Nona");
    const waiter = await addMember(env, m, ["WAITER"], "Garçom");

    expect(await getShellInfo(env.deps, waiter)).toEqual({
      ok: true,
      value: {
        restaurantName: "Cantina da Nona",
        reorderCount: null,
        negativeCount: null,
        pendingReviewWeeks: null,
      },
    });
    const denied = await ownerTestDb().$client.query(
      "select count(*)::int as n from audit_log where action = 'DENIED' and user_id = $1",
      [waiter.userId],
    );
    expect(denied.rows[0].n).toBe(0);
  });

  it("restaurante que não existe (ou que o RLS esconde) → NOT_FOUND (spec 026)", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    expect(await getShellInfo(env.deps, { ...m, restaurantId: env.deps.ids.next() })).toEqual({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
  });
});
