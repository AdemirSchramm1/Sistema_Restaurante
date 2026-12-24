import type { AttemptLimiter, Clock } from "@/application/ports";
import { verdictOf } from "@/domain/access/attempt-limits";
import type { Db } from "../db/db";

/** Linhas cuja janela começou há mais que isto saem na próxima contagem (spec 023, FR-007). */
const KEEP = "1 day";

/**
 * Conta uma tentativa em cada chave numa consulta só (spec 028, FR-004): janela fixa por chave,
 * `INSERT … ON CONFLICT DO UPDATE` atômico, então vale entre instâncias e em rajadas paralelas. As
 * chaves entram em ordem (duas instâncias com as mesmas chaves não se travam uma à outra), e a mesma
 * consulta apaga as linhas vencidas há mais de 1 dia que não são destas chaves (antes, uma segunda
 * ida). A hora vem do relógio da aplicação; no `SET`, `r.*` são os valores antigos da linha.
 */
const CONSUME = `
  with input as (
    select * from unnest($1::text[], $3::int[]) as i(key, window_seconds)
  ), gc as (
    delete from rate_limits
     where window_started_at < $2::timestamptz - interval '${KEEP}' and key <> all($1::text[])
  ), up as (
    insert into rate_limits as r (key, window_started_at, count)
    select key, $2, 1 from input order by key
    on conflict (key) do update set
      window_started_at = case
        when r.window_started_at <= $2::timestamptz
          - (select window_seconds from input where input.key = r.key) * interval '1 second'
        then $2 else r.window_started_at end,
      count = case
        when r.window_started_at <= $2::timestamptz
          - (select window_seconds from input where input.key = r.key) * interval '1 second'
        then 1 else r.count + 1 end
    returning key, window_started_at, count
  )
  select key, window_started_at, count from up`;

/** Limitador de tentativas no PostgreSQL (spec 023; uma consulta por contagem desde a 028). */
export function pgAttemptLimiter(db: Db, clock: Clock): AttemptLimiter {
  const consumeAll: AttemptLimiter["consumeAll"] = async (entries) => {
    if (entries.length === 0) return { allowed: true, retryAfterSeconds: 0 };
    const now = clock.now();
    const { rows } = await db.$client.query<{ key: string; window_started_at: Date; count: number }>(
      CONSUME,
      [entries.map((e) => e.key), now, entries.map((e) => e.rule.windowSeconds)],
    );
    const byKey = new Map(rows.map((r) => [r.key, r]));
    return verdictOf(
      entries.map(({ key, rule }) => {
        const row = byKey.get(key)!;
        if (row.count <= rule.max) return { allowed: true, retryAfterSeconds: 0 };
        const endsAt = row.window_started_at.getTime() + rule.windowSeconds * 1000;
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((endsAt - now.getTime()) / 1000)) };
      }),
    );
  };
  return {
    consumeAll,
    consume: (key, rule) => consumeAll([{ key, rule }]),
    async release(key) {
      await db.$client.query("update rate_limits set count = greatest(count - 1, 0) where key = $1", [key]);
    },
    async reset(key) {
      await db.$client.query("delete from rate_limits where key = $1", [key]);
    },
  };
}
