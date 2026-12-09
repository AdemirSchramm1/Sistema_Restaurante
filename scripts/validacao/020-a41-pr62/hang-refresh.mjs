// Com a ação do passo sem resposta, a tela da cozinha continua se atualizando? (conta as checagens e mostra um pedido novo)
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";
const R = "01a252cd-a803-767a-975b-58f377b4e767";
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" }); await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
await q("update orders set status='DELIVERED', version=version+1 where restaurant_id=$1 and status in ('RECEIVED','PREPARING','READY')", [R]);
const [{ a }] = await q("select min(number) a from orders where restaurant_id=$1 and number > 100 and status='DELIVERED' and version=1", [R]).catch(() => [{}]);
const n = 200, novo = 201;
await q("update orders set status='RECEIVED', version=1 where restaurant_id=$1 and number=$2", [R, n]);
const browser = await chromium.launch();
const cookie = readFileSync("/tmp/comandas/mesa.cookie", "utf8").trim(); const name = cookie.split("=")[0];
const ctx = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1400, height: 900 } });
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: "http://localhost:3000" }]);
const page = await ctx.newPage();
await page.goto("/pedidos/cozinha");
const log = [];
const t0 = Date.now();
page.on("request", (r) => { if (r.method() === "POST" || r.url().includes("carimbo")) log.push([Date.now() - t0, r.method(), r.url().replace("http://localhost:3000", ""), (r.postData() ?? "").includes("version") ? "passo" : ""]); });
page.on("requestfinished", (r) => { if (r.method() === "POST" || r.url().includes("carimbo")) log.push([Date.now() - t0, "fim", r.url().replace("http://localhost:3000", "")]); });
await page.route("**/*", (r) => (r.request().method() === "POST" && /version/.test(r.request().postData() ?? "") ? undefined : r.continue()));
await page.locator(`article[aria-label^="Pedido ${n},"]`).getByRole("button", { name: "Começar preparo" }).click();
await page.waitForTimeout(2000);
await q("update orders set status='RECEIVED', version=1 where restaurant_id=$1 and number=$2", [R, novo]);
const seen = [];
for (let i = 0; i < 30; i++) { await page.waitForTimeout(1000); if (await page.locator(`article[aria-label^="Pedido ${novo},"]`).count()) { seen.push(Date.now() - t0); break; } }
console.log(JSON.stringify({ pedidoNovoApareceuEm: seen[0] ?? "não apareceu em 30 s", requisicoes: log.slice(0, 30) }));
await browser.close(); await db.end();
