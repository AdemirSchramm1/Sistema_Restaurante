import { sql } from "drizzle-orm";
import type { ShellRepo } from "@/application/ports";
import type { TabMode } from "@/domain/ordering/tab-mode";
import type { Tx } from "../db";
import { countAtReorderPointSql, countNegativeBalanceSql } from "./report-repository";
import { unreviewedWeeksSql } from "./exception-review-repository";

/**
 * Casco das telas da equipe numa consulta (spec 020, FR-003): nome e fuso do restaurante e, para
 * quem pode ver, o Repor, o saldo negativo, as semanas sem revisão e o modo Comanda sem nenhuma
 * comanda (revisão da 021). Antes eram 4 idas em série.
 */
export function shellRepository(tx: Tx, restaurantId: string): ShellRepo {
  return {
    async read({ stock, reviews, cards }) {
      const r = await tx.execute(sql`
        select r.name, r.timezone, r.tab_mode,
               ${stock ? sql`(${countAtReorderPointSql(restaurantId)})` : sql`null::int`} as reorder_count,
               ${stock ? sql`(${countNegativeBalanceSql(restaurantId)})` : sql`null::int`} as negative_count,
               ${reviews ? sql`array(select w.week from (${unreviewedWeeksSql(restaurantId)}) w)` : sql`null::text[]`} as weeks,
               ${cards ? sql`(r.tab_mode = 'CARD' and not exists (select 1 from tab_cards c where c.restaurant_id = ${restaurantId}))` : sql`null::boolean`} as no_cards
          from restaurants r
         where r.id = ${restaurantId}`);
      const row = r.rows[0] as
        | {
            name: string;
            timezone: string;
            tab_mode: TabMode;
            reorder_count: number | null;
            negative_count: number | null;
            weeks: string[] | null;
            no_cards: boolean | null;
          }
        | undefined;
      if (!row) return null;
      return {
        name: row.name,
        timezone: row.timezone,
        tabMode: row.tab_mode,
        reorderCount: row.reorder_count,
        negativeCount: row.negative_count,
        unreviewedWeeks: row.weeks,
        noCards: row.no_cards,
      };
    },
  };
}
