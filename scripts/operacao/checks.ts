/**
 * Checagens do simulado de restauração e da conferência do backup (docs/sistema/07-operacao.md).
 *
 * `runChecks` conta, por restaurante, o que foi criado até o corte: pedidos (e a soma do total),
 * contas, pagamentos, lançamentos do caixa, registros da auditoria e o livro do estoque. Como esses
 * registros só são inseridos (pedido muda só de status; o resto é só inserção), o banco de agora
 * filtrado pelo corte tem de bater com uma cópia do passado filtrada pelo mesmo corte.
 *
 * Também confere, no banco inteiro, se o saldo projetado (`stock_balances`) é a soma do livro.
 *
 * Roda com o papel dono (ignora o RLS e enxerga todos os restaurantes). Só lê.
 */

/** O mínimo de `pg.Client`/`pg.Pool` usado aqui. */
export type Queryable = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

export type CheckRow = { restaurantId: string; check: string; value: string };
export type BalanceMismatch = { restaurantId: string; itemId: string; projected: string; ledger: string };
export type Difference = {
  restaurantId: string;
  check: string;
  production: string | null;
  restored: string | null;
};

/** Cada checagem: nome, tabela e o valor agregado (sempre texto, para comparar decimal exato). */
const TOTALS: Array<{ check: string; table: string; value: string; at?: string }> = [
  { check: "restaurante", table: "restaurants", value: "count(*)" },
  { check: "pedidos", table: "orders", value: "count(*)" },
  { check: "pedidos_valor", table: "orders", value: "sum(total)" },
  { check: "contas", table: "table_tabs", value: "count(*)" },
  { check: "pagamentos", table: "tab_payments", value: "count(*)" },
  { check: "pagamentos_valor", table: "tab_payments", value: "sum(amount)" },
  { check: "pagamentos_removidos", table: "tab_payment_removals", value: "count(*)" },
  { check: "caixa_lancamentos", table: "cash_entries", value: "count(*)" },
  { check: "estoque_movimentos", table: "stock_movements", value: "count(*)" },
  { check: "estoque_soma", table: "stock_movements", value: "sum(quantity)" },
  { check: "auditoria", table: "audit_log", value: "count(*)", at: "occurred_at" },
];

const totalsSql = TOTALS.map(
  (t) =>
    `select ${t.table === "restaurants" ? "id" : "restaurant_id"}::text as restaurant_id,
            '${t.check}' as check, ${t.value}::text as value
       from ${t.table} where ${t.at ?? "created_at"} <= $1 group by 1`,
).join("\nunion all\n");

const integritySql = `
  select coalesce(b.restaurant_id, l.restaurant_id)::text as restaurant_id,
         coalesce(b.item_id, l.item_id)::text as item_id,
         coalesce(b.quantity, 0)::text as projected,
         coalesce(l.total, 0)::text as ledger
    from stock_balances b
    full join (select restaurant_id, item_id, sum(quantity) as total
                 from stock_movements group by 1, 2) l on l.item_id = b.item_id
   where coalesce(b.quantity, 0) <> coalesce(l.total, 0)
   order by 1, 2`;

export async function runChecks(
  db: Queryable,
  cutoff: Date,
): Promise<{ totals: CheckRow[]; integrity: BalanceMismatch[] }> {
  const totals = (await db.query(`${totalsSql}\norder by 1, 2`, [cutoff])).rows.map((r) => ({
    restaurantId: String(r.restaurant_id),
    check: String(r.check),
    value: String(r.value),
  }));
  const integrity = (await db.query(integritySql)).rows.map((r) => ({
    restaurantId: String(r.restaurant_id),
    itemId: String(r.item_id),
    projected: String(r.projected),
    ledger: String(r.ledger),
  }));
  return { totals, integrity };
}

/** Diferenças entre a produção e a cópia restaurada, na ordem restaurante, checagem. */
export function compareTotals(production: CheckRow[], restored: CheckRow[]): Difference[] {
  const key = (r: CheckRow) => `${r.restaurantId}|${r.check}`;
  const prod = new Map(production.map((r) => [key(r), r]));
  const rest = new Map(restored.map((r) => [key(r), r]));
  const keys = [...new Set([...prod.keys(), ...rest.keys()])].sort();
  const out: Difference[] = [];
  for (const k of keys) {
    const p = prod.get(k);
    const r = rest.get(k);
    if (p?.value === r?.value) continue;
    const any = (p ?? r)!;
    out.push({
      restaurantId: any.restaurantId,
      check: any.check,
      production: p?.value ?? null,
      restored: r?.value ?? null,
    });
  }
  return out;
}
