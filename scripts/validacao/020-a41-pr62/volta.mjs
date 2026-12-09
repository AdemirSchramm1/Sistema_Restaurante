// Item 4 repetido: sem internet, falha, internet volta, novo toque (sem recarregar). Uso: node volta.mjs <espera_ms> <vezes> <botao>
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";
const R = "01a252cd-a803-767a-975b-58f377b4e767";
const [wait = "1000", times = "5", botao = "Começar preparo"] = process.argv.slice(2);
const steps = { "Começar preparo": ["cozinha", "RECEIVED"], Pronto: ["cozinha", "PREPARING"], Entregue: ["garcom", "READY"] };
const [tela, status] = steps[botao];
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" }); await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const browser = await chromium.launch();
const cookie = readFileSync("/tmp/comandas/mesa.cookie", "utf8").trim(); const name = cookie.split("=")[0];
let n = Number(process.env.START ?? 230);
for (let i = 0; i < Number(times); i++, n++) {
  await q("update orders set status='DELIVERED', version=version+1 where restaurant_id=$1 and status in ('RECEIVED','PREPARING','READY')", [R]);
  await q("update orders set status=$3, version=1 where restaurant_id=$1 and number=$2", [R, n, status]);
  const ctx = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: "http://localhost:3000" }]);
  const page = await ctx.newPage();
  const log = []; const t0 = Date.now();
  page.on("console", (m) => log.push(`${Date.now() - t0} console.${m.type()}: ${m.text().slice(0, 150)}`));
  page.on("requestfailed", (r) => log.push(`${Date.now() - t0} falhou ${r.method()} ${r.url().slice(21)} ${r.failure()?.errorText}`));
  page.on("response", (r) => r.request().method() === "POST" && log.push(`${Date.now() - t0} resposta ${r.status()} ${r.url().slice(21)}`));
  page.on("framenavigated", (f) => f === page.mainFrame() && log.push(`${Date.now() - t0} navegou ${f.url().slice(21)}`));
  await page.goto(`/pedidos/${tela}`);
  const btn = page.locator(`article[aria-label^="Pedido ${n},"], article[aria-label$=", pedido ${n}"]`).getByRole("button", { name: botao, exact: true });
  await ctx.setOffline(true); log.push(`${Date.now() - t0} offline`);
  for (let k = 0; k < Number(process.env.TAPS ?? 1); k++) { await btn.click(); await page.waitForTimeout(1500); }
  await ctx.setOffline(false); log.push(`${Date.now() - t0} online`);
  await page.waitForTimeout(Number(wait));
  log.push(`${Date.now() - t0} toque`);
  await btn.click(); await page.waitForTimeout(2500);
  const [r] = await q("select status, version from orders where restaurant_id=$1 and number=$2", [R, n]);
  console.log(JSON.stringify({ i, pedido: n, espera: wait, banco: `${r.status} v${r.version}`, log }));
  await ctx.close();
}
await browser.close(); await db.end();
