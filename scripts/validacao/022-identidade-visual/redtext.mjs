import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [base, ...specs] = process.argv.slice(2);
const b = await chromium.launch();
for (const spec of specs) { const [label, cookieFile, path] = spec.split("=");
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  if (cookieFile !== "-") { const [n, v] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s); await ctx.addCookies([{ name: n, value: v, url: base }]); }
  const p = await ctx.newPage(); await p.goto(base + path, { waitUntil: "networkidle" });
  const r = await p.$$eval(".text-primary", (els) => els.filter((e) => e.offsetParent && e.textContent.trim()).map((e) => { let x = e, bg; while (x) { const c = getComputedStyle(x).backgroundColor; if (c !== "rgba(0, 0, 0, 0)") { bg = c; break; } x = x.parentElement; } return `${e.textContent.trim().slice(0, 25)} | ${getComputedStyle(e).fontSize} ${getComputedStyle(e).fontWeight} | fundo ${bg}`; }));
  console.log(label, JSON.stringify(r, null, 0)); await ctx.close(); }
await b.close();
