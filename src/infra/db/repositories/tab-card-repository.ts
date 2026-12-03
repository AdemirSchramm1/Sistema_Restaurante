import { and, asc, between, eq, sql, type SQL } from "drizzle-orm";
import type { TabCardRepo, TabCardRow } from "@/application/ordering/ports";
import type { Audit } from "@/application/access/ports";
import { d } from "@/domain/shared/decimal";
import { err, ok } from "@/domain/shared/result";
import type { Tx } from "../db";
import { tabCards } from "../schema";

/**
 * Comandas (spec 021, data-model.md). A lista e a busca leem a conta aberta e o total dela na mesma
 * consulta (índice único `table_tabs_one_open_card`); o código do QR code só sai em `codes`.
 */
export function tabCardRepository(tx: Tx, restaurantId: string): TabCardRepo {
  async function rows(where: SQL): Promise<TabCardRow[]> {
    const r = await tx.execute<{
      id: string;
      number: number;
      active: boolean;
      version: number;
      tab_id: string | null;
      opened_at: string | null;
      total: string | null;
    }>(sql`
      select c.id, c.number, c.active, c.version, t.id as tab_id, t.opened_at,
             (select coalesce(sum(o.total), 0)::text from orders o
               where o.tab_id = t.id and o.status <> 'CANCELLED') as total
        from tab_cards c
        left join table_tabs t on t.restaurant_id = c.restaurant_id and t.card_id = c.id and t.status = 'OPEN'
       where c.restaurant_id = ${restaurantId} and ${where}
       order by c.number`);
    return r.rows.map((row) => ({
      id: row.id,
      number: row.number,
      active: row.active,
      version: row.version,
      openTab: row.tab_id
        ? { id: row.tab_id, openedAt: new Date(row.opened_at!), total: d(row.total!) }
        : null,
    }));
  }

  async function optimistic(
    id: string,
    version: number,
    set: Partial<typeof tabCards.$inferInsert>,
    audit: Audit,
  ) {
    const r = await tx
      .update(tabCards)
      .set({ ...set, version: version + 1, updatedAt: audit.at, updatedBy: audit.by })
      .where(and(eq(tabCards.id, id), eq(tabCards.version, version)))
      .returning({ id: tabCards.id });
    if (r.length) return ok(undefined);
    const exists = await tx.select({ id: tabCards.id }).from(tabCards).where(eq(tabCards.id, id));
    return exists.length ? err("STALE_RECORD") : err("NOT_FOUND");
  }

  return {
    async insertMissing(cards, audit) {
      const r = await tx
        .insert(tabCards)
        .values(
          cards.map((c) => ({
            id: c.id,
            restaurantId,
            number: c.number,
            qrToken: c.qrToken,
            qrRotatedAt: audit.at,
            createdAt: audit.at,
            createdBy: audit.by,
            updatedAt: audit.at,
            updatedBy: audit.by,
          })),
        )
        .onConflictDoNothing({ target: [tabCards.restaurantId, tabCards.number] })
        .returning({ number: tabCards.number });
      return r.map((x) => x.number).sort((a, b) => a - b);
    },
    list: () => rows(sql`true`),
    async find(by) {
      const [r] = await rows("code" in by ? sql`c.qr_token = ${by.code}` : sql`c.number = ${by.number}`);
      return r ?? null;
    },
    async get(id) {
      const [r] = await tx
        .select({
          id: tabCards.id,
          number: tabCards.number,
          active: tabCards.active,
          version: tabCards.version,
        })
        .from(tabCards)
        .where(eq(tabCards.id, id));
      return r ?? null;
    },
    setActive: (id, active, version, audit) => optimistic(id, version, { active }, audit),
    rotateQr: (id, qrToken, version, audit) =>
      optimistic(id, version, { qrToken, qrRotatedAt: audit.at }, audit),
    codes: (from, to) =>
      tx
        .select({
          id: tabCards.id,
          number: tabCards.number,
          qrToken: tabCards.qrToken,
          active: tabCards.active,
        })
        .from(tabCards)
        .where(between(tabCards.number, from, to))
        .orderBy(asc(tabCards.number)),
  };
}
