// Capturas do main no modo Comanda. Uso: node shots.mjs <base> <cookie> <pasta>
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [base, cookieFile, dir] = process.argv.slice(2);
const [n, v] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s);
const b = await chromium.launch();
const shots = [
  ["menu-comandas-claro", "/pedidos/comandas", "light", 1280, 800, true],
  ["menu-comandas-escuro", "/pedidos/comandas", "dark", 1280, 800, true],
  ["cozinha-comanda-claro", "/pedidos/cozinha", "light", 1280, 800, false],
  ["cozinha-comanda-escuro", "/pedidos/cozinha", "dark", 1280, 800, false],
  ["garcom-prontos-comanda-claro", "/pedidos/garcom", "light", 1280, 800, false],
  ["caixa-comanda-claro", "/caixa", "light", 1280, 800, false],
];
for (const [name, path, scheme, w, h] of shots) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: scheme });
  await ctx.addCookies([{ name: n, value: v, url: base }]);
  const p = await ctx.newPage(); await p.goto(base + path, { waitUntil: "networkidle" });
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: `${dir}/${name}.png`, fullPage: false });
  const active = await p.$$eval('nav [aria-current="page"]', (as) => as.map((a) => ({ text: a.textContent.trim(), cls: a.className.match(/\b(bg-sidebar-accent|text-sidebar-primary)\b/g), color: getComputedStyle(a).color, bg: getComputedStyle(a).backgroundColor })));
  const arts = await p.$$eval("article[aria-label]", (as) => as.slice(0, 6).map((a) => ({ label: a.getAttribute("aria-label"), border: getComputedStyle(a).borderLeftColor })));
  console.log(name, JSON.stringify({ active, arts }));
  await ctx.close();
}
await b.close();
