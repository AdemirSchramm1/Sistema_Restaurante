// A2.3: a conexão volta ao pool em todos os caminhos. Rodar da raiz: npx tsx <este arquivo>
import { createDb, withTenantTx } from "./src/infra/db/db";
import { sql } from "drizzle-orm";
import pg from "pg";
const R = "01a24bf6-3841-769c-bed6-caeb1a9ed98b";
const db = createDb("postgres://app_login:app_login@localhost:5432/restaurante", 3);
const admin = new pg.Client("postgres://postgres:postgres@localhost:5432/restaurante"); await admin.connect();
const pool = db.$client; let crashed: unknown = null;
process.on("uncaughtException", (e) => { crashed = e; console.log("   !! uncaughtException:", (e as Error).message); });
const st = () => `total=${pool.totalCount} idle=${pool.idleCount} waiting=${pool.waitingCount}`;
const server = async () => (await admin.query("select count(*)::int n from pg_stat_activity where usename='app_login'")).rows[0].n;
async function run(name: string, fn: (tx: any) => Promise<unknown>) {
  crashed = null; let out: string;
  try { await withTenantTx(db, R, fn); out = "ok"; } catch (e) { out = "erro: " + (e as Error).message.split("\n")[0].slice(0, 80); }
  await new Promise((r) => setTimeout(r, 300));
  let next = "";
  try { const c = await pool.connect(); const r = await c.query("select current_setting('app.restaurant_id', true) r, now() = statement_timestamp() as fora_de_tx"); c.release(); next = JSON.stringify(r.rows[0]); } catch (e) { next = "falhou " + (e as Error).message; }
  console.log(`${name}: ${out} | pool ${st()} | servidor ${await server()} | próxima: ${next}${crashed ? " | PROCESSO TERIA CAÍDO" : ""}`);
}
await run("1 sucesso", async (tx) => tx.execute(sql`select 1`));
await run("2 erro no fn (JS)", async () => { throw new Error("falha no fn"); });
await run("3 erro de SQL no fn", async (tx) => tx.execute(sql`select 1/0`));
await run("4 erro de SQL engolido no fn", async (tx) => { await tx.execute(sql`select 1/0`).catch(() => {}); });
await run("5 commit falha (conexão cai antes do commit)", async (tx) => { await tx.execute(sql`set local idle_in_transaction_session_timeout = '100ms'`); await new Promise((r) => setTimeout(r, 400)); });
await run("6 conexão derrubada no meio do fn", async (tx) => { const pid = (await tx.execute(sql`select pg_backend_pid() pid`)).rows[0].pid; setTimeout(() => admin.query("select pg_terminate_backend($1)", [pid]), 100); await tx.execute(sql`select pg_sleep(2)`); });
await run("7 conexão derrubada enquanto o fn espera fora do banco", async (tx) => { const pid = (await tx.execute(sql`select pg_backend_pid() pid`)).rows[0].pid; await admin.query("select pg_terminate_backend($1)", [pid]); await new Promise((r) => setTimeout(r, 300)); });
await run("8 fn lança com consulta ainda solta", async (tx) => { void (async () => { await new Promise((r) => setTimeout(r, 50)); await tx.execute(sql`select current_setting('app.restaurant_id') r`).then((r: any) => console.log("   consulta solta rodou em:", JSON.stringify(r.rows[0]))).catch((e: Error) => console.log("   consulta solta falhou:", e.message)); })(); throw new Error("falha"); });
await new Promise((r) => setTimeout(r, 500)); console.log("fim:", st(), "servidor", await server());
await pool.end(); await admin.end();
