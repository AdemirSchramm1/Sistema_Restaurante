import { describe, it, expect } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { code, tablet, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { qrScanResponse } from "../../../src/actions/_qr-scan";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import { createCards } from "../../../src/application/ordering/tab-cards";
import { getStaffMenu } from "../../../src/application/ordering/staff-orders";
import { getMenu } from "../../../src/application/ordering/menu";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { openMenuAccess, tabletStatus } from "../../../src/application/ordering/menu-access";
import { getShellInfo } from "../../../src/application/shell";
import { messageFor } from "../../../src/components/forms/error-messages";

/**
 * Validação B1.6 (2026-12-06): o restaurante novo nasce no modo Comanda e sem comandas. Sem elas,
 * nenhum pedido entra, e cada canal precisa dizer o motivo: o garçom, o tablet e o celular ouvem que
 * o restaurante ainda não tem comandas e que é para chamar o gerente; caixa e garçom veem o aviso do
 * gerente, sem o link para criar.
 */

const phone = { ip: "203.0.113.7", userAgent: "Celular", secure: true };

/** Mesa 12 com celular e tablet ligados, e o restaurante no modo declarado, sem nenhuma comanda. */
async function scenario(env: TestEnv, mode: "CARD" | "TABLE") {
  const b = await billingScenario(env);
  const tabletCookie = await tablet(env, b.m, b.s.table.tableId);
  if (mode === "CARD") {
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
  }
  const openPhone = () =>
    openMenuAccess(env.deps, { qrToken: b.s.table.token, previousCookie: null, origin: phone });
  const tabletState = async () => (await tabletStatus(env.deps, tabletCookie))!.state;
  const tabletMenu = async () => unwrap(await getMenu(env.deps, { qr: null, tablet: tabletCookie }));
  const staffMenu = async () => unwrap(await getStaffMenu(env.deps, b.waiter, b.s.table.tableId));
  const shell = async (who: typeof b.m) => unwrap(await getShellInfo(env.deps, who));
  return { ...b, openPhone, tabletState, tabletMenu, staffMenu, shell };
}

describe("modo Comanda sem nenhuma comanda (validação B1.6)", () => {
  it("garçom: a mesa do Lançar pedido sabe que não há comandas, para dizer o motivo no envio", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    expect(await t.staffMenu()).toMatchObject({ cards: [], noCards: true });
    unwrap(await createCards(env.deps, t.m, { from: 45, to: 45 }));
    expect("noCards" in (await t.staffMenu())).toBe(false);
  });

  it("tablet: a checagem diz NO_CARDS, que cobre o cardápio; a primeira comanda libera", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    expect(await t.tabletState()).toBe("NO_CARDS");
    expect(await t.tabletMenu()).toMatchObject({ tabMode: "CARD", noCards: true });
    unwrap(await createCards(env.deps, t.m, { from: 45, to: 45 }));
    expect(await t.tabletState()).toBe("OK");
    expect("noCards" in (await t.tabletMenu())).toBe(false);
  });

  it("tablet: mesa inativa, pedidos pausados e tablet liberado continuam valendo antes (spec 016)", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    const { ownerTestDb } = await import("../harness");
    await ownerTestDb().$client.query("update restaurants set accepting_qr_orders = false where id = $1", [
      t.m.restaurantId,
    ]);
    expect(await t.tabletState()).toBe("ORDERING_PAUSED");
  });

  it("celular pelo QR code da mesa: diz que não há comandas e manda chamar o gerente, sem abrir acesso", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    expect(code(await t.openPhone())).toBe("NO_CARDS_CUSTOMER");
    const res = await qrScanResponse(env.deps, { ...phone, token: t.s.table.token, cookie: null });
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await res.text()).toContain(
      "O restaurante ainda não tem comandas e não está recebendo pedidos. Chame o gerente.",
    );
    unwrap(await createCards(env.deps, t.m, { from: 45, to: 45 }));
    expect(code(await t.openPhone())).toBe("CARD_MODE");
  });

  it("celular com o cardápio aberto quando o restaurante passou para Comanda sem comandas: o mesmo motivo", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    const r = await getMenu(env.deps, t.s.cookie);
    expect(code(r)).toBe("NO_CARDS_CUSTOMER");
    expect(
      code(
        await submitOrder(env.deps, t.s.cookie, {
          clientRequestId: crypto.randomUUID(),
          lines: [t.s.juice()],
        }),
      ),
    ).toBe("NO_CARDS_CUSTOMER");
    expect(r.ok ? null : messageFor(r.error)).toBe(
      "O restaurante ainda não tem comandas e não está recebendo pedidos. Chame o gerente.",
    );
  });

  it("aviso no topo: gerente (com o link), caixa e garçom (sem); cozinha e estoque não pedem e não veem", async () => {
    const env = testEnv();
    const t = await scenario(env, "CARD");
    expect(await t.shell(t.m)).toMatchObject({ noCards: true });
    expect(await t.shell(t.waiter)).toMatchObject({ noCards: true });
    expect(await t.shell(t.cashier)).toMatchObject({ noCards: true });
    expect("noCards" in (await t.shell(t.chef))).toBe(false);
    expect("noCards" in (await t.shell(t.stockkeeper))).toBe(false);
  });

  it("na Conta por mesa, nada disso: o celular abre, o tablet pede e ninguém vê aviso", async () => {
    const env = testEnv();
    const t = await scenario(env, "TABLE");
    expect(code(await t.openPhone())).toBe("OK");
    expect(await t.tabletState()).toBe("OK");
    expect("noCards" in (await t.tabletMenu())).toBe(false);
    expect("noCards" in (await t.staffMenu())).toBe(false);
    expect("noCards" in (await t.shell(t.waiter))).toBe(false);
  });
});
