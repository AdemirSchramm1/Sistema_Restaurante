import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { tablet, tableWithQr, unwrap } from "../ordering/fixtures";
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
import { closeTab, getTab, listOpenTabs, listTabs, openCardTab } from "../../../src/application/billing/tabs";
import { submitOrder } from "../../../src/application/ordering/submit-order";
import { listTabletCardOrders, peekTabletCard } from "../../../src/application/ordering/tablet-cards";
import { addPayment } from "../../../src/application/billing/payments";
import { getCashClosing } from "../../../src/application/cash/closing";
import { salesReport } from "../../../src/application/cash/sales";
import { d } from "../../../src/domain/shared/decimal";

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

    const { deps } = explaining;
    const tableId = b.s.table.tableId;
    const screens: Record<string, () => Promise<unknown>> = {
      "ler a comanda pelo código": () => peekCard(deps, b.waiter, { code: card!.qrToken }),
      "ler a comanda pelo número": () => peekCard(deps, b.waiter, { number: 45 }),
      "lançar na comanda": () => placeStaffOrder(deps, b.waiter, input(45)),
      "grade do Lançar pedido": () => listTablesForStaff(deps, b.waiter),
      "mesa do Lançar pedido": () => getStaffMenu(deps, b.waiter, tableId),
      "pedidos da mesa": () => listTableOrders(deps, b.waiter, tableId),
    };
    expect(await scansOf(screens)).toEqual([]);
  });

  it("caixa: ler a comanda, contas abertas, a conta, Contas fechadas e Vendas da comanda, Fechar caixa", async () => {
    const b = await billingScenario(env);
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
    unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
    const [card] = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 45));
    const input = (number: number) => ({
      tableId: b.s.table.tableId,
      clientRequestId: crypto.randomUUID(),
      tabIdSeen: null,
      card: { number },
      lines: [{ ...b.s.juice(), kitchenNote: null }],
    });
    unwrap(await placeStaffOrder(env.deps, b.waiter, input(45)));
    const done = unwrap(await placeStaffOrder(env.deps, b.waiter, input(46)));
    await b.deliver(done.orderId);
    const { tabId } = unwrap(await openCardTab(env.deps, b.cashier, { number: 46 }));
    unwrap(
      await addPayment(env.deps, b.cashier, {
        tabId,
        method: "PIX",
        amount: d("9.90"),
        received: null,
        clientRequestId: crypto.randomUUID(),
      }),
    );
    const { version: tabVersion } = unwrap(await getTab(env.deps, b.cashier, tabId));
    unwrap(await closeTab(env.deps, b.cashier, { tabId, version: tabVersion }));
    await explaining.analyze("tab_cards", "table_tabs", "orders", "tab_payments");

    const { deps } = explaining;
    const day = "2026-10-31";
    expect(
      await scansOf({
        "ler a comanda pelo código": () => openCardTab(deps, b.cashier, { code: card!.qrToken }),
        "ler a comanda pelo número": () => openCardTab(deps, b.cashier, { number: 45 }),
        "contas abertas": () => listOpenTabs(deps, b.cashier),
        "conta da comanda": () => getTab(deps, b.cashier, tabId),
        "contas fechadas da comanda": () => listTabs(deps, b.m, { from: day, to: day, cardNumber: 46 }),
        "vendas da comanda": () => salesReport(deps, b.m, { from: day, to: day, cardNumber: 46 }),
        "fechar caixa": () => getCashClosing(deps, b.cashier),
      }),
    ).toEqual([]);
  });

  it("tablet: ler a comanda, enviar para ela e os pedidos enviados dela", async () => {
    const b = await billingScenario(env);
    const cookie = await tablet(env, b.m, b.s.table.tableId);
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
    unwrap(await createCards(env.deps, b.m, { from: 45, to: 47 }));
    const codes = await inRepos(env, b.m, (repos) => repos.tabCards.codes(45, 47));
    const send = (deps: typeof env.deps, code: string) =>
      submitOrder(deps, cookie, {
        clientRequestId: crypto.randomUUID(),
        lines: [b.s.juice()],
        cardCode: code,
      });
    unwrap(await send(env.deps, codes[1]!.qrToken));
    unwrap(await send(env.deps, codes[2]!.qrToken));
    await explaining.analyze("tab_cards", "table_tabs", "orders", "menu_accesses");

    const { deps } = explaining;
    const code = codes[0]!.qrToken;
    expect(
      await scansOf({
        "ler a comanda": () => peekTabletCard(deps, cookie, { code }),
        "enviar para a comanda": () => send(deps, code),
        "pedidos enviados da comanda": () => listTabletCardOrders(deps, cookie, { code }),
      }),
    ).toEqual([]);
  });

  /** Roda cada tela e devolve as leituras da tabela inteira, "tela: tabela ← consulta". */
  async function scansOf(screens: Record<string, () => Promise<unknown>>): Promise<string[]> {
    const { fullScans, planCount } = explaining;
    const problems: string[] = [];
    for (const [screen, load] of Object.entries(screens)) {
      fullScans();
      const r = (await load()) as { ok: boolean };
      expect(r.ok, screen).toBe(true);
      expect(planCount(), `${screen}: nenhum plano capturado`).toBeGreaterThan(0);
      problems.push(...fullScans().map((s) => `${screen}: ${s}`));
    }
    return problems;
  }
});
