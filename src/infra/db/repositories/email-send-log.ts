import { sql } from "drizzle-orm";
import type { Clock, EmailSendLog, IdGenerator } from "@/application/ports";
import { EMAIL_CONFIRMATION_LIMIT, emailConfirmationWindowStart } from "@/domain/access/email-confirmation";
import type { Db } from "../db";

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Registro dos e-mails de confirmação (spec 025, R4). A trava por endereço
 * (`pg_advisory_xact_lock`) faz a conta e a gravação valerem juntas: pedidos ao mesmo tempo esperam um
 * pelo outro e nunca passam do limite.
 */
export function emailSendLog(db: Db, clock: Clock, ids: IdGenerator): EmailSendLog {
  return {
    async tryRecordConfirmation(raw) {
      const email = normalize(raw);
      const now = clock.now();
      const since = emailConfirmationWindowStart(now);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"email_sends:" + email}))`);
        const r = await tx.execute(sql`
          insert into email_sends (id, email, kind, sent_at)
          select ${ids.next()}, ${email}, 'CONFIRMATION', ${now}
          where (select count(*) from email_sends
                 where email = ${email} and kind = 'CONFIRMATION' and sent_at > ${since}) < ${EMAIL_CONFIRMATION_LIMIT}
          returning id`);
        return r.rows.length === 1;
      });
    },
    async confirmationsInWindow(raw) {
      const since = emailConfirmationWindowStart(clock.now());
      const r = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from email_sends
        where email = ${normalize(raw)} and kind = 'CONFIRMATION' and sent_at > ${since}`);
      // `count(*)` sempre devolve uma linha.
      return (r.rows[0] as { n: number }).n;
    },
  };
}
