// Uso: node zz-b62.mjs <total> <segundos> <concorrência> [código fixo]
import { randomBytes } from "node:crypto";
const [total, secs, conc, fixed] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4]), process.argv[5]];
const B = "http://localhost:3000"; const lat = []; const st = {}; let sent = 0; const t0 = performance.now();
async function worker() {
  while (sent < total) {
    const i = sent++; const due = (i * secs * 1000) / total; const wait = due - (performance.now() - t0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const code = fixed ?? randomBytes(32).toString("base64url"); const t = performance.now();
    const r = await fetch(`${B}/cardapio/comanda/${code}`, { redirect: "manual", headers: { "x-forwarded-for": `10.0.${i % 250}.${i % 7}` } }); await r.arrayBuffer();
    lat.push(performance.now() - t); st[r.status] = (st[r.status] ?? 0) + 1;
  }
}
await Promise.all(Array.from({ length: conc }, worker));
lat.sort((a, b) => a - b);
console.log(JSON.stringify({ pedidos: total, duracao_s: ((performance.now() - t0) / 1000).toFixed(1), status: st, p50: lat[Math.floor(total / 2)].toFixed(1), p99: lat[Math.floor(total * 0.99)].toFixed(1) }));
