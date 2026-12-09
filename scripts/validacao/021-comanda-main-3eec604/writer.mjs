// Envia pedidos (como a tela do garçom) sem parar e mede a espera de cada um. Uso: node writer.mjs <url> <segundos> <saida.json>
import pg from "pg";
const [url, secs, out] = process.argv.slice(2);
const c = new pg.Client(url); await c.connect();
const R = "00000000-0000-0000-0000-000000000001";
const u = (await c.query(`insert into users(id,name,email) values (gen_random_uuid(),'w','w'||random()||'@x') returning id`)).rows[0].id;
const lat = []; const t0 = Date.now(); let n = 0, err = 0;
while (Date.now() - t0 < secs * 1000) {
  const s = performance.now();
  try {
    await c.query(`insert into orders (id,restaurant_id,created_at,table_id,client_request_id,business_day,number,status,total,submitted_at,status_changed_at,tab_id,source,placed_by)
      values (gen_random_uuid(),$1,now(),'00000000-0000-0000-0001-000000000001',gen_random_uuid(),current_date,(floor(random()*1e9))::int,'RECEIVED',20,now(),now(),'00000000-0000-0002-0000-000000000001','STAFF',$2)`, [R, u]);
    await c.query(`select id from restaurants where id=$1`, [R]);
  } catch (e) { err++; if (err < 3) console.error(e.message); }
  lat.push([Date.now() - t0, performance.now() - s]); n++;
  await new Promise((r) => setTimeout(r, 20));
}
const sorted = lat.map((x) => x[1]).sort((a, b) => a - b);
const res = { pedidos: n, erros: err, p50: sorted[Math.floor(n / 2)], p99: sorted[Math.floor(n * 0.99)], max: sorted[n - 1], lentos: lat.filter((x) => x[1] > 50).map((x) => [x[0], Math.round(x[1])]) };
(await import("node:fs")).writeFileSync(out, JSON.stringify(res)); console.log(JSON.stringify(res));
await c.end();
