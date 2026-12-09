// A2.1: entradas maliciosas no withTenantTx. Rodar da raiz do repositório: npx tsx <este arquivo>
import { createDb, withTenantTx } from "./src/infra/db/db";
import { sql } from "drizzle-orm";
const db = createDb("postgres://app_login:app_login@localhost:5432/restaurante", 2);
const ok = "01a24bf6-3841-769c-bed6-caeb1a9ed98b";
const inputs: unknown[] = [ok, `${ok}'); select pg_sleep(1); --`, `${ok}\n`, `${ok}\n'; reset role; --`, `\n${ok}`, ok.toUpperCase(),
  "０" + ok.slice(1), `${ok}\u0000`, "' or '1'='1", "", "01a24bf6384176 9cbed6caeb1a9ed98b", null, undefined, 123, [ok], { toString: () => "x" }];
for (const i of inputs) {
  try { const r = await withTenantTx(db, i as string, async (tx) => (await tx.execute(sql`select current_setting('app.restaurant_id') r`)).rows[0]); console.log(JSON.stringify(i), "→ aceito", JSON.stringify(r)); }
  catch (e) { console.log(JSON.stringify(i) ?? String(i), "→ recusado:", (e as Error).message); }
}
await db.$client.end();
