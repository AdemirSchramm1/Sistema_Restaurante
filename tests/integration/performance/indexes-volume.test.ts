import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testEnv, type TestEnv } from "../harness";
import { billingScenario } from "../billing/fixtures";
import { explainingEnv } from "./explain";
import { addHistory, GROWING_TABLES, growingScans } from "./history";
import { getMenu, listAccessOrders } from "../../../src/application/ordering/menu";
import { listKitchenOrders, listReadyOrders } from "../../../src/application/ordering/kitchen";
import { getOrder, listOrders } from "../../../src/application/ordering/orders";
import { getTab, listOpenTabs, listTabs } from "../../../src/application/billing/tabs";
import { getShellInfo } from "../../../src/application/shell";
import { getStaffMenu, listTableOrders } from "../../../src/application/ordering/staff-orders";
import { screenStamp } from "../../../src/application/screen-stamp";
import { searchAudit } from "../../../src/application/audit/search-audit";
import { pendingReviews, weekExceptions } from "../../../src/application/audit/exception-review";
import { tablet, unwrap } from "../ordering/fixtures";
import { tabletStatus } from "../../../src/application/ordering/menu-access";
import { listTabletStatus } from "../../../src/application/ordering/tablets";
import { getCurrentCashSession } from "../../../src/application/cash/sessions";
import { closeCashSession, countCash, getCashClosing } from "../../../src/application/cash/closing";
import { getCashSessionReport, listCashSessions } from "../../../src/application/cash/reports";
import { salesReport } from "../../../src/application/cash/sales";
import { openCash } from "../cash/fixtures";
import { d } from "../../../src/domain/shared/decimal";

/**
 * `indexes.test.ts` desliga a leitura sequencial (`enable_seqscan = off`): pega a consulta sem índice
 * nenhum, mas não o plano que o PostgreSQL escolhe de verdade com volume. Foi assim que o carimbo
 * lia todos os pedidos com histórico (validação da 020, A3.2). Aqui o planejador escolhe como em
 * produção (`realPlanner`), com três meses de movimento encerrado e estatísticas em dia, e nenhuma
 * tela principal do modo mesa pode ler inteira uma tabela que cresce com o uso.
 */
describe("telas do modo mesa por índice com volume e o planejador real", () => {
  let env: TestEnv;
  let explaining: ReturnType<typeof explainingEnv>;

  beforeEach(() => {
    env = testEnv();
    explaining = explainingEnv(env, { realPlanner: true });
  });
  afterEach(async () => {
    await explaining.close();
  });

  it("cardápio, tablet, cozinha, garçom, Lançar, caixa, conta, pedidos, relatórios e auditoria", async () => {
    const b = await billingScenario(env);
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
      waiterId: b.waiter.userId,
      cashierId: b.cashier.userId,
    });
    const sessionId = await openCash(env, b.cashier);
    const cookie = await tablet(env, b.m, b.s.table.tableId);
    const sent = await b.s.place([b.s.burger(2), b.s.juice()]);
    await b.advance(sent.orderId, "PREPARING");
    const tabId = await b.tabId();
    await explaining.analyze(...GROWING_TABLES, "tab_payment_removals", "cash_entry_removals");
    const { deps, fullScans, planCount } = explaining;
    expect(await explaining.currentRole()).toBe("app_user");
    const day = "2026-10-31";
    const week = { from: "2026-10-25", to: day };

    const screens: Record<string, () => Promise<unknown>> = {
      "cardápio do cliente": () => getMenu(deps, b.s.cookie),
      "meus pedidos": () => listAccessOrders(deps, b.s.cookie),
      "checagem do tablet": async () => ({ ok: (await tabletStatus(deps, cookie)) !== null }),
      "cardápio do tablet": () => getMenu(deps, { qr: null, tablet: cookie }),
      "pedidos enviados do tablet": () => listAccessOrders(deps, { qr: null, tablet: cookie }),
      "tablets da tela Mesas": () => listTabletStatus(deps, b.m),
      cozinha: () => listKitchenOrders(deps, b.chef),
      garçom: () => listReadyOrders(deps, b.waiter),
      "mesa do Lançar pedido": () => getStaffMenu(deps, b.waiter, b.s.table.tableId),
      "pedidos da mesa no Lançar pedido": () => listTableOrders(deps, b.waiter, b.s.table.tableId),
      caixa: () => listOpenTabs(deps, b.cashier),
      "conta da mesa": () => getTab(deps, b.cashier, tabId),
      "caixa aberto": () => getCurrentCashSession(deps, b.cashier),
      "fechar caixa": () => getCashClosing(deps, b.cashier),
      "relatório do turno aberto": () => getCashSessionReport(deps, b.m, sessionId),
      "lista de turnos da semana": () => listCashSessions(deps, b.m, week),
      "contas fechadas de hoje": () => listTabs(deps, b.cashier, { from: day, to: day }),
      "pedidos de hoje": () => listOrders(deps, b.m, { from: day, to: day }),
      "detalhe do pedido": () => getOrder(deps, b.m, sent.orderId),
      "vendas de hoje": () => salesReport(deps, b.m, { from: day, to: day }),
      "cabeçalho (nome e Repor)": () => getShellInfo(deps, b.m),
      "carimbo da cozinha": () => screenStamp(deps, b.chef, "cozinha"),
      "carimbo do garçom": () => screenStamp(deps, b.waiter, "garcom"),
      "carimbo do Lançar pedido": () => screenStamp(deps, b.waiter, "lancar"),
      "carimbo do caixa": () => screenStamp(deps, b.cashier, "caixa"),
      "carimbo da conta": () => screenStamp(deps, b.cashier, "conta", tabId),
      "auditoria de hoje": () => searchAudit(deps, b.m, { de: day, ate: day }),
      "auditoria por pessoa e tipo": () =>
        searchAudit(deps, b.m, { de: day, ate: day, pessoa: b.waiter.userId, tipo: "ORDERS" }),
      "auditoria só negadas": () => searchAudit(deps, b.m, { de: day, ate: day, negadas: "1" }),
      "aviso de revisão": () => pendingReviews(deps, b.m),
      "revisão da semana": () => weekExceptions(deps, b.m, "2026-10-26"),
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
