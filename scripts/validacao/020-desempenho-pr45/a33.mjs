// A3.3/A3.4: quanto tempo cada tela leva para mostrar uma mudança que o carimbo vê e uma que não vê.
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";

const base = "http://localhost:3000";
const cookie = readFileSync("/tmp/cookie.txt", "utf8").trim();
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const browser = await chromium.launch();
const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
const name = cookie.split("=")[0];
await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);

const screens = { caixa: "/caixa", cozinha: "/pedidos/cozinha", lancar: "/pedidos/lancar" };
const pages = {};
const net = {};
for (const [k, path] of Object.entries(screens)) {
  const p = await ctx.newPage();
  net[k] = { stamps: 0, stampBytes: 0, refreshes: 0, log: [] };
  p.on("response", async (r) => {
    const t = Date.now();
    if (r.url().includes("/api/tela/carimbo")) {
      net[k].stamps++;
      try { net[k].stampBytes += (await r.body()).length; } catch {}
      net[k].log.push([t, "carimbo"]);
    } else if (r.request().method() === "POST") {
      net[k].refreshes++;
      net[k].log.push([t, "tela inteira"]);
    }
  });
  await p.goto(path);
  pages[k] = p;
}
const t0 = Date.now();
const watchText = (k, text) =>
  pages[k]
    .waitForFunction((t) => document.body.innerText.includes(t), text, { timeout: 120000, polling: 100 })
    .then(() => (Date.now() - tChange) / 1000)
    .catch(() => "não apareceu em 120 s");

// Deixa passar a primeira atualização inteira (a primeira pergunta sempre busca a tela inteira).
await new Promise((r) => setTimeout(r, 25000));
for (const k of Object.keys(net)) net[k] = { ...net[k], stamps: 0, stampBytes: 0, refreshes: 0, log: [] };
await new Promise((r) => setTimeout(r, 30000));
const idle = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, { carimbos: v.stamps, bytesPorCarimbo: v.stamps ? v.stampBytes / v.stamps : null, telaInteira: v.refreshes }]));
console.log("30 s sem mudança:", JSON.stringify(idle));

// Mudança que o carimbo NÃO vê: renomear a mesa 7 (aparece no Caixa, na Cozinha e no Lançar).
const stampBefore = await (await fetch(`${base}/api/tela/carimbo?tela=caixa`, { headers: { cookie } })).json();
let tChange = Date.now();
await q("update dining_tables set name = 'Sete', name_normalized = 'sete', version = version + 1 where name = '7' and restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b'");
const stampAfter = await (await fetch(`${base}/api/tela/carimbo?tela=caixa`, { headers: { cookie } })).json();
const rename = await Promise.all(Object.keys(pages).map(async (k) => [k, await watchText(k, "Sete")]));
console.log("renomear mesa: carimbo do caixa mudou?", stampBefore.stamp !== stampAfter.stamp, "| segundos até aparecer:", JSON.stringify(Object.fromEntries(rename)));

// Mudança que o carimbo vê: pedido 83 passa a Em preparo (versão sobe).
await new Promise((r) => setTimeout(r, 3000));
tChange = Date.now();
await q("update orders set status = 'PREPARING', version = version + 1 where number = 83 and restaurant_id = '01a24bf6-3841-769c-bed6-caeb1a9ed98b' and business_day = (select max(business_day) from orders where number = 83)");
const moved = await pages.cozinha
  .waitForFunction(() => {
    const r = [...document.querySelectorAll('section')].find((s) => s.getAttribute('aria-label')?.startsWith('Em preparo') || s.querySelector('h2')?.textContent?.startsWith('Em preparo'));
    return r && r.innerText.includes('83');
  }, null, { timeout: 60000, polling: 100 })
  .then(() => (Date.now() - tChange) / 1000)
  .catch(() => "não apareceu");
console.log("pedido muda de situação: segundos até a cozinha mostrar:", moved);

await q("update dining_tables set name = '7', name_normalized = '7', version = version + 1 where name = 'Sete'");
await browser.close();
await db.end();
