// A3.2: EXPLAIN ANALYZE de cada carimbo como app_login, com o RLS. Rodar da raiz: [FULL=1] npx tsx <este arquivo> <id de uma conta aberta>
import { createDb, withTenantTx } from "./src/infra/db/db";
import { screenStampRepository } from "./src/infra/db/repositories/screen-stamp-repository";
import { PgDialect } from "drizzle-orm/pg-core";
const R = "01a252d0-6e12-745e-9ae1-49ff91a07633";
const db = createDb("postgres://app_login:app_login@localhost:5432/restaurante", 2);
const dialect = new PgDialect();
const kinds: any[] = [{ kind: "kitchen", lateBefore: new Date(Date.now() - 20 * 60000) }, { kind: "ready" }, { kind: "staff" }, { kind: "cash" }, { kind: "tab", tabId: process.argv[2] }];
for (const p of kinds) await withTenantTx(db, R, async (tx: any) => {
  let plan = "";
  const fake = { execute: async (s: any) => { const q = dialect.sqlToQuery(s); plan = (await tx.$client.query(`explain (analyze, buffers) ${q.sql}`, q.params)).rows.map((x: any) => x["QUERY PLAN"]).join("\n"); return tx.$client.query(q.sql, q.params); } };
  const stamp = await screenStampRepository(fake as any, R).read(p);
  const seq = plan.split("\n").filter((l) => /Seq Scan/.test(l)).map((l) => l.trim().replace(/\s+\(.*/, ""));
  console.log(`=== ${p.kind}: carimbo ${stamp} | execução ${plan.match(/Execution Time: ([\d.]+)/)?.[1]} ms | Seq Scan: ${seq.length ? seq.join("; ") : "nenhum"}`);
  if (process.env.FULL) console.log(plan);
});
await db.$client.end();
