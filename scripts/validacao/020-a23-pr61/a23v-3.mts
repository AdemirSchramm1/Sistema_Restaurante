// Validação A2.3 do PR #61, item 3: o ouvinte sai em todos os caminhos. Rodar da raiz: node --expose-gc --import tsx <arquivo>
// LEAK=1 usa uma cópia do withTenantTx do main SEM o client.off (controle negativo: prova que o roteiro pega o vazamento).
import { createDb, withTenantTx as withTenantTxMain } from "/home/user/Sistema_Restaurante/src/infra/db/db";
import * as schema from "/home/user/Sistema_Restaurante/src/infra/db/schema";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
const BASE = "localhost:5432/restaurante_test";
const R = process.env.R!; const N = Number(process.env.N ?? 1000);
async function withTenantTxLeak<T>(db: any, restaurantId: string, fn: (tx: any) => Promise<T>): Promise<T> {
  const client = await db.$client.connect(); let destroy = false;
  client.on("error", () => { destroy = true; });
  try { await client.query(`begin; select set_config('app.restaurant_id', '${restaurantId}', true)`); const r = await fn(drizzle(client, { schema }) as any); await client.query("commit"); return r; }
  catch (e) { await client.query("rollback").catch(() => { destroy = true; }); throw e; }
  finally { client.release(destroy); } // sem client.off
}
const withTenantTx = process.env.LEAK ? withTenantTxLeak : withTenantTxMain;
console.log("versão:", process.env.LEAK ? "SEM client.off (controle)" : "main", "| N =", N);
const db = createDb(`postgres://app_login_test:app_login_test@${BASE}`, 10); const pool = db.$client;
const admin = new pg.Client(`postgres://postgres:postgres@${BASE}`); await admin.connect();
const loose: string[] = []; const warnings: string[] = [];
process.on("uncaughtException", (e) => loose.push(String(e))); process.on("unhandledRejection", (e) => loose.push(String(e)));
process.on("warning", (w) => warnings.push(`${w.name}: ${w.message.slice(0, 120)}`));
let maxAtRelease = 0, releases = 0; const clients = new Set<any>(); // o espião solta a conexão quando o pool a remove
pool.on("remove", (c: any) => clients.delete(c));
const oc = pool.connect.bind(pool);
(pool as any).connect = async (...a: any[]) => { const c: any = await (oc as any)(...a); clients.add(c); const rel = c.release; c.release = (x?: unknown) => { maxAtRelease = Math.max(maxAtRelease, c.listenerCount("error")); releases++; return rel(x); }; return c; };
const kinds = ["sucesso", "erro JS no fn", "erro de SQL", "queda da conexão"] as const;
const count: Record<string, number> = { sucesso: 0, "erro JS no fn": 0, "erro de SQL": 0, "queda da conexão": 0 }; let unexpected = 0;
async function one(i: number) {
  const k = kinds[i % 10 === 9 ? 3 : i % 3];
  try {
    await withTenantTx(db, R, async (tx: any) => {
      await tx.execute(sql`select 1`);
      if (k === "erro JS no fn") throw new Error("x");
      if (k === "erro de SQL") await tx.execute(sql`select 1/0`);
      if (k === "queda da conexão") { const pid = (await tx.execute(sql`select pg_backend_pid() pid`)).rows[0].pid; await admin.query("select pg_terminate_backend($1)", [pid]); await tx.execute(sql`select 2`); }
    });
    if (k !== "sucesso") unexpected++;
  } catch { if (k === "sucesso") unexpected++; }
  count[k]++;
}
const mem = () => { (global as any).gc(); (global as any).gc(); const m = process.memoryUsage(); return `heapUsed ${(m.heapUsed / 1e6).toFixed(2)} MB, rss ${(m.rss / 1e6).toFixed(1)} MB`; };
// aquecimento (JIT, conexões) antes da 1ª medida
for (let i = 0; i < 50; i++) await one(i * 3);
console.log("início:", mem());
const step = N / 4;
for (let i = 0; i < N; i += 10) {
  await Promise.all(Array.from({ length: 10 }, (_, j) => one(i + j)));
  if ((i + 10) % step === 0) console.log(`${i + 10}:`, mem(), `| ouvintes de error por conexão ociosa: ${JSON.stringify([...clients].filter((c) => !c._ending && c._queryable).map((c) => c.listenerCount("error")))}`);
}
console.log("tipos:", JSON.stringify(count), "| resultado inesperado:", unexpected);
console.log("máx. ouvintes de error na hora do release (0 = só o do withTenantTx saiu; o do pool volta no release):", maxAtRelease, "em", releases, "releases");
await new Promise((r) => setTimeout(r, 300));
console.log("avisos:", JSON.stringify(warnings), "| erros soltos:", loose.length);
await pool.end(); await admin.end();
