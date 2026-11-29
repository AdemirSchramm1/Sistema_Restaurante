// Teste de carga real (2026-11-29): mesas pedindo pelo QR code ao mesmo tempo, com a cozinha (dois
// cozinheiros), o garçom, o caixa e um garçom lançando pedidos com as telas abertas no navegador.
// Confere no banco que nenhum pedido se perdeu nem repetiu, que todos chegaram à tela da cozinha e
// que o estoque bate. Método e resultados em docs/sistema/04-desempenho.md.
//
// Uso: node scripts/perf/carga.mjs <celulares no navegador> <celulares só HTTP> <pedidos por celular>
// Precisa do app de produção (pnpm build && pnpm start) e do restaurante de exemplo (pnpm db:seed,
// branch claude/project-thread-aqruai). DB_CONTAINER, BASE_URL, RESTAURANT e SEED_DOMAIN mudam o padrão.
import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CONTAINER = process.env.DB_CONTAINER ?? "sistema_restaurante-db-1";
const RESTAURANT = process.env.RESTAURANT ?? "Restaurante Sabor da Serra";
const DOMAIN = process.env.SEED_DOMAIN ?? "sabordaserra.com.br";
const PASS = process.env.SEED_PASSWORD ?? "sabor12345";
const [BROWSER_PHONES = 8, HTTP_PHONES = 48, ROUNDS = 5] = process.argv.slice(2).map(Number);
const sql = (q) =>
  execFileSync("docker", ["exec", CONTAINER, "psql", "-U", "postgres", "-d", "restaurante", "-AtF|", "-c", q])
    .toString()
    .trim();
const rid = sql(`select id from restaurants where name = '${RESTAURANT.replace(/'/g, "''")}'`);
if (!rid) throw new Error(`Restaurante "${RESTAURANT}" não encontrado: rode pnpm db:seed antes.`);
const tables = sql(
  `select name, qr_token from dining_tables where active and restaurant_id = '${rid}' order by length(name), name`,
)
  .split("\n")
  .map((l) => l.split("|"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const t0 = Date.now();
const ts = () => ((Date.now() - t0) / 1000).toFixed(1).padStart(6);
const log = (...a) => console.log(ts(), ...a);

const confirmed = []; // { who, table, number, total, sentAt, okAt }
const failures = []; // { who, what }
const serverErrors = [];
const pageErrors = [];
const seenInKitchen = new Map(); // number -> time first seen
const refreshTimes = { kitchen: [], waiter: [] };
let stop = false;

function watch(page, name) {
  page.on("pageerror", (e) => pageErrors.push({ name, msg: String(e).slice(0, 300) }));
  page.on("console", (m) => {
    if (m.type() === "error") pageErrors.push({ name, msg: m.text().slice(0, 300) });
  });
  page.on("response", (r) => {
    if (r.status() >= 500) serverErrors.push({ name, url: r.url(), status: r.status() });
  });
}

async function login(browser, email, path) {
  const ctx = await browser.newContext({
    baseURL: BASE,
    locale: "pt-BR",
    viewport: { width: 1280, height: 900 },
  });
  const page = await ctx.newPage();
  watch(page, email);
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASS);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30000 });
  await page.goto(path);
  return page;
}

// Mede quanto cada atualização automática demora (pedido RSC da página) e conta as pré-cargas de
// links que vêm junto (antes da correção de 2026-11-29: 12 a 18 por atualização).
const prefetches = { kitchen: 0, waiter: 0 };
function timeRefreshes(page, key) {
  const started = new Map();
  page.on("request", (r) => {
    if (r.headers()["next-router-prefetch"]) prefetches[key]++;
    if (
      r.headers()["rsc"] === "1" &&
      !r.headers()["next-router-prefetch"] &&
      new URL(r.url()).pathname === new URL(page.url()).pathname
    )
      started.set(r, Date.now());
  });
  page.on("requestfinished", (r) => {
    if (started.has(r)) refreshTimes[key].push(Date.now() - started.get(r));
  });
}

async function kitchenBot(page) {
  timeRefreshes(page, "kitchen");
  let maxLag = 0;
  while (!stop) {
    const t = Date.now();
    const names = await page
      .getByRole("article")
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")))
      .catch(() => []);
    maxLag = Math.max(maxLag, Date.now() - t);
    for (const n of names) {
      const m = /^Pedido (\d+),/.exec(n || "");
      if (m && !seenInKitchen.has(+m[1])) seenInKitchen.set(+m[1], Date.now());
    }
    // O chef trabalha: começa um, termina um.
    for (const [region, button] of [
      ["Recebidos", "Começar preparo"],
      ["Em preparo", "Pronto"],
    ]) {
      const b = page.getByRole("region", { name: region }).getByRole("button", { name: button }).first();
      if (await b.isVisible().catch(() => false))
        await b
          .click({ timeout: 5000 })
          .catch((e) => failures.push({ who: "cozinha", what: `${button}: ${e.message.split("\n")[0]}` }));
    }
    await sleep(700);
  }
  return maxLag;
}

async function waiterBot(page) {
  timeRefreshes(page, "waiter");
  while (!stop) {
    const b = page.getByRole("button", { name: "Entregue" }).first();
    if (await b.isVisible().catch(() => false))
      await b
        .click({ timeout: 5000 })
        .catch((e) => failures.push({ who: "garçom", what: `Entregue: ${e.message.split("\n")[0]}` }));
    await sleep(1500);
  }
}

// Garçom lançando pedido pela tela Lançar pedido, numa mesa sorteada.
async function waiterLauncher(page, rounds) {
  for (let i = 0; i < rounds && !stop; i++) {
    const [table] = tables[rnd(0, tables.length - 1)];
    try {
      await page.goto("/pedidos/lancar");
      await page
        .getByRole("list", { name: "Mesas" })
        .getByRole("link", { name: new RegExp(`^Mesa ${table}(?!\\d)`) })
        .click();
      await page.getByRole("button", { name: "Lista" }).click();
      const more = page.getByRole("button", { name: /^Mais um / });
      const n = await more.count();
      await more.nth(rnd(0, n - 1)).click();
      await more.nth(rnd(0, n - 1)).click();
      await page.getByRole("button", { name: /^Carrinho ·/ }).click();
      await page.getByRole("button", { name: "Enviar pedido" }).click();
      const sentAt = Date.now();
      await page
        .getByRole("dialog", { name: `Conferir: Mesa ${table}` })
        .getByRole("button", { name: /^(Confirmar|Lançar mesmo assim)$/ })
        .click();
      const msg = await page
        .getByText(/^Pedido \d+ enviado para a cozinha/)
        .first()
        .textContent({ timeout: 30000 });
      confirmed.push({
        who: "garçom-lança",
        table,
        number: +/\d+/.exec(msg)[0],
        total: null,
        sentAt,
        okAt: Date.now(),
      });
    } catch (e) {
      const loc = (/waiting for (.*)/.exec(e.message) || [])[1];
      failures.push({ who: "garçom-lança", what: e.message.split("\n")[0] + " :: " + loc });
    }
    await sleep(rnd(3000, 8000));
  }
}

const captured = []; // pedidos reais do navegador, para o celular "HTTP" repetir
async function browserPhone(browser, idx, rounds, barrier) {
  const [table, token] = tables[idx % tables.length];
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR", baseURL: BASE });
  const page = await ctx.newPage();
  const who = `cel${idx}-mesa${table}`;
  watch(page, who);
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"] && r.url().endsWith("/cardapio"))
      captured.push({
        action: r.headers()["next-action"],
        tree: r.headers()["next-router-state-tree"],
        body: r.postData(),
      });
  });
  try {
    await page.goto(`/m/${token}`);
    await page.getByRole("heading", { name: `Mesa ${table}` }).waitFor({ timeout: 30000 });
  } catch (e) {
    failures.push({ who, what: "abrir cardápio: " + e.message.split("\n")[0] });
    return;
  }
  let lastText = "";
  for (let r = 0; r < rounds && !stop; r++) {
    try {
      const add = page.getByRole("button", { name: /^Pôr .* no carrinho$/ });
      const n = await add.count();
      for (let k = 0; k < rnd(1, 3); k++) {
        await add.nth(rnd(0, n - 1)).click();
        const addBtn = page.getByRole("button", { name: "Adicionar ao pedido" });
        await addBtn
          .waitFor({ timeout: 3000 })
          .then(() => addBtn.click())
          .catch(() => {});
      }
      await page.getByRole("button", { name: /^Ver pedido/ }).click();
      await page.getByRole("button", { name: "Enviar pedido" }).click();
      const dialog = page.getByRole("dialog", { name: "Confira o pedido" });
      await dialog.waitFor();
      if (barrier && r === 0) await barrier();
      const sentAt = Date.now();
      await dialog.getByRole("button", { name: "Confirmar" }).click();
      const st = page.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" });
      let text = "";
      for (const until = Date.now() + 30000; Date.now() < until; await sleep(100)) {
        text =
          (await st
            .first()
            .textContent({ timeout: 1000 })
            .catch(() => "")) || "";
        if (text && text !== lastText) break;
      }
      if (!text || text === lastText) throw new Error("sem confirmação em 30 s");
      lastText = text;
      const m = /Pedido nº (\d+) · R\$ ([\d.,]+)/.exec(text);
      confirmed.push({ who, table, number: +m[1], total: m[2], sentAt, okAt: Date.now() });
      // fecha o aviso, se tiver botão
      await page.keyboard.press("Escape").catch(() => {});
    } catch (e) {
      failures.push({ who, what: e.message.split("\n")[0] });
      await page.reload().catch(() => {});
    }
    await sleep(rnd(2000, 6000));
  }
  return ctx;
}

// Celular sem navegador: lê o QR (cookie), e manda o mesmo pedido do servidor que o navegador manda.
async function httpPhone(idx, rounds, barrier) {
  const [table, token] = tables[idx % tables.length];
  const who = `http${idx}-mesa${table}`;
  const scan = await fetch(`${BASE}/cardapio/qr/${token}`, { redirect: "manual" });
  const cookie = (scan.headers.get("set-cookie") || "").split(";")[0];
  if (!cookie) return failures.push({ who, what: `QR sem cookie (${scan.status})` });
  // Também carrega o cardápio, como o celular faz.
  const menu = await fetch(`${BASE}/cardapio`, { headers: { cookie } });
  if (menu.status !== 200) failures.push({ who, what: `cardápio ${menu.status}` });
  for (let r = 0; r < rounds && !stop; r++) {
    const tpl = captured[rnd(0, captured.length - 1)];
    const args = JSON.parse(tpl.body);
    args[0].clientRequestId = crypto.randomUUID();
    if (barrier && r === 0) await barrier();
    const sentAt = Date.now();
    try {
      const res = await fetch(`${BASE}/cardapio`, {
        method: "POST",
        headers: {
          cookie,
          "next-action": tpl.action,
          "next-router-state-tree": tpl.tree,
          accept: "text/x-component",
          "content-type": "text/plain;charset=UTF-8",
        },
        body: JSON.stringify(args),
      });
      const text = await res.text();
      if (res.status >= 500) serverErrors.push({ name: who, url: "POST /cardapio", status: res.status });
      const m = /"number":(\d+),"total":"([\d.]+)"/.exec(text);
      if (!m) failures.push({ who, what: `envio ${res.status}: ${text.slice(-200)}` });
      else confirmed.push({ who, table, number: +m[1], total: m[2], sentAt, okAt: Date.now() });
    } catch (e) {
      failures.push({ who, what: "envio: " + e.message });
    }
    await sleep(rnd(1000, 4000));
  }
}

function makeBarrier(n) {
  let count = 0,
    release;
  const p = new Promise((r) => (release = r));
  return async () => {
    if (++count >= n) release();
    await p;
  };
}

await (async () => {
  const startDb = sql("select now()");
  const browser = await chromium.launch();
  log(
    `mesas: ${tables.length}; celulares no navegador: ${BROWSER_PHONES}; celulares HTTP: ${HTTP_PHONES}; rodadas: ${ROUNDS}`,
  );
  const kitchen = await login(browser, `chef@${DOMAIN}`, "/pedidos/cozinha");
  const waiter = await login(browser, `garcom@${DOMAIN}`, "/pedidos/garcom");
  const launcher = await login(browser, `garconete@${DOMAIN}`, "/pedidos/lancar");
  // O caixa fica com a tela aberta, como no salão.
  await login(browser, `caixa@${DOMAIN}`, "/caixa");
  log("telas da equipe abertas");
  const kitchen2 = await login(browser, `cozinha@${DOMAIN}`, "/pedidos/cozinha");
  const kb2 = kitchenBot(kitchen2);
  const kb = kitchenBot(kitchen);
  const wb = waiterBot(waiter);

  // Fase 1: todos os celulares do navegador confirmam no mesmo instante; depois seguem pedindo.
  const barrier = makeBarrier(BROWSER_PHONES);
  const phones = [...Array(BROWSER_PHONES).keys()].map((i) => browserPhone(browser, i, ROUNDS, barrier));
  const wl = waiterLauncher(launcher, ROUNDS * 2);
  while (captured.length < 3) await sleep(200);
  log("primeiros pedidos do navegador capturados; soltando os celulares HTTP (todos juntos na 1ª rodada)");
  const hb = makeBarrier(HTTP_PHONES);
  const https = [...Array(HTTP_PHONES).keys()].map((i) => httpPhone(BROWSER_PHONES + i, ROUNDS, hb));
  await Promise.all([...phones, ...https, wl]);
  log("celulares terminaram; esperando a cozinha alcançar");
  // Tempo para as telas pegarem tudo (cozinha atualiza a cada 5 s).
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline && confirmed.some((c) => !seenInKitchen.has(c.number))) await sleep(500);
  stop = true;
  const maxLag = Math.max(await kb, await kb2);
  await wb;

  // Conferência com o banco.
  const db = sql(
    `select number, total, source, status, table_id from orders where restaurant_id = '${rid}' and submitted_at >= '${startDb}' order by number`,
  )
    .split("\n")
    .filter(Boolean)
    .map((l) => {
      const [number, total, source, status] = l.split("|");
      return { number: +number, total, source, status };
    });
  const dbNums = new Set(db.map((o) => o.number));
  const lost = confirmed.filter((c) => !dbNums.has(c.number));
  const dupNums = db.length - dbNums.size;
  const confirmedNums = new Set(confirmed.map((c) => c.number));
  const dupConfirm = confirmed.length - confirmedNums.size;
  const orphan = db.filter((o) => !confirmedNums.has(o.number));
  const wrongTotal = confirmed.filter(
    (c) => c.total && db.find((o) => o.number === c.number)?.total !== c.total.replace(",", "."),
  );
  const notInKitchen = confirmed.filter((c) => !seenInKitchen.has(c.number));
  const lat = confirmed.map((c) => c.okAt - c.sentAt).sort((a, b) => a - b);
  const toKitchen = confirmed
    .filter((c) => seenInKitchen.has(c.number))
    .map((c) => seenInKitchen.get(c.number) - c.okAt)
    .sort((a, b) => a - b);
  const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(arr.length * p))] : null);
  const tabs = sql(
    `select t.name, count(*) from table_tabs tt join dining_tables t on t.id = tt.table_id where tt.status = 'OPEN' and tt.restaurant_id = '${rid}' group by 1 having count(*) > 1`,
  );
  const startedNoSale = sql(
    `select count(*) from orders o where o.submitted_at >= '${startDb}' and o.status in ('PREPARING','READY','DELIVERED') and not exists (select 1 from stock_movements m where m.order_id = o.id)`,
  );
  const saleDup = sql(
    `select count(*) from (select order_id, item_id from stock_movements where order_id is not null and type = 'SALE_RECIPE' group by 1,2 having count(*) > 1) x`,
  );
  const balanceDiff = sql(
    `select count(*) from stock_balances b where b.restaurant_id = '${rid}' and b.quantity <> (select coalesce(sum(quantity),0) from stock_movements m where m.item_id = b.item_id)`,
  );
  const report = {
    estoque: {
      pedidosIniciadosSemBaixa: +startedNoSale,
      baixaDuplicada: +saleDup,
      saldosDiferentesDaSomaDosLancamentos: +balanceDiff,
    },
    pedidosConfirmados: confirmed.length,
    pedidosNoBanco: db.length,
    perdidos: lost,
    numerosRepetidosNoBanco: dupNums,
    confirmacoesRepetidas: dupConfirm,
    noBancoSemConfirmacao: orphan.length,
    totalDiferente: wrongTotal,
    naoApareceramNaCozinha: notInKitchen.map((c) => c.number),
    contasAbertasDuplicadas: tabs || "nenhuma",
    envioMs: { p50: pct(lat, 0.5), p95: pct(lat, 0.95), max: lat.at(-1) },
    ateACozinhaMs: { p50: pct(toKitchen, 0.5), p95: pct(toKitchen, 0.95), max: toKitchen.at(-1) },
    atualizacaoCozinhaMs: {
      n: refreshTimes.kitchen.length,
      p50: pct(
        refreshTimes.kitchen.sort((a, b) => a - b),
        0.5,
      ),
      max: Math.max(...refreshTimes.kitchen),
    },
    atualizacaoGarcomMs: {
      n: refreshTimes.waiter.length,
      p50: pct(
        refreshTimes.waiter.sort((a, b) => a - b),
        0.5,
      ),
      max: Math.max(...refreshTimes.waiter),
    },
    preCargasDeLinks: prefetches,
    maiorDemoraLendoTelaCozinhaMs: maxLag,
    situacoes: db.reduce((a, o) => ((a[o.status] = (a[o.status] || 0) + 1), a), {}),
    falhas: failures,
    errosDoServidor: serverErrors,
    errosNasTelas: pageErrors,
  };
  mkdirSync("reports", { recursive: true });
  writeFileSync(`reports/carga-${Date.now()}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
})();
