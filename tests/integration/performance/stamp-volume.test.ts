import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ownerTestDb, testDb, testEnv, type TestEnv } from "../harness";
import { billingScenario } from "../billing/fixtures";
import { explainingEnv } from "./explain";
import { screenStamp } from "../../../src/application/screen-stamp";
import { closeCashSession, countCash } from "../../../src/application/cash/closing";
import { openCash } from "../cash/fixtures";
import { unwrap } from "../ordering/fixtures";
import { d } from "../../../src/domain/shared/decimal";

/** Tabelas que crescem com o histórico do restaurante: o carimbo não pode lê-las inteiras. */
const GROWING = ["orders", "table_tabs", "tab_payments", "cash_entries", "cash_entry_removals"];

/**
 * Validação da 020, A3.2: o carimbo roda a cada 5 ou 10 s por tela aberta. Com o RLS, o PostgreSQL não
 * usa a estatística da situação do pedido (enum) e acha que metade dos pedidos está em aberto; com
 * histórico, passava a ler todos os pedidos e pagamentos do restaurante (24 a 67 ms com 128 mil
 * pedidos, crescendo). Aqui o planejador escolhe como em produção (`realPlanner`), com histórico.
 */
describe("carimbo por índice com histórico (validação 020, A3.2)", () => {
  let env: TestEnv;
  let explaining: ReturnType<typeof explainingEnv>;

  beforeEach(() => {
    env = testEnv();
    explaining = explainingEnv(env, { realPlanner: true });
  });
  afterEach(async () => {
    await explaining.close();
  });

  it("cozinha, garçom, Lançar, caixa e conta não leem a tabela inteira de pedidos, contas, pagamentos e sangrias", async () => {
    const b = await billingScenario(env);
    const sent = await b.s.place([b.s.burger(), b.s.juice()]);
    await b.advance(sent.orderId, "PREPARING");
    const tabId = await b.tabId();
    // Histórico: 3.000 contas fechadas, com 2 pedidos entregues e 1 pagamento cada.
    await ownerTestDb().$client.query(
      `with tabs as (
         insert into table_tabs (id, restaurant_id, created_at, updated_at, opened_at, table_id, status,
                                 closed_at, closed_day, closed_by, subtotal, service_charge, total)
         select gen_random_uuid(), $1, now() - g * interval '1 hour', now(), now() - g * interval '1 hour', $2,
                'CLOSED', now() - g * interval '1 hour', current_date - (g / 100), $3, 20, 0, 20
           from generate_series(1, 3000) g
         returning id, table_id, opened_at),
       o as (
         insert into orders (id, restaurant_id, created_at, created_by, table_id, client_request_id, business_day,
                             number, status, total, submitted_at, status_changed_at, version, tab_id, source, placed_by)
         select gen_random_uuid(), $1, t.opened_at, $3, t.table_id, gen_random_uuid(), t.opened_at::date,
                100000 + row_number() over (), 'DELIVERED', 10, t.opened_at, t.opened_at, 3, t.id, 'STAFF', $3
           from tabs t, generate_series(1, 2)
         returning 1)
       insert into tab_payments (id, restaurant_id, created_at, tab_id, method, amount, client_request_id,
                                 created_by, cash_session_id)
       select gen_random_uuid(), $1, t.opened_at, t.id, 'PIX', 20, gen_random_uuid(), $3, $4
         from tabs t where (select count(*) from o) > 0`,
      [b.m.restaurantId, b.s.table.tableId, b.m.userId, b.cashSessionId],
    );
    // 30 turnos antigos, cada um com 100 reforços e 20 tirados (revalidação da A3.3: o carimbo do
    // caixa lia todas as sangrias e reforços tirados do histórico); o caixa abre um turno novo.
    let sessionId = b.cashSessionId;
    for (let turn = 0; turn < 30; turn++) {
      await ownerTestDb().$client.query(
        `with e as (
           insert into cash_entries (id, restaurant_id, created_at, created_by, cash_session_id, kind, amount,
                                     client_request_id)
           select gen_random_uuid(), $1, now(), $2, $3, 'SUPPLY', 10, gen_random_uuid()
             from generate_series(1, 100)
           returning id)
         insert into cash_entry_removals (id, restaurant_id, created_at, created_by, entry_id)
         select gen_random_uuid(), $1, now(), $2, id from e limit 20`,
        [b.m.restaurantId, b.cashier.userId, sessionId],
      );
      unwrap(await countCash(env.deps, b.cashier, { sessionId, counted: d("0.00"), denominations: null }));
      unwrap(
        await closeCashSession(env.deps, b.cashier, { sessionId, kept: null, note: "Turno antigo do teste" }),
      );
      sessionId = await openCash(env, b.cashier);
    }
    await explaining.analyze(...GROWING, "tab_payment_removals", "recipes", "cash_sessions");
    const { deps, fullScans } = explaining;
    expect(await explaining.currentRole()).toBe("app_user");

    const stamps = {
      cozinha: () => screenStamp(deps, b.chef, "cozinha"),
      garçom: () => screenStamp(deps, b.waiter, "garcom"),
      "Lançar pedido": () => screenStamp(deps, b.m, "lancar"),
      caixa: () => screenStamp(deps, b.cashier, "caixa"),
      conta: () => screenStamp(deps, b.cashier, "conta", tabId),
    };
    const scans: Record<string, string[]> = {};
    for (const [name, run] of Object.entries(stamps)) {
      fullScans();
      const r = await run();
      expect(r.ok, name).toBe(true);
      const found = fullScans().filter((s) => GROWING.some((t) => s.startsWith(`${t} ←`)));
      if (found.length) scans[name] = found;
    }
    expect(scans).toEqual({});
  });

  it("o banco não compila as consultas (JIT): com a estimativa errada do RLS, o carimbo do caixa e do Lançar gastava 16 a 21 ms só nisso", async () => {
    // Com o RLS o planejador acha que metade das contas está aberta; o custo estimado passa do
    // `jit_above_cost` e o PostgreSQL compila a consulta a cada pergunta. As consultas do app são
    // curtas: a compilação nunca se paga.
    const r = await testDb().$client.query<{ jit: string }>("select current_setting('jit') as jit");
    expect(r.rows[0]!.jit).toBe("off");
  });
});
