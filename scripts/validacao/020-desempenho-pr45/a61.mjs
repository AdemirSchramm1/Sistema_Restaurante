import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import { readFileSync } from "node:fs";
const base = "http://localhost:3000";
const cookie = readFileSync("/tmp/cookie.txt", "utf8").trim(); const name = cookie.split("=")[0];
const browser = await chromium.launch();
for (const mode of ["ok", "offline", "abort", "500", "lento-depois-offline"]) {
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
  const page = await ctx.newPage();
  await page.goto("/pedidos/cozinha");
  const link = page.getByRole("link", { name: "Garçom" }).first();
  if (mode === "offline") await ctx.setOffline(true);
  if (mode === "abort") await page.route("**/pedidos/garcom**", (r) => r.abort("connectionreset"));
  if (mode === "500") await page.route("**/pedidos/garcom**", (r) => r.fulfill({ status: 500, body: "erro" }));
  if (mode === "lento-depois-offline") await page.route("**/pedidos/garcom**", async (r) => { await new Promise((x) => setTimeout(x, 1500)); await ctx.setOffline(true); r.abort("internetdisconnected"); });
  const tl = [];
  const t0 = Date.now();
  await link.click({ noWaitAfter: true });
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => `${location.pathname} | spinner=${document.querySelectorAll("[data-pending]").length} | ${document.title}`).catch((e) => "erro:" + e.message.slice(0, 50));
    if (!tl.length || tl.at(-1)[1] !== s) tl.push([Date.now() - t0, s]);
    await page.waitForTimeout(100);
  }
  const body = (await page.locator("body").innerText().catch(() => "")).slice(0, 120).replace(/\s+/g, " ");
  console.log(JSON.stringify({ modo: mode, linhaDoTempo: tl, textoFinal: body }));
  await ctx.close();
}
await browser.close();
