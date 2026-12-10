// CLS com a fonte atrasada 2 s (mostra o salto da troca fallback → fonte). Uso: node cls-slowfont.mjs <base> nome=cookie|-=caminho ...
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [base, ...specs] = process.argv.slice(2);
const b = await chromium.launch();
for (const spec of specs) {
  const [label, cookieFile, path] = spec.split("=");
  const ctx = await b.newContext({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true });
  if (cookieFile !== "-") { const [n, v] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s); await ctx.addCookies([{ name: n, value: v, url: base }]); }
  await ctx.addInitScript(() => { window.__cls = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls.push({ v: e.value, nodes: e.sources?.map((s) => s.node?.nodeName + "." + (s.node?.className?.toString?.().slice(0, 40) ?? "")) }); }).observe({ type: "layout-shift", buffered: true }); });
  await ctx.route(/\.woff2$/, async (r) => { await new Promise((res) => setTimeout(res, 2000)); await r.continue(); });
  const p = await ctx.newPage();
  await p.goto(base + path, { waitUntil: "load" });
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(800);
  const cls = await p.evaluate(() => window.__cls);
  console.log(JSON.stringify({ tela: label, cls: +cls.reduce((s, e) => s + e.v, 0).toFixed(4), saltos: cls }));
  await ctx.close();
}
await b.close();
