import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { explainingEnv } from "../performance/explain";
import { inRepos } from "./fixtures";
import { createCards } from "../../../src/application/ordering/tab-cards";
import { getTabMode, setTabMode } from "../../../src/application/ordering/tab-mode";
import {
  getStaffMenu,
  listTableOrders,
  listTablesForStaff,
  peekCard,
  placeStaffOrder,
} from "../../../src/application/ordering/staff-orders";

/**
 * Spec 021, FR-015: as telas do modo Comanda consultam por índice, como as do modo mesa (spec 012,
 * FR-008). Nenhuma lê a tabela inteira (de todos os restaurantes) para depois filtrar.
 */
describe("modo Comanda consulta por índice (spec 021, FR-015)", () => {
  let env: TestEnv;
  let explaining: ReturnType<typeof explainingEnv>;

  beforeEach(() => {
    env = testEnv();
    explaining = explainingEnv(env);
  });
  afterEach(async () => {
    await explaining.close();
  });

  it("garçom: ler a comanda, lançar, grade, mesa e pedidos da mesa", async () => {
    const b = await billingScenario(env);
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
    unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
    const [card] = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 45));
    const seven = await tableWithQr(env, b.m, "7");
    const input = (number: number, tableId = b.s.table.tableId) => ({
      tableId,
      clientRequestId: crypto.randomUUID(),
      tabIdSeen: null,
      card: { number },
      lines: [{ ...b.s.juice(), kitchenNote: null }],
    });
    unwrap(await placeStaffOrder(env.deps, b.waiter, input(46)));
    unwrap(await placeStaffOrder(env.deps, b.waiter, input(47, seven.tableId)));
    await explaining.analyze("tab_cards", "table_tabs", "orders");

    const { deps, fullScans, planCount } = explaining;
    const tableId = b.s.table.tableId;
    const screens: Record<string, () => Promise<unknown>> = {
      "ler a comanda pelo código": () => peekCard(deps, b.waiter, { code: card!.qrToken }),
      "ler a comanda pelo número": () => peekCard(deps, b.waiter, { number: 45 }),
      "lançar na comanda": () => placeStaffOrder(deps, b.waiter, input(45)),
      "grade do Lançar pedido": () => listTablesForStaff(deps, b.waiter),
      "mesa do Lançar pedido": () => getStaffMenu(deps, b.waiter, tableId),
      "pedidos da mesa": () => listTableOrders(deps, b.waiter, tableId),
    };
    const problems: string[] = [];
    for (const [screen, load] of Object.entries(screens)) {
      fullScans();
      const r = (await load()) as { ok: boolean };
      expect(r.ok, screen).toBe(true);
      expect(planCount(), `${screen}: nenhum plano capturado`).toBeGreaterThan(0);
      problems.push(...fullScans().map((s) => `${screen}: ${s}`));
    }
    expect(problems).toEqual([]);
  });
});
