import type { SalesReport } from "@/application/cash/sales";
import { sessionRowView } from "@/components/cash/view";
import type { SalesReportView } from "./sales-report";

const money = (v: { toFixed(n: number): string }) => v.toFixed(2);

/**
 * Relatório de vendas do caso de uso para a tela (spec 014, US6). `card`: o filtro da comanda, no
 * modo Comanda (spec 021, US4-6).
 */
export const salesReportView = (
  r: SalesReport,
  from: string,
  to: string,
  card?: { number: number | null },
): SalesReportView => ({
  from,
  to,
  timezone: r.timezone,
  byMethod: r.byMethod.map((m) => ({ method: m.method, amount: money(m.amount) })),
  removedFromOtherSessions: r.removedFromOtherSessions.map((m) => ({
    method: m.method,
    amount: money(m.amount),
  })),
  received: money(r.received),
  serviceCharge: money(r.serviceCharge),
  products: r.products.map((p) => ({ ...p, amount: money(p.amount), share: p.share.toFixed(1) })),
  productsTotal: money(r.productsTotal),
  addons: r.addons.map((a) => ({ ...a, amount: money(a.amount) })),
  sessions: r.sessions.map(sessionRowView),
  differenceTotal: money(r.differenceTotal),
  pendingOrders: r.pendingOrders,
  ...(card && { card }),
});
