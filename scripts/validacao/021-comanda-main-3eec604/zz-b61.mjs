import { readFileSync } from "node:fs"; const codes = JSON.parse(readFileSync("/tmp/val/codes.json", "utf8"));
const B = "http://localhost:3000"; const N = 40;
for (const [k, c] of Object.entries(codes)) {
  const r1 = await fetch(`${B}/c/${c}`, { redirect: "manual" });
  const times = []; let last;
  for (let i = 0; i < N; i++) { const t = performance.now(); last = await fetch(`${B}/cardapio/comanda/${encodeURIComponent(c)}`, { redirect: "manual" }); const body = await last.text(); times.push(performance.now() - t); last.bodyText = body; }
  times.sort((a, b) => a - b);
  const h = Object.fromEntries([...last.headers].filter(([n]) => !["date", "connection", "keep-alive", "transfer-encoding"].includes(n)));
  console.log(`${k.padEnd(42)} /c: ${r1.status} ${r1.headers.get("referrer-policy")}/${r1.headers.get("cache-control")} | rota: ${last.status} med ${times[N / 2].toFixed(1)} ms p90 ${times[Math.floor(N * 0.9)].toFixed(1)} | ${JSON.stringify(h)} | ${last.bodyText.length} B "${(last.bodyText.match(/<p[^>]*>([^<]*)/) || [])[1] ?? ""}"`);
}
