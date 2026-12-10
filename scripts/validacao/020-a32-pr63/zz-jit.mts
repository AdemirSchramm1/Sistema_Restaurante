// Validação A3.2, item 3: SHOW jit em conexão aberta antes da migração 0021 e em conexão nova.
// Rodar da raiz: npx tsx zz-jit.mts <banco sem a 0021 aplicada>
import { Pool } from "pg";
import { createDb, withTenantTx } from "./src/infra/db/db";
import { runMigrations } from "./src/infra/db/migrate";
import { screenStampRepository } from "./src/infra/db/repositories/screen-stamp-repository";
import { PgDialect } from "drizzle-orm/pg-core";
const dbName = process.argv[2]!;
const R = "01a252cf-e95e-72b6-b315-2d7a3f850d3b";
const appUrl = `postgres://app_login:app_login@localhost:5432/${dbName}`;
const show = async (c: { query: Pool["query"] }) => (await c.query("show jit")).rows[0].jit;
const dialect = new PgDialect();
async function caixaPlan(db: ReturnType<typeof createDb>) {
  return withTenantTx(db, R, async (tx: any) => {
    let plan = "";
    const fake = { execute: async (s: any) => { const q = dialect.sqlToQuery(s); plan = (await tx.$client.query(`explain (analyze) ${q.sql}`, q.params)).rows.map((x: any) => x["QUERY PLAN"]).join("\n"); return tx.$client.query(q.sql, q.params); } };
    await screenStampRepository(fake as any, R).read({ kind: "cash" } as any);
    return `JIT no plano: ${/JIT:/.test(plan) ? "sim" : "não"}, execução ${plan.match(/Execution Time: ([\d.]+)/)?.[1]} ms`;
  });
}
const before = createDb(appUrl, 1); // como o pool do app: conexão aberta e em uso antes do deploy
console.log(`antes da migração, conexão A: jit=${await show(before.$client)} | caixa: ${await caixaPlan(before)}`);
const keepBusy = setInterval(() => void before.$client.query("select 1"), 2000);
const t0 = performance.now();
await runMigrations(`postgres://postgres:postgres@localhost:5432/${dbName}`);
console.log(`migração 0021 aplicada em ${(performance.now() - t0).toFixed(0)} ms`);
await new Promise((r) => setTimeout(r, 15000));
clearInterval(keepBusy);
console.log(`depois (15 s em uso), conexão A: jit=${await show(before.$client)} | caixa: ${await caixaPlan(before)}`);
const fresh = createDb(appUrl, 1);
console.log(`depois, conexão nova B: jit=${await show(fresh.$client)} | caixa: ${await caixaPlan(fresh)}`);
const c = await before.$client.connect();
await c.query("discard all");
console.log(`conexão A depois de DISCARD ALL: jit=${await show(c)}`);
c.release();
console.log(`papel: ${(await fresh.$client.query("select current_user u, (select setconfig from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase where d.datname = current_database()) cfg")).rows[0].u}, ${(await fresh.$client.query("select (select setconfig::text from pg_db_role_setting s join pg_database d on d.oid = s.setdatabase where d.datname = current_database()) cfg")).rows[0].cfg}`);
await before.$client.end();
await fresh.$client.end();
