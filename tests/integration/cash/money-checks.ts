import { ownerTestDb } from "../harness";
import { money } from "./fixtures";
import { PAYMENT_METHODS, type PaymentMethod } from "../../../src/domain/billing/payment";
import { d, Decimal } from "../../../src/domain/shared/decimal";
import type { ClosedTabsReport } from "../../../src/application/billing/tabs";
import type { SalesReport } from "../../../src/application/cash/sales";
import type { CashSessionReport } from "../../../src/application/cash/reports";

/** Contas do dinheiro refeitas direto das linhas do banco, sem o código do caixa (validação, item 2). */

const db = () => ownerTestDb().$client;

export const sumText = async (query: string, params: unknown[]) =>
  d(((await db().query(query, params)).rows[0] as { v: string | null }).v ?? "0");

export const total = (rows: readonly { amount: Decimal }[]) => rows.reduce((a, r) => a.plus(r.amount), d(0));

export async function version(table: "orders" | "table_tabs", id: string): Promise<number> {
  return (await db().query(`select version from ${table} where id = $1`, [id])).rows[0].version as number;
}

/**
 * Esperado na gaveta refeito só com SQL, sem o código do caixa: troco + dinheiro lançado no turno
 * − dinheiro (de qualquer turno) tirado no turno + reforços − sangrias (os tirados não contam).
 */
export async function expectedFromRows(sessionId: string): Promise<Decimal | null> {
  const float = await sumText("select opening_float::text as v from cash_sessions where id = $1", [
    sessionId,
  ]);
  const paid = await sumText(
    "select sum(amount)::text as v from tab_payments where cash_session_id = $1 and method = 'CASH'",
    [sessionId],
  );
  const removed = await sumText(
    `select sum(p.amount)::text as v from tab_payment_removals r join tab_payments p on p.id = r.payment_id
      where r.cash_session_id = $1 and p.method = 'CASH'`,
    [sessionId],
  );
  const entry = (kind: string) =>
    sumText(
      `select sum(e.amount)::text as v from cash_entries e
        where e.cash_session_id = $1 and e.kind = $2
          and not exists (select 1 from cash_entry_removals x where x.entry_id = e.id)`,
      [sessionId, kind],
    );
  return float
    .plus(paid)
    .minus(removed)
    .plus(await entry("SUPPLY"))
    .minus(await entry("WITHDRAWAL"));
}

/** Pagamentos que valem (não tirados), por forma, de todas as contas do restaurante. */
export async function activeByMethod(restaurantId: string, onlyClosed: boolean) {
  const r = await db().query(
    `select p.method, sum(p.amount)::text as v from tab_payments p join table_tabs t on t.id = p.tab_id
      where t.restaurant_id = $1 ${onlyClosed ? "and t.status = 'CLOSED'" : ""}
        and not exists (select 1 from tab_payment_removals r where r.payment_id = p.id)
      group by p.method`,
    [restaurantId],
  );
  const by = new Map(r.rows.map((x) => [x.method as PaymentMethod, d(x.v as string)]));
  return PAYMENT_METHODS.map((method): [PaymentMethod, string] => [method, money(by.get(method) ?? d(0))!]);
}

/**
 * Confere os livros do restaurante inteiro, de qualquer jeito que o dia tenha andado. Devolve a lista
 * do que não bate (vazia quando tudo bate), para o teste mostrar todas as diferenças de uma vez.
 */
export async function booksMismatches(input: {
  restaurantId: string;
  closedTabs: () => Promise<ClosedTabsReport>;
  sales: () => Promise<SalesReport>;
  sessionReport: (id: string) => Promise<CashSessionReport>;
}): Promise<string[]> {
  const out: string[] = [];
  const same = (what: string, a: Decimal | string | null, b: Decimal | string | null) => {
    const x = typeof a === "string" || a === null ? a : money(a);
    const y = typeof b === "string" || b === null ? b : money(b);
    if (x !== y) out.push(`${what}: ${x} ≠ ${y}`);
  };
  const { restaurantId } = input;

  // Pedido = Σ quantidade × preço da linha.
  const orders = await db().query(
    `select o.number, o.total::text as total,
            coalesce((select sum(l.quantity * l.unit_price) from order_lines l where l.order_id = o.id), 0)::text as lines
       from orders o where o.restaurant_id = $1`,
    [restaurantId],
  );
  for (const o of orders.rows) same(`pedido ${o.number}: total = linhas`, o.total, money(d(o.lines)));

  // Conta fechada: retrato = pedidos não cancelados + taxa; pago (sem os tirados) = total.
  const tabs = await db().query(
    `select t.id, t.status, t.subtotal::text, t.service_charge::text, t.total::text,
            t.service_rate::text as rate, t.service_waived,
            coalesce((select sum(o.total) from orders o where o.tab_id = t.id and o.status <> 'CANCELLED'), 0)::text as orders,
            coalesce((select sum(p.amount) from tab_payments p where p.tab_id = t.id
                 and not exists (select 1 from tab_payment_removals r where r.payment_id = p.id)), 0)::text as paid
       from table_tabs t where t.restaurant_id = $1`,
    [restaurantId],
  );
  for (const t of tabs.rows) {
    if (t.status !== "CLOSED") continue;
    const subtotal = d(t.orders);
    const charge =
      t.rate === null || t.service_waived
        ? d(0)
        : subtotal.times(t.rate).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    same(`conta ${t.id}: subtotal`, t.subtotal, money(subtotal));
    same(`conta ${t.id}: taxa`, t.service_charge, money(charge));
    same(`conta ${t.id}: total`, t.total, money(subtotal.plus(charge)));
    same(`conta ${t.id}: pago = total`, money(d(t.paid)), t.total);
  }

  // Contas fechadas: Σ formas = Σ totais = pagamentos das contas fechadas.
  const closed = await input.closedTabs();
  same("contas fechadas: Σ formas = total", total(closed.summary.byMethod), closed.summary.total);
  same(
    "contas fechadas: Σ das contas = total",
    total(closed.tabs.map((t) => ({ amount: t.total }))),
    closed.summary.total,
  );
  const closedPaid = await activeByMethod(restaurantId, true);
  const byMethod = new Map(closed.summary.byMethod.map((x) => [x.method, money(x.amount)]));
  for (const [method, amount] of closedPaid)
    same(`contas fechadas: ${method}`, byMethod.get(method) ?? "0.00", amount);

  // Turnos: esperado do relatório = refeito das linhas; fechado: diferença = contado − esperado.
  const sessions = await db().query("select id from cash_sessions where restaurant_id = $1", [restaurantId]);
  for (const { id } of sessions.rows) {
    const r = await input.sessionReport(id);
    same(`turno ${id}: esperado`, r.expected, await expectedFromRows(id));
    if (r.status === "CLOSED") same(`turno ${id}: diferença`, r.difference, r.counted!.minus(r.expected!));
  }

  // Vendas: recebido dos turnos − tirado de outro turno = pagamentos que valem, forma por forma.
  const sales = await input.sales();
  const removed = new Map(sales.removedFromOtherSessions.map((x) => [x.method, x.amount]));
  const active = new Map(await activeByMethod(restaurantId, false));
  for (const x of sales.byMethod)
    same(`vendas: ${x.method}`, x.amount.minus(removed.get(x.method) ?? 0), active.get(x.method) ?? null);
  same(
    "vendas: Σ produtos",
    sales.productsTotal,
    await sumText(
      "select sum(total)::text as v from orders where restaurant_id = $1 and status <> 'CANCELLED'",
      [restaurantId],
    ),
  );
  same("vendas: taxa = a das contas fechadas", sales.serviceCharge, closed.summary.serviceCharge);
  return out;
}
