// Validação A4.1 (PR #62) no main: falha de rede/servidor na cozinha e no garçom.
// Uso: node /tmp/a41/v.mjs [casos separados por vírgula]   (app em localhost:3000, restaurante "mesa")
import { chromium } from "/home/user/Sistema_Restaurante/node_modules/@playwright/test/index.mjs";
import pg from "/home/user/Sistema_Restaurante/node_modules/pg/lib/index.js";
import { readFileSync } from "node:fs";

const base = "http://localhost:3000";
const R = "01a252cd-a803-767a-975b-58f377b4e767";
const only = process.argv[2]?.split(",");
const db = new pg.Client({ connectionString: "postgres://postgres:postgres@localhost:5432/restaurante" });
await db.connect();
const q = async (s, p = []) => (await db.query(s, p)).rows;
const st = async (n) => {
  const r = (await q("select status, version from orders where restaurant_id=$1 and number=$2", [R, n]))[0];
  return `${r.status} v${r.version}`;
};
// Deixa só os pedidos pedidos abertos: [número, situação]
let next = Number(process.env.START ?? 3);
async function stage(statuses) {
  await q(
    "update orders set status='DELIVERED', version=version+1, status_changed_at=now() where restaurant_id=$1 and status in ('RECEIVED','PREPARING','READY')",
    [R],
  );
  const nums = [];
  for (const s of statuses) {
    const n = next++;
    await q("update orders set status=$3, version=1, status_changed_at=now() where restaurant_id=$1 and number=$2", [R, n, s]);
    nums.push(n);
  }
  return nums;
}
const browser = await chromium.launch();
const cookie = readFileSync("/tmp/comandas/mesa.cookie", "utf8").trim();
async function open(path) {
  const name = cookie.split("=")[0];
  const ctx = await browser.newContext({ baseURL: base, viewport: { width: 1400, height: 900 } });
  await ctx.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 120)));
  await page.goto(path);
  // Registra cada nó role=alert/aria-live que entra no DOM (o leitor de tela anuncia nó novo ou texto novo).
  await page.evaluate(() => {
    window.__alerts = [];
    const t0 = performance.now();
    new MutationObserver((ms) => {
      for (const m of ms) {
        for (const n of m.addedNodes) {
          if (!(n instanceof Element)) continue;
          const list = [n, ...n.querySelectorAll("[role=alert],[role=status],[aria-live]")].filter((e) =>
            e.matches("[role=alert],[role=status],[aria-live]"),
          );
          for (const e of list)
            window.__alerts.push({ ms: Math.round(performance.now() - t0), role: e.getAttribute("role"), onde: e.closest("article") ? (e.closest("section")?.getAttribute("aria-label") ?? "cartão") : "fora do cartão", live: e.getAttribute("aria-live"), text: e.textContent.trim().slice(0, 90) });
        }
        if (m.type === "characterData" && m.target.parentElement?.closest("[role=alert],[aria-live]"))
          window.__alerts.push({ ms: Math.round(performance.now() - t0), textChange: m.target.textContent.slice(0, 90) });
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  return { ctx, page, errors };
}
const where = (page, n) =>
  page
    .evaluate((n) => {
      const re = new RegExp(`[Pp]edido ${n}(,|$)`);
      const a = [...document.querySelectorAll("article")].find((x) => re.test(x.getAttribute("aria-label") ?? ""));
      if (!a) return "sumiu";
      const col = a.closest("section")?.getAttribute("aria-label") ?? "na lista";
      const al = a.querySelector("[role=alert]");
      return col + (al ? ` +aviso(${al.getAttribute("role")}): ${al.textContent.trim()}` : "");
    }, n)
    .catch((e) => "erro:" + e.message.slice(0, 40));
const stray = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[role=alert]")].filter((a) => !a.closest("article")).map((a) => a.textContent.trim()),
  );
const banner = (page) => page.evaluate(() => document.body.innerText.includes("Sem conexão"));
async function timeline(page, n, ms, every = 100) {
  const t0 = Date.now();
  const tl = [];
  while (Date.now() - t0 < ms) {
    const s = await where(page, n);
    if (!tl.length || tl.at(-1)[1] !== s) tl.push([Date.now() - t0, s]);
    await page.waitForTimeout(every);
  }
  return tl;
}
const isAnyAction = (r) => r.request().method() === "POST" && !!r.request().headers()["next-action"];
// Só a ação do passo (o formulário leva "version"); a checagem da tela (refresh.ts) passa direto.
const isAction = (r) => isAnyAction(r) && /version/.test(r.request().postData() ?? "");
const out = (o) => console.log(JSON.stringify(o));
const button = (page, n, label) =>
  page
    .locator(`article[aria-label^="Pedido ${n},"], article[aria-label$=", pedido ${n}"]`)
    .getByRole("button", { name: label, exact: true });
const STEPS = [
  { tela: "cozinha", botao: "Começar preparo", status: "RECEIVED" },
  { tela: "cozinha", botao: "Pronto", status: "PREPARING" },
  { tela: "garcom", botao: "Entregue", status: "READY" },
];
async function failMode(ctx, page, mode) {
  if (mode === "offline") await ctx.setOffline(true);
  if (mode === "500") await page.route("**/*", (r) => (isAction(r) ? r.fulfill({ status: 500, body: "Internal Server Error" }) : r.continue()));
  if (mode === "abort") await page.route("**/*", (r) => (isAction(r) ? r.abort("connectionreset") : r.continue()));
  if (mode === "lento35") await page.route("**/*", async (r) => { if (!isAction(r)) return r.continue(); await new Promise((f) => setTimeout(f, 35_000)); await r.continue().catch(() => {}); });
  if (mode === "lento35-500") await page.route("**/*", async (r) => { if (!isAction(r)) return r.continue(); await new Promise((f) => setTimeout(f, 35_000)); await r.fulfill({ status: 504, body: "Gateway Timeout" }).catch(() => {}); });
  if (mode === "pendurado") await page.route("**/*", (r) => (isAction(r) ? undefined : r.continue()));
}

// 1, 2: cada passo em cada modo de falha
for (const mode of ["offline", "500", "abort", "lento35", "lento35-500", "pendurado"]) {
  for (const s of STEPS) {
    const id = `${mode}/${s.botao}`;
    if (only && !only.some((o) => id.startsWith(o))) continue;
    const [n, other] = await stage([s.status, s.status]);
    const { ctx, page, errors } = await open(`/pedidos/${s.tela}`);
    await failMode(ctx, page, mode);
    const antes = await where(page, n);
    await button(page, n, s.botao).click();
    const long = mode.startsWith("lento") || mode === "pendurado";
    const tl = await timeline(page, n, long ? Number(process.env.LONG_MS ?? 42_000) : 3000, long ? 500 : 50);
    let outroCartao = null;
    if (long) {
      // durante a espera já passou; agora: outro cartão aceita toque?
    }
    out({ caso: id, pedido: n, antes, linhaDoTempo: tl, avisosFora: await stray(page), faixaSemConexao: await banner(page), anuncios: await page.evaluate(() => window.__alerts), banco: await st(n), errosJS: errors, url: page.url() });
    await ctx.close();
  }
}

// 2b: com o primeiro toque pendurado, outro cartão aceita toque e chega ao servidor?
if (!only || only.includes("fila")) {
  const [a, b] = await stage(["RECEIVED", "RECEIVED"]);
  const { ctx, page, errors } = await open("/pedidos/cozinha");
  let first = true;
  const held = [];
  await page.route("**/*", (r) => {
    if (!isAction(r)) return r.continue();
    if (first) { first = false; held.push(r); return; }
    return r.continue();
  });
  await button(page, a, "Começar preparo").click();
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await button(page, b, "Começar preparo").click();
  const tlb = await timeline(page, b, 15_000, 250);
  const bancoB = await st(b);
  out({ caso: "fila: 1º toque sem resposta, 2º cartão", a, b, cartaoA: await where(page, a), linhaDoTempoB: tlb, bancoA: await st(a), bancoB, errosJS: errors });
  await held[0]?.continue().catch(() => {});
  await page.waitForTimeout(3000);
  out({ caso: "fila: depois de soltar o 1º", cartaoA: await where(page, a), cartaoB: await where(page, b), bancoA: await st(a), bancoB: await st(b) });
  await ctx.close();
}

// 3: pedido cancelado em outra tela antes do toque (cozinha: Começar e Pronto; garçom: Entregue)
for (const s of STEPS) {
  const id = `cancelado/${s.botao}`;
  if (only && !only.some((o) => id.startsWith(o))) continue;
  const [n] = await stage([s.status, s.status]);
  const { ctx, page, errors } = await open(`/pedidos/${s.tela}`);
  await q("update orders set status='CANCELLED', cancel_reason='OTHER', cancel_note='validação A4.1', version=version+1, status_changed_at=now() where restaurant_id=$1 and number=$2", [R, n]);
  await button(page, n, s.botao).click();
  const tl = await timeline(page, n, 3000, 50);
  const fora = await stray(page);
  const anuncios = await page.evaluate(() => window.__alerts);
  // botão OK fecha?
  const ok = page.getByRole("button", { name: "OK" });
  const temOk = await ok.count();
  if (temOk) await ok.first().click();
  await page.waitForTimeout(300);
  // espera o tique da tela (AutoRefresh) e confere se o aviso continua
  await page.waitForTimeout(7000);
  out({ caso: id, pedido: n, linhaDoTempo: tl, avisosFora: fora, anuncios, botaoOK: temOk, depoisDoOK: await stray(page), banco: await st(n), errosJS: errors });
  await ctx.close();
}

// 4: sem internet, falha, internet volta, novo toque no mesmo cartão sem recarregar
for (const s of STEPS) {
  const id = `volta/${s.botao}`;
  if (only && !only.some((o) => id.startsWith(o))) continue;
  const [n] = await stage([s.status, s.status]);
  const { ctx, page, errors } = await open(`/pedidos/${s.tela}`);
  let navs = 0;
  page.on("framenavigated", (f) => f === page.mainFrame() && navs++);
  await ctx.setOffline(true);
  await button(page, n, s.botao).click();
  await page.waitForTimeout(1500);
  const falhou = await where(page, n);
  // 2º toque ainda sem internet: o aviso é anunciado de novo?
  const before = await page.evaluate(() => window.__alerts.length);
  await button(page, n, s.botao).click();
  await page.waitForTimeout(1500);
  const segundoToque = await page.evaluate((b) => window.__alerts.slice(b), before);
  const falhou2 = await where(page, n);
  await ctx.setOffline(false);
  await page.waitForTimeout(1000);
  const avisoDepoisDaVolta = await where(page, n);
  await button(page, n, s.botao).click();
  const tl = await timeline(page, n, 3000, 100);
  await page.waitForTimeout(7000);
  out({ caso: id, pedido: n, falhou, segundoToqueSemInternet: { tela: falhou2, anunciosNovos: segundoToque }, avisoDepoisDaVolta, toqueComInternet: tl, depoisDoTique: await where(page, n), faixaSemConexao: await banner(page), banco: await st(n), navegacoesDaPagina: navs, errosJS: errors });
  await ctx.close();
}
await browser.close();
await db.end();
