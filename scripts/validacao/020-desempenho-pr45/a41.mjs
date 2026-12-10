// A4.1: recusa do servidor, sem internet e toques rápidos na cozinha e no garçom.
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3000";
const R = "01a24bf6-3841-769c-bed6-caeb1a9ed98b";
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const st = async (n) =>
  (await q("select status, version from orders where restaurant_id=$1 and number=$2 order by business_day desc limit 1", [R, n]))[0];
const browser = await chromium.launch();

async function open(cookieFile, path) {
  const cookie = readFileSync(cookieFile, "utf8").trim();
  const name = cookie.split("=")[0];
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(path);
  return { ctx, page, errors };
}
const card = (page, n) => page.locator(`article[aria-label^="Pedido ${n},"]`);
const column = async (page, n) =>
  page.evaluate((n) => {
    const a = document.querySelector(`article[aria-label^="Pedido ${n},"]`);
    if (!a) return "sumiu";
    const s = a.closest("section");
    return s?.getAttribute("aria-label") ?? s?.querySelector("h2")?.textContent ?? "?";
  }, n);
const firstIn = async (page, region) => {
  const label = await page
    .getByRole("region", { name: region })
    .locator("article")
    .first()
    .getAttribute("aria-label");
  return Number(/Pedido (\d+),/.exec(label)[1]);
};
const alerts = async (page, n) => (await card(page, n).count()) ? card(page, n).locator('[role="alert"]').allInnerTexts() : ["(cartão não está na tela)"];
const report = (o) => console.log(JSON.stringify(o));

// 1. Pedido cancelado em outra tela, depois tocar "Começar preparo"
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const n = await firstIn(page, "Recebidos");
  await q("update orders set status='CANCELLED', cancel_reason='OTHER', cancel_note='validação', version=version+1, status_changed_at=now() where restaurant_id=$1 and number=$2 and status='RECEIVED'", [R, n]);
  await card(page, n).getByRole("button", { name: "Começar preparo" }).click();
  const optimistic = await column(page, n);
  await page.waitForTimeout(2500);
  report({ caso: "1 cancelado em outra tela", pedido: n, logoDepoisDoToque: optimistic, depois: await column(page, n), aviso: await alerts(page, n), banco: await st(n), errosJS: errors });
  await ctx.close();
}
// 2. Outro cozinheiro começou antes (versão mudou)
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const n = await firstIn(page, "Recebidos");
  await q("update orders set status='PREPARING', version=version+1 where restaurant_id=$1 and number=$2 and status='RECEIVED'", [R, n]);
  await card(page, n).getByRole("button", { name: "Começar preparo" }).click();
  await page.waitForTimeout(2500);
  report({ caso: "2 outro cozinheiro começou antes", pedido: n, depois: await column(page, n), aviso: await alerts(page, n), banco: await st(n), errosJS: errors });
  await ctx.close();
}
// 3. Sem internet
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const n = await firstIn(page, "Recebidos");
  await ctx.setOffline(true);
  await card(page, n).getByRole("button", { name: "Começar preparo" }).click();
  const optimistic = await column(page, n);
  await page.waitForTimeout(3000);
  const body = (await page.locator("body").innerText()).slice(0, 200).replace(/\s+/g, " ");
  report({ caso: "3 sem internet (Começar)", pedido: n, logoDepoisDoToque: optimistic, depois: await column(page, n), aviso: await alerts(page, n), banco: await st(n), textoDaTela: body, errosJS: errors });
  await ctx.setOffline(false);
  await page.waitForTimeout(6000);
  report({ caso: "3b internet voltou", depois: await column(page, n), textoDaTela: (await page.locator("body").innerText()).slice(0, 120).replace(/\s+/g, " ") });
  await ctx.close();
}
// 4. Dois toques rápidos: "Começar" e logo "Pronto" no mesmo cartão
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const n = await firstIn(page, "Recebidos");
  await card(page, n).getByRole("button", { name: "Começar preparo" }).click();
  const pronto = card(page, n).getByRole("button", { name: "Pronto" });
  const disabledRightAfter = await pronto.isDisabled().catch(() => "sem botão");
  const t0 = Date.now();
  await pronto.click({ timeout: 15000 });
  const waited = Date.now() - t0;
  await page.waitForTimeout(2500);
  report({ caso: "4 Começar e Pronto em seguida", pedido: n, prontoDesabilitadoLogoApos: disabledRightAfter, msAteProntoAceitarToque: waited, depois: await column(page, n), aviso: await alerts(page, n), banco: await st(n), errosJS: errors });
  await ctx.close();
}
// 5. Toque duplo no mesmo botão "Começar preparo"
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const n = await firstIn(page, "Recebidos");
  const posts = [];
  page.on("request", (r) => r.method() === "POST" && posts.push(r.url()));
  await card(page, n).getByRole("button", { name: "Começar preparo" }).dblclick();
  await page.waitForTimeout(2500);
  report({ caso: "5 toque duplo em Começar", pedido: n, envios: posts.length, depois: await column(page, n), aviso: await alerts(page, n), banco: await st(n), errosJS: errors });
  await ctx.close();
}
// 6. Começar em dois cartões seguidos, depois Pronto no primeiro (ações entrelaçadas)
{
  const { ctx, page, errors } = await open("/tmp/chef.txt", "/pedidos/cozinha");
  const recv = page.getByRole("region", { name: "Recebidos" }).locator("article");
  const a = Number(/Pedido (\d+),/.exec(await recv.nth(0).getAttribute("aria-label"))[1]);
  const b = Number(/Pedido (\d+),/.exec(await recv.nth(1).getAttribute("aria-label"))[1]);
  await card(page, a).getByRole("button", { name: "Começar preparo" }).click();
  await card(page, b).getByRole("button", { name: "Começar preparo" }).click();
  const t0 = Date.now();
  await card(page, a).getByRole("button", { name: "Pronto" }).click({ timeout: 15000 });
  const waited = Date.now() - t0;
  await page.waitForTimeout(2500);
  report({ caso: "6 dois Começar e Pronto", a, b, msAteProntoAceitar: waited, colunas: [await column(page, a), await column(page, b)], banco: [await st(a), await st(b)], errosJS: errors });
  await ctx.close();
}
// 7. Garçom: Entregue sem internet e Entregue de pedido cancelado
{
  const { ctx, page, errors } = await open("/tmp/waiter.txt", "/pedidos/garcom");
  const first = page.locator("article").first();
  const label = await first.getAttribute("aria-label");
  const n = Number(/pedido (\d+)/.exec(label)[1]);
  await ctx.setOffline(true);
  await first.getByRole("button", { name: "Entregue" }).click();
  await page.waitForTimeout(3000);
  const body = (await page.locator("body").innerText()).slice(0, 200).replace(/\s+/g, " ");
  const still = await page.locator(`article[aria-label$="pedido ${n}"]`).count();
  report({ caso: "7 garçom sem internet", pedido: n, cartaoNaTela: still, banco: await st(n), textoDaTela: body, errosJS: errors });
  await ctx.setOffline(false);
  await ctx.close();
}
await browser.close();
await db.end();
