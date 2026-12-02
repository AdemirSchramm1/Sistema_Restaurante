// Refaz a atualização automática gravada por refresh-tick.mjs n vezes: mediana de tempo, bytes e
// consultas. Uso: node scripts/perf/refresh-replay.mjs <ação.json> <arquivo do cookie> <tela> <base> [n]
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [file, cookieFile, path, base, nArg] = process.argv.slice(2);
const { headers, body } = JSON.parse(readFileSync(file, "utf8"));
const cookie = readFileSync(cookieFile, "utf8").trim();
const h = { cookie, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" };
for (const [k, v] of Object.entries(headers)) if (/^next-/i.test(k)) h[k.toLowerCase()] = v;
const n = Number(nArg ?? 15);
const times = [],
  sizes = [];
for (let i = 0; i < n + 2; i++) {
  const t0 = performance.now();
  const r = await fetch(base + path, { method: "POST", headers: h, body });
  const buf = await r.arrayBuffer();
  const t = performance.now() - t0;
  if (i >= 2) {
    times.push(t);
    sizes.push(buf.byteLength);
  }
}
times.sort((a, b) => a - b);
// consultas de uma atualização
const since = new Date().toISOString();
await fetch(base + path, { method: "POST", headers: h, body }).then((r) => r.arrayBuffer());
await new Promise((r) => setTimeout(r, 800));
const logs = spawnSync("docker", ["logs", "--since", since, "sistema_restaurante-db-1"], {
  encoding: "utf8",
  maxBuffer: 1e9,
});
const q = `${logs.stdout}${logs.stderr}`
  .split("\n")
  .filter((l) => /LOG: {2}(statement|execute)/.test(l)).length;
console.log(
  `${path} ${base.slice(-4)} mediana ${times[n >> 1].toFixed(1)} ms (mín ${times[0].toFixed(1)}, máx ${times.at(-1).toFixed(1)}) · ${(sizes[0] / 1024).toFixed(1)} kB · ${q} consultas`,
);
