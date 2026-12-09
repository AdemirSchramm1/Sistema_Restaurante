// A4.2: INP na cozinha (tablet: CPU 4x mais lenta) com ~50 pedidos.
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const [base, cookieFile, rate = "4", path = "/pedidos/cozinha", btnName = "Começar preparo"] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim(); const name = cookie.split("=")[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 800 }, hasTouch: true });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
await ctx.addInitScript(() => {
  window.__ev = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__ev.push({ id: e.interactionId, name: e.name, d: e.duration, input: e.processingStart - e.startTime, proc: e.processingEnd - e.processingStart }); }).observe({ type: "event", durationThreshold: 16, buffered: true });
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(rate) });
await page.goto(path);
const cards = await page.locator("article").count();
const res = [];
for (let i = 0; i < 8; i++) {
  await page.waitForTimeout(1500);
  const btn = page.getByRole("button", { name: btnName }).first();
  if (!(await btn.isVisible().catch(() => false))) break;
  const before = await page.evaluate(() => window.__ev.length);
  const t0 = Date.now();
  await btn.tap();
  await page.waitForTimeout(1200);
  const ev = await page.evaluate((b) => window.__ev.slice(b), before);
  const byId = {}; for (const e of ev) byId[e.id] = Math.max(byId[e.id] ?? 0, e.d);
  res.push(Math.max(0, ...Object.values(byId)));
}
res.sort((a, b) => a - b);
console.log(JSON.stringify({ path, cpu: rate, cartoes: cards, interacoesMs: res, inpAprox: res[Math.min(res.length - 1, Math.floor(res.length * 0.98))] }));
await browser.close();
