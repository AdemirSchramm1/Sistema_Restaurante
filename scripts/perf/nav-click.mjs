// Clique no menu: até a 1ª mudança visível (o ícone girando, spec 020) e até a tela pronta; INP do
// clique; LCP da entrada. Uso: node scripts/perf/nav-click.mjs <base> <arquivo do cookie> [CPU 4x = 4]
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const [base, cookieFile, rate = "1"] = process.argv.slice(2);
const cookie = readFileSync(cookieFile, "utf8").trim();
const name = cookie.split("=")[0];
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1280, height: 800 } });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(rate) });
const routes = [
  ["/caixa", "Cozinha", "Cozinha"],
  ["/pedidos/cozinha", "Garçom", "Prontos para levar"],
  ["/pedidos/garcom", "Lançar pedido", "Lançar pedido"],
  ["/pedidos/lancar", "Itens", "Itens"],
  ["/estoque/itens", "Caixa", "Caixa"],
];
const res = [];
for (const [from, link, h1] of routes) {
  const t = [];
  for (let i = 0; i < 4; i++) {
    await page.goto(from, { waitUntil: "load" });
    const lcp = await page.evaluate(
      () =>
        new Promise((r) =>
          new PerformanceObserver((l) => r(Math.round(l.getEntries().at(-1).startTime))).observe({
            type: "largest-contentful-paint",
            buffered: true,
          }),
        ),
    );
    await page.evaluate((h1) => {
      window.__m = { first: null, pending: null, done: null, inp: 0 };
      // A tela inteira, menu incluído: o ícone do item clicado girando é a 1ª mudança (spec 020).
      const main = document.body;
      const old = document.querySelector("h1")?.textContent;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.__m.inp = Math.max(window.__m.inp, e.duration);
      }).observe({ type: "event", durationThreshold: 16 });
      new MutationObserver(() => {
        const now = performance.now();
        if (!window.__m.click) return;
        if (window.__m.first === null) window.__m.first = now;
        if (window.__m.pending === null && document.querySelector("[data-pending]")) window.__m.pending = now;
        const cur = document.querySelector("h1")?.textContent;
        if (window.__m.done === null && cur && cur !== old && cur.includes(h1)) window.__m.done = now;
      }).observe(main, { subtree: true, childList: true, characterData: true, attributes: true });
      document.addEventListener("click", () => (window.__m.click = performance.now()), {
        capture: true,
        once: true,
      });
    }, h1);
    await page.getByRole("navigation").getByRole("link", { name: link, exact: true }).first().click();
    await page.waitForFunction(() => window.__m.done !== null, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => window.__m);
    if (i > 0)
      t.push({
        lcp,
        first: Math.round(m.first - m.click),
        pending: m.pending === null ? -1 : Math.round(m.pending - m.click),
        done: Math.round(m.done - m.click),
        inp: Math.round(m.inp),
      });
  }
  const med = (k) => t.map((x) => x[k]).sort((a, b) => a - b)[1];
  res.push(
    `${from} -> ${link}: 1ª mudança ${med("first")} ms · carregando no menu ${med("pending")} ms · tela pronta ${med("done")} ms · INP ${med("inp")} ms · LCP de ${from} ${med("lcp")} ms`,
  );
}
console.log(`base ${base} cpu x${rate}\n` + res.join("\n"));
await browser.close();
