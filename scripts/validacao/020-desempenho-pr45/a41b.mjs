import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";
const base = "http://localhost:3000";
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" }); await db.connect();
const browser = await chromium.launch();
for (const mode of ["offline", "abort", "500"]) {
  const cookie = readFileSync("/tmp/chef.txt", "utf8").trim(); const name = cookie.split("=")[0];
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
  const page = await ctx.newPage();
  const logs = []; page.on("console", (m) => logs.push(m.type() + ": " + m.text().slice(0, 100))); page.on("pageerror", (e) => logs.push("pageerror: " + e.message.slice(0, 100)));
  await page.goto("/pedidos/cozinha");
  const art = page.getByRole("region", { name: "Recebidos" }).locator("article").first();
  const label = await art.getAttribute("aria-label"); const n = Number(/Pedido (\d+),/.exec(label)[1]);
  if (mode === "offline") await ctx.setOffline(true);
  if (mode === "abort") await page.route("**/pedidos/cozinha", (r) => r.request().method() === "POST" ? r.abort("internetdisconnected") : r.continue());
  if (mode === "500") await page.route("**/pedidos/cozinha", (r) => r.request().method() === "POST" ? r.fulfill({ status: 500, body: "erro" }) : r.continue());
  const timeline = [];
  const sample = async () => page.evaluate((n) => { const a = document.querySelector(`article[aria-label^="Pedido ${n},"]`); return a ? (a.closest("section")?.getAttribute("aria-label") ?? "?") + (a.querySelector('[role=alert]') ? " +aviso:" + a.querySelector('[role=alert]').textContent : "") : "sumiu"; }, n).catch((e) => "erro:" + e.message.slice(0, 40));
  const t0 = Date.now();
  await art.getByRole("button", { name: "Começar preparo" }).click();
  for (let i = 0; i < 30; i++) { const s = await sample(); if (!timeline.length || timeline.at(-1)[1] !== s) timeline.push([Date.now() - t0, s]); await page.waitForTimeout(100); }
  const body = await page.locator("body").innerText();
  console.log(JSON.stringify({ modo: mode, pedido: n, linhaDoTempo: timeline, avisoGeral: body.includes("Sem conexão"), erroDeAplicacao: /Application error|client-side exception/.test(body), url: page.url(), logs: logs.slice(0, 6) }));
  await ctx.close();
}
await browser.close(); await db.end();
