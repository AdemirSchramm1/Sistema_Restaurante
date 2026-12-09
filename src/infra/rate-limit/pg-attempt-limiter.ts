import type { AttemptLimiter, Clock } from "@/application/ports";
import type { Db } from "../db/db";

/** Linhas cuja janela começou há mais que isto saem na próxima janela nova (FR-007). */
const KEEP = "1 day";

/**
 * Limitador de tentativas no PostgreSQL (spec 023): janela fixa por chave, contagem atômica num só
 * `INSERT … ON CONFLICT DO UPDATE`, então vale entre instâncias e em rajadas paralelas. A hora vem do
 * relógio da aplicação; no `SET`, `r.*` são os valores antigos da linha.
 */
export function pgAttemptLimiter(db: Db, clock: Clock): AttemptLimiter {
  return {
    async consume(key, rule) {
      const now = clock.now();
      const { rows } = await db.$client.query<{ window_started_at: Date; count: number }>(
        `insert into rate_limits as r (key, window_started_at, count) values ($1, $2, 1)
         on conflict (key) do update set
           window_started_at = case when r.window_started_at <= $2::timestamptz - $3 * interval '1 second'
             then $2 else r.window_started_at end,
           count = case when r.window_started_at <= $2::timestamptz - $3 * interval '1 second'
             then 1 else r.count + 1 end
         returning window_started_at, count`,
        [key, now, rule.windowSeconds],
      );
      const row = rows[0]!;
      if (row.count === 1)
        await db.$client.query(
          `delete from rate_limits where window_started_at < $1::timestamptz - interval '${KEEP}'`,
          [now],
        );
      if (row.count <= rule.max) return { allowed: true, retryAfterSeconds: 0 };
      const endsAt = row.window_started_at.getTime() + rule.windowSeconds * 1000;
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((endsAt - now.getTime()) / 1000)) };
    },
    async release(key) {
      await db.$client.query("update rate_limits set count = greatest(count - 1, 0) where key = $1", [key]);
    },
    async reset(key) {
      await db.$client.query("delete from rate_limits where key = $1", [key]);
    },
  };
}
