import { sql, type SQL } from "drizzle-orm";
import type { ScreenStampRepo, StampParts } from "@/application/ports";
import type { Tx } from "./src/infra/db/db";

/**
 * Carimbo das telas que se atualizam sozinhas (spec 020, US4): uma consulta, só por índice, sobre o
 * que está em aberto (pedidos na cozinha, contas abertas, turno aberto). Conta e soma de versões, e
 * não o maior horário: uma transação que grava antes e confirma depois ainda muda a conta.
 */
export function screenStampRepository(tx: Tx, restaurantId: string): ScreenStampRepo {
  /** Pedidos na cozinha e prontos: entrou, mudou de situação ou saiu (entregue ou cancelado). */
  const activeOrders = (lateBefore: Date | null) => sql`(
    select count(*) || '.' || coalesce(sum(o.version), 0) || '.' ||
           ${
             lateBefore
               ? sql`count(*) filter (where o.status in ('RECEIVED', 'PREPARING') and o.submitted_at < ${lateBefore.toISOString()}::timestamptz)`
               : sql`0`
           }
      from orders o
     where o.restaurant_id = ${restaurantId} and o.status in ('RECEIVED', 'PREPARING', 'READY'))`;

  /** Pratos esgotados (o interruptor da cozinha e o cardápio do Lançar pedido). */
  const soldOut = sql`(
    select coalesce(string_agg(r.id::text || r.sold_out_on::text, ',' order by r.id), '')
      from recipes r
     where r.restaurant_id = ${restaurantId} and r.kind = 'DISH' and r.sold_out_on is not null)`;

  /** Contas abertas: abriu, fechou, mudou (taxa), e os pedidos de cada uma (total da mesa). */
  const openTabs = sql`(
    select count(*) || '.' || coalesce(sum(t.version), 0) || '.' || coalesce(sum(x.n), 0) || '.' || coalesce(sum(x.v), 0)
      from table_tabs t
      cross join lateral (select count(*) as n, coalesce(sum(o.version), 0) as v from orders o where o.tab_id = t.id) x
     where t.restaurant_id = ${restaurantId} and t.status = 'OPEN')`;

  /**
   * Pagamentos das contas abertas, e os tirados. Conta por conta (`lateral`, pelo índice de
   * `tab_payments.tab_id`): com o RLS o planejador acha que metade das contas está aberta e, com um
   * `join` comum, lia todos os pagamentos do restaurante (validação da 020, A3.2).
   */
  const openTabPayments = sql`(
    select coalesce(sum(y.n), 0) || '.' || coalesce(sum(y.r), 0)
      from table_tabs t
      cross join lateral (
        select count(p.id) as n, count(x.id) as r
          from tab_payments p
          left join tab_payment_removals x on x.payment_id = p.id
         where p.tab_id = t.id) y
     where t.restaurant_id = ${restaurantId} and t.status = 'OPEN')`;

  /** Turno aberto: abriu, fechou, sangria, reforço e lançamento tirado. */
  const openCash = sql`coalesce((
    select s.id || '.' || s.version || '.' ||
           (select count(*) from cash_entries e where e.cash_session_id = s.id) || '.' ||
           (select count(*) from cash_entry_removals x join cash_entries e on e.id = x.entry_id where e.cash_session_id = s.id)
      from cash_sessions s
     where s.restaurant_id = ${restaurantId} and s.status = 'OPEN'), '-')`;

  /** Modo de conta (spec 021): o Lançar pedido e o Caixa mudam de forma quando o gerente troca. */
  const tabMode = sql`(select r.tab_mode::text from restaurants r where r.id = ${restaurantId})`;

  /** Uma conta: situação, versão, pedidos, pagamentos e tirados. */
  const tab = (tabId: string) => sql`(
    select t.status || '.' || t.version || '.' ||
           (select count(*) || '.' || coalesce(sum(o.version), 0) from orders o where o.tab_id = t.id) || '.' ||
           (select count(p.id) || '.' || count(x.id)
              from tab_payments p left join tab_payment_removals x on x.payment_id = p.id
             where p.tab_id = t.id)
      from table_tabs t
     where t.id = ${tabId} and t.restaurant_id = ${restaurantId})`;

  const parts = (p: StampParts): SQL[] => {
    switch (p.kind) {
      case "kitchen":
        return [activeOrders(p.lateBefore), soldOut];
      case "ready":
        return [activeOrders(null)];
      case "staff":
        return [activeOrders(null), openTabs, soldOut, tabMode];
      case "cash":
        return [openTabs, openTabPayments, openCash, tabMode];
      case "tab":
        return [tab(p.tabId)];
    }
  };

  return {
    async read(p) {
      const r = await tx.execute<{ stamp: string | null }>(
        sql`select md5(${sql.join(parts(p), sql` || '|' || `)}) as stamp`,
      );
      return r.rows[0]?.stamp ?? null;
    },
  };
}
