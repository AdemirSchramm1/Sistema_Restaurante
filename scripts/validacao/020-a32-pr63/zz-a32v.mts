// Validação A3.2 (PR #63): EXPLAIN (ANALYZE, BUFFERS) de cada carimbo como app_login, sob RLS.
// Rodar da raiz: npx tsx zz-a32v.mts <banco> <new|old> <id de conta aberta> [repetições] [FULL=1]
import { createDb, withTenantTx } from "./src/infra/db/db";
import { screenStampRepository as current } from "./src/infra/db/repositories/screen-stamp-repository";
import { screenStampRepository as old } from "./zz-old-stamp";
import { PgDialect } from "drizzle-orm/pg-core";
const [dbName, version, tabId, repsArg] = process.argv.slice(2);
const reps = Number(repsArg ?? 15);
const R = process.env.R ?? "01a252cf-e95e-72b6-b315-2d7a3f850d3b";
const repo = version === "old" ? old : current;
const db = createDb(`postgres://app_login:app_login@localhost:5432/${dbName}`, 2);
const dialect = new PgDialect();
const kinds: any[] = [
  { name: "cozinha", kind: "kitchen", lateBefore: new Date(Date.now() - 20 * 60000) },
  { name: "garçom", kind: "ready" },
  { name: "lancar", kind: "staff" },
  { name: "caixa", kind: "cash" },
  { name: "conta", kind: "tab", tabId },
];
const info = await withTenantTx(db, R, async (tx: any) =>
  (await tx.$client.query("select current_user u, current_setting('jit') jit, (select count(*) from orders) n")).rows[0]);
console.log(`banco ${dbName} | código ${version} | usuário ${info.u} | jit ${info.jit} | pedidos visíveis ${info.n}`);
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]!; };
for (const p of kinds) {
  const times: number[] = [];
  const wall: number[] = [];
  let firstPlan = "";
  for (let i = 0; i < reps + 1; i++) {
    await withTenantTx(db, R, async (tx: any) => {
      let plan = "";
      const fake = { execute: async (s: any) => { const q = dialect.sqlToQuery(s); plan = (await tx.$client.query(`explain (analyze, buffers) ${q.sql}`, q.params)).rows.map((x: any) => x["QUERY PLAN"]).join("\n"); const t0 = performance.now(); const r = await tx.$client.query(q.sql, q.params); wall.push(performance.now() - t0); return r; } };
      await repo(fake as any, R).read(p);
      if (i === 0) firstPlan = plan; else times.push(Number(plan.match(/Execution Time: ([\d.]+)/)![1]));
    });
  }
  const seq = firstPlan.split("\n").filter((l) => /Seq Scan/.test(l)).map((l) => l.trim().replace(/^->\s*/, "").replace(/\s+\(.*/, ""));
  const growing = seq.filter((s) => / on (orders|table_tabs|tab_payments)\b/.test(s));
  const jit = /JIT:/.test(firstPlan);
  const idx = [...new Set(firstPlan.match(/(?:Index Scan|Index Only Scan) (?:Backward )?using \w+ on \w+|Bitmap Index Scan on \w+/g) ?? [])];
  console.log(`=== ${p.name}: execução mediana ${med(times).toFixed(2)} ms (mín ${Math.min(...times).toFixed(2)}, máx ${Math.max(...times).toFixed(2)}, n=${times.length}) | consulta sem explain mediana ${med(wall.slice(1)).toFixed(2)} ms | JIT no plano: ${jit ? "sim" : "não"} | Seq Scan em orders/table_tabs/tab_payments: ${growing.length ? growing.join("; ") : "nenhum"} | outros Seq Scan: ${seq.filter((s) => !growing.includes(s)).join("; ") || "nenhum"}`);
  console.log(`    índices: ${idx.join("; ")}`);
  if (process.env.FULL) console.log(firstPlan);
}
await db.$client.end();
