// Validação A2.3 do PR #61, itens 1 e 2. Rodar da raiz do repo: npx tsx <este arquivo>
// Banco: restaurante_test (migrado pelos testes de integração), login app_login_test (RLS ligado).
import { createDb, withTenantTx as withTenantTxMain } from "/home/user/Sistema_Restaurante/src/infra/db/db";
import * as schema from "/home/user/Sistema_Restaurante/src/infra/db/schema";
import { drizzle } from "drizzle-orm/node-postgres";
// Controle negativo: OLD=1 usa a versão de antes do #61 (git show 7abc62e^1:src/infra/db/db.ts), copiada aqui.
async function withTenantTxOld<T>(db: any, restaurantId: string, fn: (tx: any) => Promise<T>): Promise<T> {
  const client = await db.$client.connect();
  let destroy = false;
  try {
    await client.query(`begin; select set_config('app.restaurant_id', '${restaurantId}', true)`);
    const r = await fn(drizzle(client, { schema }) as any);
    await client.query("commit");
    return r;
  } catch (e) {
    await client.query("rollback").catch(() => { destroy = true; });
    throw e;
  } finally {
    client.release(destroy);
  }
}
const withTenantTx = process.env.OLD ? withTenantTxOld : withTenantTxMain;
console.log("versão:", process.env.OLD ? "ANTES do #61 (controle)" : "main");
import { sql } from "drizzle-orm";
import pg from "pg";
const BASE = "localhost:5432/restaurante_test";
const R = process.env.R!; // id de um restaurante existente
const db = createDb(`postgres://app_login_test:app_login_test@${BASE}`, 10);
const pool = db.$client;
const admin = new pg.Client(`postgres://postgres:postgres@${BASE}`); await admin.connect();

// Erros soltos no processo e avisos
const loose: string[] = [];
process.on("uncaughtException", (e) => loose.push("uncaughtException: " + (e as Error).message));
process.on("unhandledRejection", (e) => loose.push("unhandledRejection: " + (e as Error)?.message));
const warnings: string[] = []; process.on("warning", (w) => warnings.push(w.name + ": " + w.message));

// Espião: o que withTenantTx passa a release() e quantos ouvintes de "error" a conexão tem na hora
const releases: { arg: unknown; errListeners: number; pid: number }[] = [];
let removed = 0; let errorEvents = 0; pool.on("remove", () => removed++);
const origConnect = pool.connect.bind(pool);
(pool as any).connect = async (...a: any[]) => {
  const c: any = await (origConnect as any)(...a);
  const rel = c.release; const emit = c.emit.bind(c);
  c.emit = (ev: string, ...x: any[]) => { if (ev === "error") errorEvents++; return emit(ev, ...x); };
  c.release = (arg?: unknown) => { releases.push({ arg, errListeners: c.listenerCount("error"), pid: c.processID }); return rel(arg); };
  return c;
};

const tag = () => "a23v-" + Math.random().toString(36).slice(2);
const kept = async (t: string) => (await admin.query("select count(*)::int n from audit_log where entity = $1", [t])).rows[0].n;
const serverConns = async () => (await admin.query("select count(*)::int n from pg_stat_activity where usename='app_login_test'")).rows[0].n;
const ins = (tx: any, t: string) => tx.execute(sql`insert into audit_log (id, restaurant_id, entity, action, changes, occurred_at, origin) values (gen_random_uuid(), ${R}, ${t}, 'CREATE', '{}'::jsonb, now(), '{}'::jsonb)`);
const pidOf = async (tx: any) => (await tx.execute(sql`select pg_backend_pid() pid`)).rows[0].pid as number;
const kill = (pid: number) => admin.query("select pg_terminate_backend($1)", [pid]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const killed = new Set<number>();

type Case = (tx: any, t: string) => Promise<unknown>;
const cases: Record<string, Case> = {
  "1a no meio de uma consulta (pg_sleep(2), queda aos 100 ms)": async (tx, t) => { await ins(tx, t); const pid = await pidOf(tx); killed.add(pid); setTimeout(() => kill(pid), 100); await tx.execute(sql`select pg_sleep(2)`); },
  "1b entre duas consultas, fn espera 300 ms antes da 2ª": async (tx, t) => { await ins(tx, t); const pid = await pidOf(tx); killed.add(pid); await kill(pid); await sleep(300); await tx.execute(sql`select 2`); },
  "1b' entre duas consultas, 2ª logo em seguida (sem espera)": async (tx, t) => { await ins(tx, t); const pid = await pidOf(tx); killed.add(pid); await kill(pid); await tx.execute(sql`select 2`); },
  "1c logo antes do commit, fn espera 300 ms e retorna": async (tx, t) => { await ins(tx, t); const pid = await pidOf(tx); killed.add(pid); await kill(pid); await sleep(300); return "ok"; },
  "1c' logo antes do commit, fn retorna na hora": async (tx, t) => { await ins(tx, t); const pid = await pidOf(tx); killed.add(pid); await kill(pid); return "ok"; },
  "1c'' commit falha por idle_in_transaction_session_timeout": async (tx, t) => { await ins(tx, t); killed.add(await pidOf(tx)); await tx.execute(sql`set local idle_in_transaction_session_timeout = '100ms'`); await sleep(400); return "ok"; },
};

console.log("ITEM 1");
for (const [name, fn] of Object.entries(cases)) {
  const t = tag(); const before = { loose: loose.length, rel: releases.length, removed, ev: errorEvents };
  const t0 = Date.now(); let out: string;
  try { await withTenantTx(db, R, (tx) => fn(tx, t)); out = "SUCESSO (não devia)"; }
  catch (e) { out = `erro tratado: ${(e as any).code ?? ""} ${(e as Error).message.split("\n")[0].slice(0, 90)}`; }
  const ms = Date.now() - t0; await sleep(300);
  const r = releases.slice(before.rel);
  console.log(`- ${name}\n    ação: ${out} (${ms} ms)\n    linha gravada no fn ficou no banco: ${await kept(t)}\n    release(): ${JSON.stringify(r.map((x) => x.arg === true ? true : x.arg === undefined ? "undefined" : String(x.arg)))}, ouvintes de error no release: ${r.map((x) => x.errListeners)}\n    eventos error na conexão: ${errorEvents - before.ev} | removidas do pool: ${removed - before.removed} | erros soltos: ${loose.length - before.loose} | pool total=${pool.totalCount} idle=${pool.idleCount} | conexões no servidor: ${await serverConns()}`);
}

console.log("\nITEM 2: 50 quedas seguidas (rodízio dos 6 momentos)");
const fns = Object.values(cases); let handled = 0, success = 0, keptRows = 0; const b2 = { loose: loose.length, rel: releases.length, removed };
for (let i = 0; i < 50; i++) {
  const t = tag();
  try { await withTenantTx(db, R, (tx) => fns[i % fns.length](tx, t)); success++; } catch { handled++; }
  keptRows += await kept(t);
}
await sleep(300);
const r2 = releases.slice(b2.rel);
console.log(`  erros tratados ${handled}/50, sucessos ${success}, linhas que ficaram ${keptRows}, release(true) ${r2.filter((x) => x.arg === true).length}/50, release sem true ${r2.filter((x) => x.arg !== true).length}, removidas do pool ${removed - b2.removed}, erros soltos ${loose.length - b2.loose}`);
console.log(`  depois: pool total=${pool.totalCount} idle=${pool.idleCount} waiting=${pool.waitingCount}, servidor ${await serverConns()}`);

// Carga normal: 300 transações, 40 por vez, medindo o máximo de conexões
let maxPool = 0, maxServer = 0, ok = 0, fail = 0; const seenPids = new Set<number>();
let busy = false; const watch = setInterval(async () => { maxPool = Math.max(maxPool, pool.totalCount); if (busy) return; busy = true; maxServer = Math.max(maxServer, await serverConns()); busy = false; }, 5);
const t0 = Date.now();
for (let w = 0; w < 300 / 40; w++) {
  await Promise.all(Array.from({ length: 40 }, async () => {
    try { const r = await withTenantTx(db, R, async (tx) => { const x = (await tx.execute(sql`select pg_backend_pid() pid, current_setting('app.restaurant_id') r, pg_sleep(0.01)`)).rows[0]; return x; }); seenPids.add(r.pid as number); if (r.r === R) ok++; else fail++; } catch (e) { fail++; console.log("   falhou:", (e as Error).message); }
  }));
}
clearInterval(watch); await sleep(20);
const reused = [...seenPids].filter((p) => killed.has(p));
console.log(`  carga 320 transações (40 por vez): ok ${ok}, falhas ${fail}, ${Date.now() - t0} ms, máx. conexões no pool ${maxPool}, máx. no servidor ${Math.max(maxServer, await serverConns())}, pids distintos ${seenPids.size}, pids derrubados que voltaram ${reused.length}`);
console.log(`\nTOTAL erros soltos: ${loose.length} ${JSON.stringify(loose)} | avisos: ${JSON.stringify(warnings)} | pids derrubados: ${killed.size}`);
await pool.end(); await admin.end();
