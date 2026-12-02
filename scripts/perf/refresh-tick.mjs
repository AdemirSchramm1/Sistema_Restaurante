// Atualização automática de uma tela: tempo, bytes e tarefas longas no navegador; grava a última
// chamada para refresh-replay.mjs. Uso: node scripts/perf/refresh-tick.mjs <base> <arquivo do cookie> <tela> [saída.json]
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
const [base, cookieFile, path, out] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim();
const [name] = cookie.split("=");
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Network.enable");
const reqs = new Map();
const ticks = [];
cdp.on("Network.requestWillBeSent", (e) => {
  if (
    e.request.method === "POST" &&
    Object.keys(e.request.headers).some((k) => k.toLowerCase() === "next-action")
  )
    reqs.set(e.requestId, { t0: e.timestamp, headers: e.request.headers, body: e.request.postData });
});
cdp.on("Network.responseReceived", (e) => {
  const r = reqs.get(e.requestId);
  if (r) r.ttfb = (e.timestamp - r.t0) * 1000;
});
cdp.on("Network.loadingFinished", (e) => {
  const r = reqs.get(e.requestId);
  if (r)
    ticks.push({
      ms: Math.round((e.timestamp - r.t0) * 1000),
      ttfb: Math.round(r.ttfb),
      encodedKB: +(e.encodedDataLength / 1024).toFixed(1),
      headers: r.headers,
      body: r.body,
    });
});
const nav0 = Date.now();
await page.goto(path, { waitUntil: "load" });
const navMs = Date.now() - nav0;
const htmlKB = (await page.content()).length / 1024;
await page.evaluate(() => {
  window.__lt = [];
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration));
  }).observe({ type: "longtask" });
});
const waitS = Number(process.env.WAIT ?? 16);
await page.waitForTimeout(waitS * 1000);
// tamanho descomprimido: refaz o último POST
let decodedKB = null;
if (ticks.length) {
  const t = ticks.at(-1);
  const res = await page.evaluate(
    async ({ headers, body }) => {
      const r = await fetch(location.pathname + location.search, { method: "POST", headers, body });
      return (await r.arrayBuffer()).byteLength;
    },
    { headers: t.headers, body: t.body },
  );
  decodedKB = +(res / 1024).toFixed(1);
}
const longtasks = await page.evaluate(() => window.__lt);
const summary = {
  longtasks,
  path,
  navMs,
  htmlKB: +htmlKB.toFixed(1),
  ticks: ticks.map(({ ms, ttfb, encodedKB }) => ({ ms, ttfb, encodedKB })),
  decodedKB,
};
console.log(JSON.stringify(summary));
if (out && ticks.length)
  writeFileSync(out, JSON.stringify({ headers: ticks[0].headers, body: ticks[0].body }));
await browser.close();
