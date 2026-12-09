import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const BASE = "http://localhost:3000";
const R = "01a23c93-1f82-7749-9c06-d51f8481f63f";
const sql = (q) => execFileSync("docker", ["exec", "sistema_restaurante-db-1", "psql", "-U", "postgres", "-d", "restaurante", "-AtF|", "-c", q]).toString().trim();
const cards = sql(`select number, qr_token from tab_cards where restaurant_id='${R}' and number <= 40 order by number`).split("\n").map((l) => l.split("|"));
const tabletCookie = readFileSync("/tmp/val/comandas/comanda-tablet.cookie", "utf8").trim();
const PHONES = +(process.argv[2] ?? 3), ROUNDS = +(process.argv[3] ?? 3);
// 1) captura o envio real do navegador
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR", baseURL: BASE });
const page = await ctx.newPage();
let tpl;
page.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"] && r.url().endsWith("/cardapio")) tpl = { action: r.headers()["next-action"], tree: r.headers()["next-router-state-tree"], body: r.postData() }; });
const c45 = sql(`select qr_token from tab_cards where restaurant_id='${R}' and number=45`);
await page.goto(`/c/${c45}`);
console.log("topo do cardápio:", (await page.locator("header, h1").first().innerText()).replace(/\s+/g, " ").slice(0, 80));
await page.getByRole("button", { name: /^Pôr .* no carrinho$/ }).first().click();
const addBtn = page.getByRole("button", { name: "Adicionar ao pedido" });
await addBtn.waitFor({ timeout: 3000 }).then(() => addBtn.click()).catch(() => {});
await page.getByRole("button", { name: /^Ver pedido/ }).click();
await page.getByRole("button", { name: "Enviar pedido" }).click();
const dialog = page.getByRole("dialog", { name: "Confira o pedido" });
await dialog.getByRole("button", { name: "Confirmar" }).click();
await page.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" }).first().waitFor({ timeout: 15000 });
await browser.close();
if (!tpl) throw new Error("sem envio capturado");
console.log("payload do celular:", tpl.body.slice(0, 160));
const startDb = sql("select now()");
// 2) carga
const confirmed = [], failures = [];
let release, count = 0; const gate = new Promise((r) => (release = r));
const total = cards.length * PHONES + cards.length;
const barrier = async () => { if (++count >= total) release(); await gate; };
async function send(who, cookie, extra) {
  const args = JSON.parse(tpl.body); args[0].clientRequestId = crypto.randomUUID(); Object.assign(args[0], extra);
  const t = Date.now();
  const res = await fetch(`${BASE}/cardapio`, { method: "POST", headers: { cookie, "next-action": tpl.action, "next-router-state-tree": tpl.tree, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" }, body: JSON.stringify(args) });
  const text = await res.text();
  const m = /"number":(\d+),"total":"([\d.]+)"/.exec(text);
  if (m) confirmed.push({ who, number: +m[1], ms: Date.now() - t }); else failures.push({ who, status: res.status, text: text.slice(-160) });
}
const jobs = [];
for (const [n, code] of cards) {
  for (let p = 0; p < PHONES; p++) jobs.push((async () => {
    const scan = await fetch(`${BASE}/cardapio/comanda/${code}`, { redirect: "manual" });
    const cookie = (scan.headers.get("set-cookie") || "").split(";")[0];
    if (!cookie) { failures.push({ who: `cel${n}.${p}`, status: scan.status }); await barrier(); return; }
    for (let r = 0; r < ROUNDS; r++) { if (r === 0) await barrier(); await send(`cel${n}.${p}`, cookie, {}); }
  })());
  // tablet da Mesa 12 manda para a mesma comanda no mesmo instante do primeiro pedido do celular
  jobs.push((async () => { await barrier(); await send(`tab${n}`, tabletCookie, { cardCode: code }); })());
}
const t0 = Date.now();
await Promise.all(jobs);
const ms = confirmed.map((c) => c.ms).sort((a, b) => a - b);
const pct = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
console.log(`enviados ${confirmed.length + failures.length}, confirmados ${confirmed.length}, falhas ${failures.length}, em ${Date.now() - t0} ms; envio p50 ${pct(0.5)} ms, p95 ${pct(0.95)} ms, máx ${ms.at(-1)} ms`);
if (failures.length) console.log("falhas:", JSON.stringify(failures.slice(0, 5)));
console.log("no banco:", sql(`select count(*) || ' pedidos, ' || count(distinct (business_day, number)) || ' números distintos, sem conta: ' || count(*) filter (where tab_id is null) || ', sem comanda: ' || count(*) filter (where card_id is null) from orders where restaurant_id='${R}' and created_at >= '${startDb}'`));
console.log("comandas com mais de uma conta aberta:", sql(`select count(*) from (select card_id from table_tabs where restaurant_id='${R}' and status='OPEN' and card_id is not null group by 1 having count(*)>1) x`));
console.log("pedido com comanda diferente da conta:", sql(`select count(*) from orders o join table_tabs t on t.id=o.tab_id where o.restaurant_id='${R}' and o.card_id is distinct from t.card_id`));
console.log("contas abertas por comanda 1..40:", sql(`select count(*) from table_tabs t join tab_cards c on c.id=t.card_id where t.restaurant_id='${R}' and t.status='OPEN' and c.number<=40`));
