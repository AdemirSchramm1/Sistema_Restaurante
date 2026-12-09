// Capturas da validação A4.1: aviso sem internet (cozinha), aviso de cancelado (garçom), cartão preso (sem resposta).
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";
const R = "01a252cd-a803-767a-975b-58f377b4e767";
const out = process.argv[2];
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" }); await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const stage = async (list) => { await q("update orders set status='DELIVERED', version=version+1 where restaurant_id=$1 and status in ('RECEIVED','PREPARING','READY')", [R]); for (const [n, s] of list) await q("update orders set status=$3, version=1 where restaurant_id=$1 and number=$2", [R, n, s]); };
const browser = await chromium.launch();
const cookie = readFileSync("/tmp/comandas/mesa.cookie", "utf8").trim(); const name = cookie.split("=")[0];
const open = async (path) => { const ctx = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }); await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: "http://localhost:3000" }]); const page = await ctx.newPage(); await page.goto(path); return { ctx, page }; };
const art = (page, n) => page.locator(`article[aria-label^="Pedido ${n},"], article[aria-label$=", pedido ${n}"]`);
// 1. cozinha sem internet
await stage([[280, "RECEIVED"], [281, "PREPARING"], [282, "READY"]]);
{ const { ctx, page } = await open("/pedidos/cozinha"); await ctx.setOffline(true); await art(page, 280).getByRole("button", { name: "Começar preparo" }).click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/cozinha-sem-internet.png` }); await ctx.close(); }
// 2. garçom, pedido cancelado em outra tela
await stage([[283, "READY"], [284, "READY"]]);
{ const { ctx, page } = await open("/pedidos/garcom"); await q("update orders set status='CANCELLED', cancel_reason='OTHER', cancel_note='validação', version=version+1 where restaurant_id=$1 and number=283", [R]); await art(page, 283).getByRole("button", { name: "Entregue" }).click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/garcom-cancelado-em-outra-tela.png` }); await ctx.close(); }
// 3. cozinha, ação sem resposta: 60 s depois
await stage([[285, "RECEIVED"], [286, "RECEIVED"]]);
{ const { ctx, page } = await open("/pedidos/cozinha"); await page.route("**/*", (r) => (r.request().method() === "POST" && /version/.test(r.request().postData() ?? "") ? undefined : r.continue())); await art(page, 285).getByRole("button", { name: "Começar preparo" }).click(); await page.waitForTimeout(60_000); const [b] = await q("select status from orders where restaurant_id=$1 and number=285", [R]); console.log("banco 285 após 60 s:", b.status); await page.screenshot({ path: `${out}/cozinha-sem-resposta-60s.png` }); await ctx.close(); }
await browser.close(); await db.end();
