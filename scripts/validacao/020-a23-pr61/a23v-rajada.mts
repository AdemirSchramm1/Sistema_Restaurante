// Extra do item 2: derrubar TODAS as conexões do app de uma vez, 5 vezes, com 40 transações em paralelo rodando.
import { createDb, withTenantTx } from "/home/user/Sistema_Restaurante/src/infra/db/db";
import { sql } from "drizzle-orm";
import pg from "pg";
const BASE = "localhost:5432/restaurante_test"; const R = process.env.R!;
const db = createDb(`postgres://app_login_test:app_login_test@${BASE}`, 10); const pool = db.$client;
const admin = new pg.Client(`postgres://postgres:postgres@${BASE}`); await admin.connect();
const loose: string[] = []; process.on("uncaughtException", (e) => loose.push(String(e))); process.on("unhandledRejection", (e) => loose.push(String(e)));
const warnings: string[] = []; process.on("warning", (w) => warnings.push(w.name));
const srv = async () => (await admin.query("select count(*)::int n from pg_stat_activity where usename='app_login_test'")).rows[0].n;
let ok = 0, fail = 0, maxPool = 0, maxSrv = 0, stop = false, killedTotal = 0; const killedPids = new Set<number>(); const pidsAfter = new Set<number>(); let phase = "carga";
const worker = async () => { while (!stop) { try { const p = await withTenantTx(db, R, async (tx: any) => (await tx.execute(sql`select pg_backend_pid() pid, pg_sleep(0.02)`)).rows[0].pid); ok++; if (phase === "depois") pidsAfter.add(p); } catch { fail++; } maxPool = Math.max(maxPool, pool.totalCount); } };
const ws = Array.from({ length: 40 }, worker);
let busy = false; const mon = setInterval(async () => { if (busy) return; busy = true; maxSrv = Math.max(maxSrv, await srv()); busy = false; }, 10);
for (let i = 0; i < 5; i++) {
  await new Promise((r) => setTimeout(r, 400));
  const k = await admin.query("select pid, pg_terminate_backend(pid) from pg_stat_activity where usename='app_login_test'");
  k.rows.forEach((r) => killedPids.add(r.pid)); killedTotal += k.rowCount!;
}
await new Promise((r) => setTimeout(r, 400)); phase = "depois"; const okBefore = ok, failBefore = fail;
await new Promise((r) => setTimeout(r, 1000)); stop = true; await Promise.all(ws); clearInterval(mon);
console.log(`5 rajadas, ${killedTotal} conexões derrubadas | transações ok ${ok}, com erro tratado ${fail} | no último 1 s (sem quedas): ok ${ok - okBefore}, erros ${fail - failBefore}`);
console.log(`máx. no pool ${maxPool}, máx. no servidor ${maxSrv} | pids derrubados que voltaram a atender ${[...pidsAfter].filter((p) => killedPids.has(p)).length} | erros soltos ${loose.length} | avisos ${JSON.stringify(warnings)}`);
console.log(`fim: pool total=${pool.totalCount} idle=${pool.idleCount} waiting=${pool.waitingCount}, servidor ${await srv()}`);
await pool.end(); await admin.end();
