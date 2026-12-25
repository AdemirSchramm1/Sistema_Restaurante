// Tempo das leituras de QR code (spec 028): o QR code da mesa, o da comanda e o link do tablet, cada um
// lido uma vez por mesa ou comanda, com um IP por leitura (como celulares diferentes). Mede o tempo
// inteiro da resposta (o redirecionamento para o cardápio, sem segui-lo) e dá mediana e p95.
// Antes e depois da 028, com o app apontando para o banco a 5 ms (latency-proxy.mjs), mostra o custo
// do limite. Passo a passo em docs/sistema/04-desempenho.md ("Resultado da 028").
//
// Uso: node scripts/perf/scan-latency.mjs <seed-mesa.json> <seed-comanda.json> [rodadas]
//      (os JSON são a última linha de `tsx scripts/perf/carga-seed.mts mesa|comanda N N`)
import { readFileSync } from "node:fs";

const [mesaFile, comandaFile, roundsArg] = process.argv.slice(2);
if (!mesaFile || !comandaFile)
  throw new Error("Uso: scan-latency.mjs <seed-mesa.json> <seed-comanda.json> [rodadas]");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ROUNDS = Number(roundsArg ?? 3);
const mesa = JSON.parse(readFileSync(mesaFile, "utf8"));
const comanda = JSON.parse(readFileSync(comandaFile, "utf8"));
let ipSeq = 0;
const nextIp = () => {
  ipSeq++;
  return `10.28.${Math.floor(ipSeq / 250)}.${(ipSeq % 250) + 1}`;
};

async function timed(path, accept = [303]) {
  const start = performance.now();
  const res = await fetch(`${BASE}${path}`, { redirect: "manual", headers: { "x-forwarded-for": nextIp() } });
  await res.arrayBuffer();
  const ms = performance.now() - start;
  if (!accept.includes(res.status)) throw new Error(`${path}: ${res.status}`);
  return ms;
}

const stats = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const at = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, mediana: Math.round(at(0.5)), p95: Math.round(at(0.95)) };
};

const routes = {
  "QR code da mesa": mesa.tables.map((t) => `/cardapio/qr/${t.qrToken}`),
  "QR code da comanda": comanda.cards.map((c) => `/cardapio/comanda/${c.code}`),
  // Cada leitura liga o tablet (sem cookie, IP novo): a primeira liga, as outras ouvem "em uso".
  "link do tablet": mesa.tables.map((t) => `/t/${t.tabletToken}`),
};

// Aquecimento: a primeira requisição de cada rota compila e abre conexões.
for (const paths of Object.values(routes)) await timed(paths[0]).catch(() => {});

const out = {};
for (const [name, paths] of Object.entries(routes)) {
  const times = [];
  for (let r = 0; r < ROUNDS; r++)
    for (const p of paths) {
      // O tablet já ligado responde a página "em uso" (200): conta o tempo do mesmo jeito.
      times.push(await timed(p, name === "link do tablet" ? [303, 200] : [303]));
    }
  out[name] = stats(times);
}
console.log(JSON.stringify(out, null, 2));
