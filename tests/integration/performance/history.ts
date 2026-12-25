import { ownerTestDb } from "../harness";

/**
 * Tabelas que crescem com o uso do restaurante. Com o planejador real (`explainingEnv` com
 * `realPlanner`), ler inteira uma tabela pequena e fixa (mesas, cardápio, papéis) é o certo; ler
 * inteira uma destas é o plano ruim que só aparece com volume (validação da 020, A3.2).
 *
 * Ficam de fora os pagamentos e as sangrias e reforços tirados (`tab_payment_removals`,
 * `cash_entry_removals`): são raros (no histórico, 365 e 730 num ano), e o planejador os lê inteiros
 * só enquanto isso custa menos que o índice. Ele estima certo (o filtro é por uuid, `leakproof`) e
 * troca sozinho: com 2.730 sangrias tiradas a lista do turno já usa `cash_entry_removals_entry`
 * (medido em 2026-12-25). As outras foram lidas inteiras por estimativa errada do RLS.
 */
export const GROWING_TABLES = [
  "orders",
  "order_lines",
  "order_status_events",
  "menu_accesses",
  "table_tabs",
  "tab_events",
  "tab_payments",
  "cash_sessions",
  "cash_entries",
  "cash_counts",
  "audit_log",
] as const;

/** Leituras inteiras só das tabelas que crescem ("tabela ← consulta"). */
export function growingScans(scans: string[]): string[] {
  return scans.filter((s) => GROWING_TABLES.some((t) => s.startsWith(`${t} ←`)));
}

/** Dia do relógio dos testes (`FixedClock`): o histórico fica todo antes dele. */
const TODAY = "2026-10-31";

export type HistoryInput = {
  restaurantId: string;
  /** Mesa dos pedidos e das contas do modo mesa. */
  tableId: string;
  /** Comandas do histórico: com elas, as contas são das comandas (modo Comanda, spec 021). */
  cardIds?: string[];
  waiterId: string;
  cashierId: string;
  /** Dias de histórico, um turno do caixa fechado por dia, antes de 2026-10-31 (o relógio dos testes). */
  days?: number;
  /** Contas fechadas por dia, cada uma com um pedido pelo QR code e um da equipe. */
  tabsPerDay?: number;
};

/**
 * Meses de movimento já encerrado, gravados direto no banco: por dia, um turno do caixa fechado com
 * reforços (alguns tirados) e contagem, e as contas fechadas dele, cada uma com acesso ao cardápio,
 * dois pedidos entregues (um cancelado a cada dez), linhas, histórico, pagamento e eventos da conta;
 * mais a trilha de auditoria do período. O caixa do restaurante tem de estar fechado: o turno aberto
 * de hoje é aberto pelo teste depois. Com os padrões, um ano: 365 turnos, 7.300 contas, 14.600
 * pedidos, 3.650 reforços e 36.500 linhas de auditoria. Um pagamento e dois reforços tirados por dia.
 */
export async function addHistory(input: HistoryInput): Promise<void> {
  const { restaurantId, tableId, waiterId, cashierId } = input;
  const days = input.days ?? 365;
  const tabsPerDay = input.tabsPerDay ?? 20;
  const cards = input.cardIds ?? [];
  const db = ownerTestDb().$client;
  const line = (
    await db.query(
      `select r.id as recipe_id, v.id as version_id
         from recipes r join recipe_versions v on v.recipe_id = r.id
        where r.restaurant_id = $1 order by v.number desc limit 1`,
      [restaurantId],
    )
  ).rows[0] as { recipe_id: string; version_id: string } | undefined;
  if (!line) throw new Error("restaurante sem produto para o histórico");

  const day = TODAY;
  for (let back = days; back >= 1; back--) {
    const session = (
      await db.query(
        `insert into cash_sessions (id, restaurant_id, created_at, created_by, updated_at, status, business_day,
                                    opened_at, opened_by, opening_float, client_request_id)
         values (gen_random_uuid(), $1, $3::date - $4::int + time '10:00', $2, $3::date - $4::int + time '10:00',
                 'OPEN', $3::date - $4::int, $3::date - $4::int + time '10:00', $2, 0, gen_random_uuid())
         returning id`,
        [restaurantId, cashierId, day, back],
      )
    ).rows[0].id as string;
    await db.query(
      `with g as materialized (
         select n, gen_random_uuid() as tab_id, gen_random_uuid() as access_id, gen_random_uuid() as qr_order,
                gen_random_uuid() as staff_order,
                ($5::date - $6::int + time '11:00' + n * interval '10 minutes')::timestamptz as at,
                case when cardinality($7::uuid[]) > 0 then ($7::uuid[])[1 + n % cardinality($7::uuid[])] end as card_id
           from generate_series(1, $8::int) n),
       tabs as (
         insert into table_tabs (id, restaurant_id, created_at, created_by, updated_at, opened_at, table_id, card_id,
                                 status, closed_at, closed_by, closed_day, subtotal, service_charge, total,
                                 cash_session_id)
         select tab_id, $1, at, $3, at + interval '1 hour', at, case when card_id is null then $2::uuid end, card_id,
                'CLOSED', at + interval '1 hour', $4, $5::date - $6::int, 20, 0, 20, $9
           from g returning 1),
       accesses as (
         insert into menu_accesses (id, restaurant_id, created_at, table_id, card_id, token_hash, opened_at, expires_at,
                                    kind)
         select access_id, $1, at, case when card_id is null then $2::uuid end, card_id, md5(access_id::text), at,
                at + interval '20 minutes', 'QR'
           from g returning 1),
       o as (
         insert into orders (id, restaurant_id, created_at, created_by, table_id, card_id, menu_access_id,
                             client_request_id, business_day, number, status, cancel_reason, total, submitted_at,
                             status_changed_at, version, tab_id, source, placed_by)
         select o.id, $1, g.at, o.by, case when o.source = 'QR' and g.card_id is not null then null else $2::uuid end,
                g.card_id, o.access, gen_random_uuid(), $5::date - $6::int, 1000 + o.k * $8::int + g.n,
                case when g.n % 10 = 0 and o.k = 1 then 'CANCELLED' else 'DELIVERED' end::order_status,
                case when g.n % 10 = 0 and o.k = 1 then 'CUSTOMER_GAVE_UP' end::order_cancel_reason,
                10, g.at, g.at + interval '30 minutes', 3, g.tab_id, o.source::order_source, o.by
           from g cross join lateral (values (g.qr_order, 0, 'QR', g.access_id, null::uuid),
                                             (g.staff_order, 1, 'STAFF', null::uuid, $3::uuid))
                o(id, k, source, access, by)
         returning id, created_at, status),
       lines as (
         insert into order_lines (id, restaurant_id, created_at, order_id, position, recipe_id, recipe_version_id,
                                  quantity, base_price, unit_price)
         select gen_random_uuid(), $1, created_at, id, 1, $10, $11, 1, 10, 10 from o returning 1),
       events as (
         insert into order_status_events (id, restaurant_id, created_at, created_by, order_id, from_status, to_status,
                                          reason, user_id, at)
         select gen_random_uuid(), $1, created_at, $3, id, 'RECEIVED', status,
                case when status = 'CANCELLED' then 'CUSTOMER_GAVE_UP'::order_cancel_reason end, $3, created_at
           from o returning 1),
       tab_history as (
         insert into tab_events (id, restaurant_id, created_at, created_by, tab_id, kind, user_id, at)
         select gen_random_uuid(), $1, at + e.d, e.by, tab_id, e.kind::tab_event_kind, e.by, at + e.d
           from g cross join lateral (values ('OPENED', null::uuid, interval '0'),
                                             ('PAYMENT_ADDED', $4::uuid, interval '50 minutes'),
                                             ('CLOSED', $4::uuid, interval '1 hour')) e(kind, by, d)
         returning 1)
       insert into tab_payments (id, restaurant_id, created_at, created_by, tab_id, method, amount, client_request_id,
                                 cash_session_id)
       select gen_random_uuid(), $1, at + interval '50 minutes', $4, tab_id, 'PIX', 20, gen_random_uuid(), $9
         from g`,
      [
        restaurantId,
        tableId,
        waiterId,
        cashierId,
        day,
        back,
        cards,
        tabsPerDay,
        session,
        line.recipe_id,
        line.version_id,
      ],
    );
    await db.query(
      `with e as (
         insert into cash_entries (id, restaurant_id, created_at, created_by, cash_session_id, kind, amount,
                                   client_request_id)
         select gen_random_uuid(), $1, now(), $2, $3, 'SUPPLY', 10, gen_random_uuid() from generate_series(1, 10)
         returning id),
       removed_entries as (
         insert into cash_entry_removals (id, restaurant_id, created_at, created_by, entry_id)
         select gen_random_uuid(), $1, now(), $2, id from e limit 2 returning 1)
       insert into tab_payment_removals (id, restaurant_id, created_at, created_by, payment_id, cash_session_id)
       select gen_random_uuid(), $1, now(), $2, p.id, $3
         from tab_payments p where p.cash_session_id = $3 limit 1`,
      [restaurantId, cashierId, session],
    );
    await db.query(
      `with c as (
         insert into cash_counts (id, restaurant_id, created_at, created_by, cash_session_id, counted, session_version)
         values (gen_random_uuid(), $1, now(), $2, $3, 0, 1) returning id)
       update cash_sessions s
          set status = 'CLOSED', closed_at = s.opened_at + interval '12 hours', closed_by = $2, expected = 0,
              counted = 0, difference = 0, kept = 0, service_charge = 0, closing_count_id = c.id,
              close_note = null, updated_at = s.opened_at + interval '12 hours', version = s.version + 1
         from c where s.id = $3`,
      [restaurantId, cashierId, session],
    );
  }
  await db.query(
    `insert into audit_log (id, restaurant_id, entity, entity_id, action, changes, user_id, occurred_at, origin)
     select gen_random_uuid(), $1, 'orders', gen_random_uuid(), 'UPDATE', '{}', case when n % 2 = 0 then $2 else $3 end::uuid,
            timestamptz '2026-10-31 00:00Z' - n * ($4::int * interval '1 day' / ($4::int * 100)), '{}'
       from generate_series(1, $4::int * 100) n`,
    [restaurantId, waiterId, cashierId, days],
  );
}
