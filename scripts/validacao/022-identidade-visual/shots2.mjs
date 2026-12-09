import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [base, cookieFile, dir] = process.argv.slice(2);
const [n, v] = readFileSync(cookieFile, "utf8").trim().split(/=(.*)/s);
const b = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: scheme });
  await ctx.addCookies([{ name: n, value: v, url: base }]);
  const p = await ctx.newPage();
  await p.goto(base + "/pedidos/comandas", { waitUntil: "networkidle" });
  const link = p.locator('nav a[aria-current="page"]'); await link.scrollIntoViewIfNeeded();
  const nav = p.locator("#menu-lateral");
  await nav.screenshot({ path: `${dir}/menu-lateral-comandas-${scheme === "light" ? "claro" : "escuro"}.png` });
  console.log(scheme, await link.textContent(), await p.$$eval("nav a", (as) => as.map((a) => a.textContent.trim()).join(" | ")));
  if (scheme === "light") {
    await p.goto(base + "/pedidos/cozinha", { waitUntil: "networkidle" });
    const btn = p.getByRole("button", { name: "Começar preparo" }).first();
    if (await btn.count()) { await btn.click(); await p.getByRole("region", { name: "Em preparo" }).getByRole("article").first().waitFor(); }
    await p.waitForTimeout(500);
  }
  await p.goto(base + "/pedidos/cozinha", { waitUntil: "networkidle" }); await p.waitForTimeout(300);
  await p.locator("main").screenshot({ path: `${dir}/cozinha-3-etapas-${scheme === "light" ? "claro" : "escuro"}.png` });
  console.log(await p.$$eval("article[aria-label]", (as) => as.map((a) => a.getAttribute("aria-label") + " " + getComputedStyle(a).borderLeftColor)));
  await ctx.close();
}
await b.close();
