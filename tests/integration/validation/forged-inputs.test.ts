import { describe, expect, it } from "vitest";
import { newRestaurant, testEnv, type TestEnv } from "../harness";
import { code, tablet, tableWithQr, unwrap } from "../ordering/fixtures";
import { db, inRepos } from "../comandas/fixtures";
import { cardModeScenario } from "./fixtures";
import { createCards } from "../../../src/application/ordering/tab-cards";
import { peekCard, placeStaffOrder } from "../../../src/application/ordering/staff-orders";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { listTabletCardOrders, peekTabletCard } from "../../../src/application/ordering/tablet-cards";
import type { MenuCookies } from "../../../src/application/ordering/menu-access";
import { openCardTab } from "../../../src/application/billing/tabs";

/**
 * Validações B4.1 e B5.1 da comanda (docs/validacao/021-comanda-main-3eec604.md): as ações do garçom,
 * do caixa e do tablet recebem a entrada do navegador como veio (`unknown`), então quem forja a
 * chamada manda o que quiser. Aqui vão as entradas forjadas da validação, direto nos casos de uso
 * que as ações chamam: nada é gravado e cada uma recebe a recusa certa.
 */

/** O restaurante B, com a Comanda 045 e a Mesa 12: o código e os ids que um atacante de A teria. */
async function otherRestaurant(env: TestEnv) {
  const b = await newRestaurant(env, "CARD", "Restaurante B");
  unwrap(await createCards(env.deps, b, { from: 45, to: 45 }));
  const [card] = await inRepos(env, b, (repos) => repos.tabCards.codes(45, 45));
  const table = await tableWithQr(env, b, "12");
  return { qr: card!.qrToken, cardId: card!.id, tableId: table.tableId };
}

async function counts(restaurantId: string) {
  const r = await db().query(
    `select (select count(*)::int from orders where restaurant_id = $1) as orders,
            (select count(*)::int from table_tabs where restaurant_id = $1) as tabs`,
    [restaurantId],
  );
  return r.rows[0] as { orders: number; tabs: number };
}

describe("ações forjadas do garçom e do caixa (validação B4.1)", () => {
  it("a comanda só vai pelo número; id, código, comanda ou mesa de outro restaurante não gravam nada", async () => {
    const env = testEnv();
    const t = await cardModeScenario(env);
    const theirs = await otherRestaurant(env);
    await t.deactivate(47);
    const send = (input: unknown) => placeStaffOrder(env.deps, t.waiter, input);
    const base = t.input(45, [t.juice()]);
    const noCard = { ...base, card: undefined };

    // Formato: o id da comanda, a comanda por id ou pelo código não passam do zod.
    for (const forged of [
      { ...base, cardId: t.cardId(45) },
      { ...noCard, card: { id: t.cardId(45) } },
      { ...noCard, card: { code: t.qr(45) } },
      { ...noCard, card: { number: 45, id: theirs.cardId } },
      { ...noCard, card: { number: "45" } },
    ])
      expect(code(await send(forged)), JSON.stringify(forged.card ?? forged)).toBe("VALIDATION");

    expect(code(await send({ ...base, tableId: theirs.tableId }))).toBe("NOT_FOUND");
    expect(code(await send(t.input(47, [t.juice()])))).toBe("CARD_INACTIVE");
    expect(code(await send(t.input(9999, [t.juice()])))).toBe("CARD_NOT_FOUND");
    expect(code(await send({ ...noCard, clientRequestId: crypto.randomUUID() }))).toBe("TAB_MODE_CHANGED");

    // A leitura do garçom e a conta aberta pelo caixa com o código da comanda de B.
    expect(code(await peekCard(env.deps, t.waiter, { code: theirs.qr }))).toBe("CARD_INVALID");
    expect(code(await openCardTab(env.deps, t.cashier, { code: theirs.qr }))).toBe("CARD_INVALID");
    expect(code(await openCardTab(env.deps, t.cashier, { id: theirs.cardId }))).toBe("VALIDATION");
    expect(await counts(t.m.restaurantId)).toEqual({ orders: 0, tabs: 0 });

    // Controle: o mesmo envio com a comanda certa grava.
    unwrap(await send(base));
    expect(await counts(t.m.restaurantId)).toEqual({ orders: 1, tabs: 1 });
  });

  it("no modo mesa, o envio com comanda é recusado (tela de antes da troca)", async () => {
    const env = testEnv();
    const t = await cardModeScenario(env, "TABLE");
    expect(code(await placeStaffOrder(env.deps, t.waiter, t.input(45, [t.juice()])))).toBe(
      "TAB_MODE_CHANGED",
    );
    expect(await counts(t.m.restaurantId)).toEqual({ orders: 0, tabs: 0 });
  });
});

describe("ações forjadas do tablet da mesa (validação B5.1)", () => {
  it("o tablet só aceita o código lido da comanda: o número, em qualquer forma, não pede nada", async () => {
    const env = testEnv();
    const t = await cardModeScenario(env);
    const device: MenuCookies = { qr: null, tablet: await tablet(env, t.m, t.s.table.tableId) };
    const send = (extra: Record<string, unknown>) =>
      submitOrder(env.deps, device, { clientRequestId: crypto.randomUUID(), lines: [t.s.juice()], ...extra });

    for (const cardCode of ["45", "045", "/c/45", `/c/${t.qr(45)}`])
      expect(code(await send({ cardCode })), cardCode).toBe("CARD_INVALID");
    for (const extra of [
      { cardCode: 45 },
      { card: { number: 45 } },
      { cardNumber: 45 },
      { cardCode: { number: 45 } },
    ])
      expect(code(await send(extra)), JSON.stringify(extra)).toBe("VALIDATION");
    for (const raw of [{ number: 45 }, { code: t.qr(45), number: 45 }]) {
      expect(code(await peekTabletCard(env.deps, device, raw)), JSON.stringify(raw)).toBe("VALIDATION");
      expect(code(await listTabletCardOrders(env.deps, device, raw)), JSON.stringify(raw)).toBe("VALIDATION");
    }
    expect(await counts(t.m.restaurantId)).toEqual({ orders: 0, tabs: 0 });

    // Controle: com o código lido de verdade, o pedido entra na Comanda 045.
    unwrap(await send({ cardCode: t.qr(45) }));
    expect(await counts(t.m.restaurantId)).toEqual({ orders: 1, tabs: 1 });
    expect(unwrap(await peekTabletCard(env.deps, device, { code: t.qr(45) }))).toEqual({
      label: "Comanda 045",
    });
  });
});
