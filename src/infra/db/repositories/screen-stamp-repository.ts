import { sql, type SQL } from "drizzle-orm";
import type { ScreenStampRepo, StampParts } from "@/application/ports";
import type { Tx } from "../db";

/**
 * Carimbo das telas que se atualizam sozinhas (spec 020, US4): uma consulta, só por índice, sobre o
 * que está em aberto (pedidos na cozinha, contas abertas, turno aberto) e sobre o que a tela mostra
 * sem estar em aberto (mesas, configuração do restaurante, cardápio; validação 020, A3.3). Conta e
 * soma de versões, e não o maior horário: uma transação que grava antes e confirma depois ainda muda
 * a conta.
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

  /**
   * Turno aberto: abriu, fechou, sangria, reforço e lançamento tirado. Os tirados vêm lançamento por
   * lançamento do turno (pelo índice de `cash_entry_removals.entry_id`): com um `join`, o planejador lia
   * todos os tirados do histórico do restaurante (revalidação da A3.3).
   */
  const openCash = sql`coalesce((
    select s.id || '.' || s.version || '.' ||
           (select count(*) || '.' ||
                   coalesce(sum((select count(*) from cash_entry_removals x where x.entry_id = e.id)), 0)
              from cash_entries e
             where e.cash_session_id = s.id)
      from cash_sessions s
     where s.restaurant_id = ${restaurantId} and s.status = 'OPEN'), '-')`;

  /**
   * Configuração do restaurante: modo de conta (spec 021, o Lançar pedido e o Caixa mudam de forma),
   * taxa de serviço (Caixa e conta) e "Recebendo pedidos pelo QR code". Toda mudança sobe a versão.
   */
  const restaurant = sql`(select r.version::text from restaurants r where r.id = ${restaurantId})`;

  /** Mesas: nome, criada ou inativada (o nome aparece em todas as telas). */
  const tables = sql`(
    select count(*) || '.' || coalesce(sum(d.version), 0)
      from dining_tables d
     where d.restaurant_id = ${restaurantId})`;

  /** Turno aberto ou não: sem turno a conta bloqueia o pagamento. Sangria e reforço não mudam a conta. */
  const cashOpen = sql`coalesce((
    select s.id::text from cash_sessions s where s.restaurant_id = ${restaurantId} and s.status = 'OPEN'), '-')`;

  /**
   * Cardápio do Lançar pedido: produtos (preço, adicionais e retiradas sobem a versão; ordem, seção e
   * foto não sobem, por isso entram aqui), seções e adicionais. Esgotado fica em `soldOut`. O adicional
   * também sai do cardápio quando o item ou o preparo dele é inativado, sem subir a versão do adicional:
   * entram os adicionais indisponíveis (revalidação da A3.3).
   */
  const menu = sql`(
    coalesce((
      select string_agg(r.id::text || '.' || r.version || '.' || r.active || '.' || coalesce(r.menu_section_id::text, '-') ||
                        '.' || r.menu_position || '.' || coalesce(r.photo_base, '-'), ',' order by r.id)
        from recipes r
       where r.restaurant_id = ${restaurantId} and r.kind = 'DISH'), '') || '|' ||
    coalesce((
      select string_agg(s.id::text || '.' || s.version || '.' || s.position, ',' order by s.id)
        from menu_sections s
       where s.restaurant_id = ${restaurantId}), '') || '|' ||
    (select count(*) || '.' || coalesce(sum(a.version), 0) || '.' ||
            coalesce(string_agg(a.id::text, ',' order by a.id) filter (where not coalesce(i.active, c.active)), '')
       from addons a
       left join items i on i.id = a.item_id
       left join recipes c on c.id = a.sub_recipe_id
      where a.restaurant_id = ${restaurantId}))`;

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
        return [activeOrders(p.lateBefore), soldOut, tables];
      case "ready":
        return [activeOrders(null), tables];
      case "staff":
        return [activeOrders(null), openTabs, soldOut, restaurant, tables, menu];
      case "cash":
        return [openTabs, openTabPayments, openCash, restaurant, tables];
      case "tab":
        return [tab(p.tabId), restaurant, cashOpen, tables];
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
