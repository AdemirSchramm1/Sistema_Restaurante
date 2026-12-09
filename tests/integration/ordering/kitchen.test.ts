import { describe, it, expect } from "vitest";
import { addMember, newRestaurant, ownerTestDb, testEnv } from "../harness";
import { code, orderingScenario, unwrap } from "./fixtures";
import {
  advanceOrderStatus,
  cancelOrder,
  listKitchenOrders,
  listReadyOrders,
  markDelivered,
} from "../../../src/application/ordering/kitchen";

const MIN = 60_000;

describe("cozinha e garçom (spec 009 US4 + spec 010 US4)", () => {
  it("cozinha vê os pedidos abertos, mais antigo primeiro, com as mudanças e o atraso", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const first = await s.place([s.burger(2)]);
    env.clock.advance(5 * MIN);
    await s.place([s.juice()]);
    env.clock.advance(16 * MIN);

    const board = unwrap(await listKitchenOrders(env.deps, m));
    expect(board.serverNow).toBe(env.clock.now().toISOString());
    expect(board.orders.map((o) => [o.number, o.tableName, o.status, o.late])).toEqual([
      [1, "12", "RECEIVED", true],
      [2, "12", "RECEIVED", false],
    ]);
    expect(board.orders[0]).toMatchObject({ id: first.orderId, version: 1 });
    expect(board.orders[0]!.lines).toEqual([
      {
        quantity: 2,
        productName: "X-Burger",
        changes: ["+ 2 Fatia de queijo", "SEM cebola"],
        kitchenNote: null,
      },
    ]);
  });

  it("versão velha diz em que situação o pedido está agora, para o aviso dizer o que houve (validação do PR #62, A4.1.3)", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const { orderId: cancelled } = await s.place([s.juice()]);
    unwrap(
      await cancelOrder(env.deps, m, { id: cancelled, reason: "CUSTOMER_GAVE_UP", note: null, version: 1 }),
    );
    const tapped = await advanceOrderStatus(env.deps, m, { id: cancelled, to: "PREPARING", version: 1 });
    expect(tapped).toEqual({ ok: false, error: { code: "STALE_RECORD", details: { status: "CANCELLED" } } });

    const { orderId: done } = await s.place([s.juice()]);
    unwrap(await advanceOrderStatus(env.deps, m, { id: done, to: "PREPARING", version: 1 }));
    unwrap(await advanceOrderStatus(env.deps, m, { id: done, to: "READY", version: 2 }));
    unwrap(await markDelivered(env.deps, m, { id: done, version: 3 }));
    expect(await markDelivered(env.deps, m, { id: done, version: 3 })).toEqual({
      ok: false,
      error: { code: "STALE_RECORD", details: { status: "DELIVERED" } },
    });
  });

  it("avança Recebido → Em preparo → Pronto → Entregue, com trava e eventos de quem fez", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const chef = await addMember(env, m, ["CHEF"], "Chef Ana");
    const waiter = await addMember(env, m, ["WAITER"], "Garçom Beto");
    const { orderId: id } = await s.place([s.juice()]);

    expect(code(await advanceOrderStatus(env.deps, chef, { id, to: "READY", version: 1 }))).toBe(
      "INVALID_ORDER_TRANSITION",
    );
    unwrap(await advanceOrderStatus(env.deps, chef, { id, to: "PREPARING", version: 1 }));
    expect(code(await advanceOrderStatus(env.deps, chef, { id, to: "READY", version: 1 }))).toBe(
      "STALE_RECORD",
    );
    expect(code(await advanceOrderStatus(env.deps, waiter, { id, to: "READY", version: 2 }))).toBe(
      "FORBIDDEN",
    );
    env.clock.advance(MIN);
    unwrap(await advanceOrderStatus(env.deps, chef, { id, to: "READY", version: 2 }));

    const ready = unwrap(await listReadyOrders(env.deps, waiter));
    expect(ready).toEqual([
      expect.objectContaining({ id, number: 1, tableName: "12", version: 3, readyAt: env.clock.now() }),
    ]);
    expect(unwrap(await listKitchenOrders(env.deps, chef)).orders.map((o) => o.status)).toEqual(["READY"]);

    unwrap(await markDelivered(env.deps, waiter, { id, version: 3 }));
    expect(unwrap(await listReadyOrders(env.deps, waiter))).toEqual([]);
    expect(unwrap(await listKitchenOrders(env.deps, chef)).orders).toEqual([]);
    expect(code(await markDelivered(env.deps, waiter, { id, version: 4 }))).toBe("INVALID_ORDER_TRANSITION");
    expect(code(await markDelivered(env.deps, waiter, { id: crypto.randomUUID(), version: 1 }))).toBe(
      "NOT_FOUND",
    );

    const events = await ownerTestDb().$client.query<{
      from_status: string | null;
      to_status: string;
      user_id: string | null;
    }>(
      "select from_status, to_status, user_id from order_status_events where order_id = $1 order by at, id",
      [id],
    );
    expect(events.rows).toEqual([
      { from_status: null, to_status: "RECEIVED", user_id: null },
      { from_status: "RECEIVED", to_status: "PREPARING", user_id: chef.userId },
      { from_status: "PREPARING", to_status: "READY", user_id: chef.userId },
      { from_status: "READY", to_status: "DELIVERED", user_id: waiter.userId },
    ]);
    // Cada mudança de situação vai para a Auditoria com quem fez (ensaio de um dia inteiro).
    const audit = await ownerTestDb().$client.query(
      "select action, user_id, changes from audit_log where entity = 'order' and entity_id = $1 and action = 'UPDATE' order by occurred_at, id",
      [id],
    );
    expect(audit.rows).toEqual([
      { action: "UPDATE", user_id: chef.userId, changes: { number: 1, status: ["RECEIVED", "PREPARING"] } },
      { action: "UPDATE", user_id: chef.userId, changes: { number: 1, status: ["PREPARING", "READY"] } },
      { action: "UPDATE", user_id: waiter.userId, changes: { number: 1, status: ["READY", "DELIVERED"] } },
    ]);
  });

  it("cancela com motivo; 'Outro' pede o texto; pedido final não muda", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const chef = await addMember(env, m, ["CHEF"]);
    const { orderId: id } = await s.place([s.juice()]);
    expect(code(await cancelOrder(env.deps, chef, { id, reason: "OTHER", note: " ", version: 1 }))).toBe(
      "CANCEL_NOTE_REQUIRED",
    );
    expect(
      code(await cancelOrder(env.deps, chef, { id, reason: "OTHER", note: "x".repeat(141), version: 1 })),
    ).toBe("NOTE_TOO_LONG");
    unwrap(await cancelOrder(env.deps, chef, { id, reason: "OUT_OF_PRODUCT", note: null, version: 1 }));
    expect(
      code(await cancelOrder(env.deps, chef, { id, reason: "OTHER", note: "de novo", version: 2 })),
    ).toBe("INVALID_ORDER_TRANSITION");
    const row = await ownerTestDb().$client.query("select status, cancel_reason from orders where id = $1", [
      id,
    ]);
    expect(row.rows[0]).toEqual({ status: "CANCELLED", cancel_reason: "OUT_OF_PRODUCT" });
    const ev = await ownerTestDb().$client.query(
      "select reason, user_id from order_status_events where order_id = $1 and to_status = 'CANCELLED'",
      [id],
    );
    expect(ev.rows).toEqual([{ reason: "OUT_OF_PRODUCT", user_id: chef.userId }]);
    // O cancelamento aparece na Auditoria do dono, com o motivo (ensaio de um dia inteiro).
    const audit = await ownerTestDb().$client.query(
      "select action, user_id, changes from audit_log where entity = 'order' and entity_id = $1 and action = 'UPDATE'",
      [id],
    );
    expect(audit.rows).toEqual([
      {
        action: "UPDATE",
        user_id: chef.userId,
        changes: { number: 1, status: ["RECEIVED", "CANCELLED"], cancelReason: "OUT_OF_PRODUCT" },
      },
    ]);
    expect(unwrap(await listKitchenOrders(env.deps, chef)).orders).toEqual([]);

    const other = await s.place([s.juice()]);
    unwrap(
      await cancelOrder(env.deps, chef, {
        id: other.orderId,
        reason: "OTHER",
        note: "Mesa foi embora",
        version: 1,
      }),
    );
    const withNote = await ownerTestDb().$client.query(
      "select changes from audit_log where entity = 'order' and entity_id = $1 and action = 'UPDATE'",
      [other.orderId],
    );
    expect(withNote.rows).toEqual([
      {
        changes: {
          number: 2,
          status: ["RECEIVED", "CANCELLED"],
          cancelReason: "OTHER",
          cancelNote: "Mesa foi embora",
        },
      },
    ]);
  });

  it("estoquista não vê nada; garçom não vê a cozinha nem cancela", async () => {
    const env = testEnv();
    const m = await newRestaurant(env, "TABLE");
    const s = await orderingScenario(env, m);
    const stock = await addMember(env, m, ["STOCKKEEPER"]);
    const waiter = await addMember(env, m, ["WAITER"]);
    const { orderId: id } = await s.place([s.juice()]);
    expect(code(await listKitchenOrders(env.deps, stock))).toBe("FORBIDDEN");
    expect(code(await listReadyOrders(env.deps, stock))).toBe("FORBIDDEN");
    expect(code(await listKitchenOrders(env.deps, waiter))).toBe("FORBIDDEN");
    expect(
      code(await cancelOrder(env.deps, waiter, { id, reason: "OUT_OF_PRODUCT", note: null, version: 1 })),
    ).toBe("FORBIDDEN");
  });
});
