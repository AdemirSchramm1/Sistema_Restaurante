// Roda 0018-0020 numa transação (como o Drizzle), comando a comando: tempo e travas novas de cada um.
import pg from "pg"; import fs from "node:fs";
const [url, dir, commit] = process.argv.slice(2);
const c = new pg.Client(url); await c.connect();
await c.query("set lock_timeout = 3000"); await c.query("begin");
const seen = new Set(); const t0 = performance.now();
for (const f of ["0018_tab_cards.sql", "0019_card_mode_default.sql", "0020_card_fk_restaurant.sql"]) {
  for (const stmt of fs.readFileSync(`${dir}/${f}`, "utf8").split("--> statement-breakpoint")) {
    const s = stmt.trim(); if (!s) continue;
    const a = performance.now(); await c.query(s); const ms = performance.now() - a;
    const { rows } = await c.query(`select coalesce(c.relname, l.locktype) rel, l.mode from pg_locks l left join pg_class c on c.oid=l.relation where l.pid=pg_backend_pid() and l.locktype='relation' and c.relkind in ('r','p') order by 1,2`);
    const nw = rows.filter((r) => !seen.has(r.rel + r.mode)).map((r) => (seen.add(r.rel + r.mode), `${r.rel}:${r.mode.replace("Lock", "")}`));
    console.log(`${f.slice(0, 4)} ${ms.toFixed(1).padStart(8)} ms | ${s.split("\n").find((l) => !l.startsWith("--")).slice(0, 90)} | ${nw.join(", ")}`);
  }
}
console.log(`total ${(performance.now() - t0).toFixed(0)} ms`);
await c.query(commit ? "commit" : "rollback"); await c.end();
