import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { tablet, tableWithQr, unwrap } from "../ordering/fixtures";
import { billingScenario } from "../billing/fixtures";
import { explainingEnv } from "../performance/explain";
import { addHistory, GROWING_TABLES, growingScans } from "../performance/history";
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
import { closeCashSession, countCash, getCashClosing } from "../../../src/application/cash/closing";
import { salesReport } from "../../../src/application/cash/sales";
import { screenStamp } from "../../../src/application/screen-stamp";
import { openCash } from "../cash/fixtures";
import { d } from "../../../src/domain/shared/decimal";

/**
 * `indexes.test.ts` desliga a leitura sequencial: pega a consulta sem índice nenhum, mas não o plano
 * que o PostgreSQL escolhe de verdade com volume (validação da 020, A3.2). Aqui o modo Comanda roda
 * com o planejador real (`realPlanner`) e um ano de movimento encerrado nas comandas 1 a 47, e nenhuma
 * tela principal pode ler inteira uma tabela que cresce com o uso.
 */
describe("telas do modo Comanda por índice com volume e o planejador real", () => {
  let env: TestEnv;
  let explaining: ReturnType<typeof explainingEnv>;

  beforeEach(() => {
    env = testEnv();
    explaining = explainingEnv(env, { realPlanner: true });
  });
  afterEach(async () => {
    await explaining.close();
  });

  it("garçom, caixa e tablet: ler a comanda, lançar, contas, conta, Contas fechadas, Vendas e Fechar caixa", async () => {
    const b = await billingScenario(env);
    const cookie = await tablet(env, b.m, b.s.table.tableId);
    const { version } = unwrap(await getTabMode(env.deps, b.m));
    unwrap(await setTabMode(env.deps, b.m, { mode: "CARD", version }));
    unwrap(await createCards(env.deps, b.m, { from: 1, to: 47 }));
    const cards = await inRepos(env, b.m, (repos) => repos.tabCards.codes(1, 47));
    // O histórico abre e fecha os turnos dele: fecha o de hoje antes e abre um novo depois.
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
    await addHistory({
      restaurantId: b.m.restaurantId,
      tableId: b.s.table.tableId,
      cardIds: cards.map((c) => c.id),
      waiterId: b.waiter.userId,
      cashierId: b.cashier.userId,
    });
    await openCash(env, b.cashier);

    const seven = await tableWithQr(env, b.m, "7");
    const staffInput = (number: number, tableId = b.s.table.tableId) => ({
      tableId,
      clientRequestId: crypto.randomUUID(),
      tabIdSeen: null,
      card: { number },
      lines: [{ ...b.s.juice(), kitchenNote: null }],
    });
    const send = (deps: typeof env.deps, code: string) =>
      submitOrder(deps, cookie, {
        clientRequestId: crypto.randomUUID(),
        lines: [b.s.juice()],
        cardCode: code,
      });
    const code = (number: number) => cards.find((c) => c.number === number)!.qrToken;
    unwrap(await placeStaffOrder(env.deps, b.waiter, staffInput(45)));
    unwrap(await placeStaffOrder(env.deps, b.waiter, staffInput(47, seven.tableId)));
    unwrap(await send(env.deps, code(44)));
    const done = unwrap(await placeStaffOrder(env.deps, b.waiter, staffInput(46)));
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
    await explaining.analyze(...GROWING_TABLES, "tab_payment_removals", "cash_entry_removals", "tab_cards");
    const { deps, fullScans, planCount } = explaining;
    expect(await explaining.currentRole()).toBe("app_user");
    const tableId = b.s.table.tableId;
    const day = "2026-10-31";

    const screens: Record<string, () => Promise<unknown>> = {
      "garçom: ler a comanda pelo código": () => peekCard(deps, b.waiter, { code: code(45) }),
      "garçom: ler a comanda pelo número": () => peekCard(deps, b.waiter, { number: 45 }),
      "garçom: lançar na comanda": () => placeStaffOrder(deps, b.waiter, staffInput(45)),
      "grade do Lançar pedido": () => listTablesForStaff(deps, b.waiter),
      "mesa do Lançar pedido": () => getStaffMenu(deps, b.waiter, tableId),
      "pedidos da mesa": () => listTableOrders(deps, b.waiter, tableId),
      "carimbo do Lançar pedido": () => screenStamp(deps, b.waiter, "lancar"),
      "caixa: ler a comanda pelo código": () => openCardTab(deps, b.cashier, { code: code(45) }),
      "caixa: ler a comanda pelo número": () => openCardTab(deps, b.cashier, { number: 45 }),
      "contas abertas": () => listOpenTabs(deps, b.cashier),
      "conta da comanda": () => getTab(deps, b.cashier, tabId),
      "carimbo do caixa": () => screenStamp(deps, b.cashier, "caixa"),
      "contas fechadas da comanda": () => listTabs(deps, b.m, { from: day, to: day, cardNumber: 46 }),
      "vendas da comanda": () => salesReport(deps, b.m, { from: day, to: day, cardNumber: 46 }),
      "fechar caixa": () => getCashClosing(deps, b.cashier),
      "tablet: ler a comanda": () => peekTabletCard(deps, cookie, { code: code(42) }),
      "tablet: enviar para a comanda": () => send(deps, code(42)),
      "tablet: pedidos enviados da comanda": () => listTabletCardOrders(deps, cookie, { code: code(44) }),
    };

    const problems: string[] = [];
    for (const [screen, load] of Object.entries(screens)) {
      fullScans();
      const r = (await load()) as { ok: boolean };
      expect(r.ok, screen).toBe(true);
      expect(planCount(), `${screen}: nenhum plano capturado`).toBeGreaterThan(0);
      problems.push(...growingScans(fullScans()).map((s) => `${screen}: ${s}`));
    }
    expect(problems).toEqual([]);
    // Um ano de histórico leva uns 5 s para gravar no banco local.
  }, 60_000);
});
