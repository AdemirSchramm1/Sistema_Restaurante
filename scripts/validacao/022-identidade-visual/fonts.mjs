// Fontes baixadas por tela, com perfil de celular e cache vazio.
// Uso: node fonts.mjs <base> <nome>=<cookieFile|->=<caminho> ...
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium, devices } = createRequire(import.meta.url)("playwright");
const [base, ...specs] = process.argv.slice(2);
const b = await chromium.launch();
for (const spec of specs) {
  const [label, cookieFile, path] = spec.split("=");
  const ctx = await b.newContext({ ...devices["Moto G4"], viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 });
  if (cookieFile !== "-") { const [n, v] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s); await ctx.addCookies([{ name: n, value: v, url: base }]); }
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable");
  const reqs = new Map(); const fonts = [];
  cdp.on("Network.requestWillBeSent", (e) => reqs.set(e.requestId, { url: e.request.url, type: e.type }));
  cdp.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) r.type = e.type; });
  cdp.on("Network.loadingFinished", (e) => { const r = reqs.get(e.requestId); if (r && r.type === "Font") fonts.push({ file: r.url.split("/").pop(), bytes: e.encodedDataLength }); });
  await p.goto(base + path, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(500);
  const preload = await p.$$eval('link[rel="preload"][as="font"]', (l) => l.map((x) => x.href.split("/").pop()));
  const families = await p.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`));
  const total = fonts.reduce((s, f) => s + f.bytes, 0);
  console.log(JSON.stringify({ tela: label, url: p.url().replace(base, ""), arquivos: fonts.length, kB: +(total / 1024).toFixed(1), fontes: fonts, preload, carregadas: [...new Set(families)] }));
  await ctx.close();
}
await b.close();
