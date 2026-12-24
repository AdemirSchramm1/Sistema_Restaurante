// Teste de carga real: o salão cheio pedindo ao mesmo tempo, com a cozinha (dois cozinheiros), o garçom,
// a garçonete lançando pedidos e o caixa com as telas abertas no navegador. Roda nos dois modos de conta
// (spec 021): Conta por mesa (QR code da mesa, tablet e garçom) e Comanda (várias comandas por mesa, pelos
// mesmos três canais). No fim o caixa recebe e fecha todas as contas e fecha o turno, e o roteiro confere
// sozinho: nenhum pedido perdido ou repetido, nenhuma comanda (ou mesa) com duas contas, o total do turno
// igual à soma das contas fechadas, todo pedido na tela da cozinha e o estoque batendo. Sai com código 1
// quando alguma conferência falha. Método e resultados em docs/sistema/04-desempenho.md ("Carga real").
//
// Uso: node scripts/perf/carga.mjs [mesa|comanda|ambos] [celulares no navegador] [celulares só HTTP]
//                                  [pedidos por aparelho]
//      node scripts/perf/carga.mjs --curta      (versão de cerca de 1 minuto, a da CI)
// Precisa do app de produção (pnpm build && pnpm start) e do banco migrado; cria o próprio restaurante
// (scripts/perf/carga-seed.mts). Lê .env.local como os scripts de banco. MESAS, COMANDAS_POR_MESA,
// TABLETS_NAVEGADOR e BASE_URL mudam o padrão.
import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { qrVideo } from "../../tests/support/qr-video.ts";
import { audit, cents, percentile } from "./carga-conferencia.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const short = process.argv.includes("--curta");
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const MODES = { mesa: ["mesa"], comanda: ["comanda"], ambos: ["mesa", "comanda"] }[args[0] ?? "ambos"];
if (!MODES) throw new Error("Modo: mesa, comanda ou ambos");
const num = (v, fallback) => (v === undefined ? fallback : Number(v));
const CONFIG = short
  ? { browserPhones: 2, httpPhones: 12, rounds: 2, tables: 6, cardsPerTable: 2, browserTablets: 1 }
  : {
      browserPhones: num(args[1], 8),
      httpPhones: num(args[2], 48),
      rounds: num(args[3], 5),
      tables: num(process.env.MESAS, 12),
      cardsPerTable: num(process.env.COMANDAS_POR_MESA, 3),
      browserTablets: num(process.env.TABLETS_NAVEGADOR, 2),
    };
// O QR code aceita até 10 pedidos por leitura (spec 009): mais rodadas dariam recusa, não carga.
if (CONFIG.rounds > 10) throw new Error("Até 10 pedidos por aparelho (limite do QR code)");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// Todo mundo no Wi-Fi do restaurante (spec 028): celulares, tablets e equipe saem com o mesmo IP, o
// pior caso do limite por IP. Na Vercel o IP vem do X-Forwarded-For, que a Vercel grava.
const SALON_IP = process.env.IP_DO_SALAO ?? "203.0.113.28";
const SALON = { "x-forwarded-for": SALON_IP };
const DB_URL = process.env.DATABASE_MIGRATION_URL;
if (!DB_URL) throw new Error("Defina DATABASE_MIGRATION_URL (ou copie .env.example para .env.local)");

// Os ids das Server Actions saem do build (o mesmo app que responde em BASE_URL). Antes o roteiro
// copiava o primeiro POST do celular para /cardapio, e desde 2026-11-29 esse POST pode ser a
// atualização da tela (refreshScreenAction, corpo []), não o envio do pedido.
const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")).node;
const actionId = (name) => {
  const id = Object.keys(manifest).find((k) => manifest[k].exportedName === name);
  if (!id) throw new Error(`Server Action ${name} não está no build: rode pnpm build`);
  return id;
};
const SUBMIT = actionId("submitOrderAction");
const STAFF_SUBMIT = actionId("placeStaffOrderAction");
const REFRESH = actionId("refreshScreenAction");

const db = new pg.Pool({ connectionString: DB_URL, max: 3 });
const q = async (text, values) => (await db.query(text, values)).rows;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (list) => list[rnd(0, list.length - 1)];
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const cardLabel = (n) => `Comanda ${String(n).padStart(3, "0")}`;

function seed(mode) {
  const cards = mode === "comanda" ? CONFIG.tables * CONFIG.cardsPerTable : 0;
  const out = execFileSync(
    "node_modules/.bin/tsx",
    ["scripts/perf/carga-seed.mts", mode, String(CONFIG.tables), String(cards)],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  return JSON.parse(out.trim().split("\n").at(-1));
}

/** Uma rodada completa num restaurante novo, num modo de conta. */
async function runMode(mode) {
  const s = seed(mode);
  const startedAt = new Date();
  // Comanda i senta na mesa i % mesas: cada mesa tem COMANDAS_POR_MESA comandas.
  const people =
    mode === "comanda"
      ? s.cards.map((c, i) => ({ card: c, table: s.tables[i % s.tables.length] }))
      : s.tables.map((t) => ({ card: null, table: t }));
  const cardsAt = (table) => people.filter((p) => p.table.name === table.name && p.card).map((p) => p.card);

  const confirmed = []; // { who, channel, requestId, shown, card, table, sentAt, okAt }
  const failures = [];
  const serverErrors = [];
  const pageErrors = [];
  const seenInKitchen = new Map();
  const refreshTimes = { kitchen: [], waiter: [] };
  const missedTaps = { kitchen: 0, waiter: 0 };
  const stamps = { kitchen: 0, waiter: 0 };
  const duplicateOpenTabsSeen = new Set();
  let stopOrdering = false;
  let rescans = 0;
  let stopStaff = false;

  const browser = await chromium.launch();
  const extraBrowsers = [];

  function watch(page, name) {
    page.on("pageerror", (e) => pageErrors.push({ name, msg: String(e).slice(0, 300) }));
    page.on("console", (m) => {
      if (m.type() === "error") pageErrors.push({ name, msg: m.text().slice(0, 300) });
    });
    page.on("response", (r) => {
      if (r.status() >= 500) serverErrors.push({ name, url: r.url(), status: r.status() });
    });
  }

  /**
   * O id de cada envio (clientRequestId) que a página manda pela Server Action. O número e o total
   * gravados vêm do banco por esse id no fim (`resolve`): ler o corpo da resposta no navegador não é
   * confiável (na CI de 2026-12-09, `response.text()` não devolveu o corpo de 7 envios que a tela
   * confirmou e o banco gravou).
   */
  function orderRequests(page) {
    const ids = [];
    page.on("request", (r) => {
      const action = r.headers()["next-action"];
      if (r.method() !== "POST" || (action !== SUBMIT && action !== STAFF_SUBMIT)) return;
      const m = /"clientRequestId":"([0-9a-f-]{36})"/.exec(r.postData() ?? "");
      if (m) ids.push(m[1]);
    });
    return ids;
  }

  async function login(email, to) {
    const ctx = await browser.newContext({
      extraHTTPHeaders: SALON,
      baseURL: BASE,
      locale: "pt-BR",
      viewport: { width: 1280, height: 900 },
    });
    const page = await ctx.newPage();
    watch(page, email.split("@")[0]);
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha").fill(s.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30000 });
    await page.goto(to);
    return page;
  }

  // Cada atualização automática (regra 12): pergunta o carimbo (GET /api/tela/carimbo) e, quando mudou,
  // busca a tela pela Server Action refreshScreenAction. Mede a busca da tela e conta os carimbos.
  function timeRefreshes(page, key) {
    const started = new Map();
    page.on("request", (r) => {
      if (new URL(r.url()).pathname === "/api/tela/carimbo") stamps[key]++;
      if (r.method() === "POST" && r.headers()["next-action"] === REFRESH) started.set(r, Date.now());
    });
    page.on("requestfinished", (r) => {
      if (started.has(r)) refreshTimes[key].push(Date.now() - started.get(r));
    });
  }

  async function kitchenBot(page, from) {
    timeRefreshes(page, "kitchen");
    let maxLag = 0;
    while (!stopStaff) {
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
      // O chef trabalha: começa um e termina um (cada cozinheiro pega por uma ponta da coluna).
      let clicked = false;
      for (const [region, button] of [
        ["Recebidos", "Começar preparo"],
        ["Em preparo", "Pronto"],
      ]) {
        const all = page
          .getByRole("region", { name: region })
          .getByRole("button", { name: button, exact: true });
        const b = from === "first" ? all.first() : all.last();
        if (await b.isVisible().catch(() => false)) {
          clicked = true;
          // O cartão pode sair da coluna entre ver e tocar (o outro cozinheiro tocou nele, ou a tela se
          // atualizou): o toque não acontece. Isso é do roteiro, não do app; conta à parte.
          await b.click({ timeout: 2000 }).catch(() => missedTaps.kitchen++);
        }
      }
      await sleep(clicked ? 250 : 700);
    }
    return maxLag;
  }

  async function waiterBot(page, from) {
    if (from === "first") timeRefreshes(page, "waiter");
    else await page.goto("/pedidos/garcom");
    while (!stopStaff) {
      const all = page.getByRole("button", { name: "Entregue", exact: true });
      const b = from === "first" ? all.first() : all.last();
      const visible = await b.isVisible().catch(() => false);
      if (visible) await b.click({ timeout: 2000 }).catch(() => missedTaps.waiter++);
      await sleep(visible ? 250 : 1000);
    }
  }

  // Garçonete lançando pelo Lançar pedido: mesa sorteada e, no modo Comanda, o número de uma comanda
  // daquela mesa digitado na etapa "Leia a comanda do cliente".
  async function launcher(page, rounds) {
    const requests = orderRequests(page);
    for (let i = 0; i < rounds && !stopOrdering; i++) {
      const who = mode === "comanda" ? pick(people) : { card: null, table: pick(s.tables) };
      const table = who.table.name;
      try {
        await page.goto("/pedidos/lancar");
        await page.evaluate(() => localStorage.clear());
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
        if (who.card) {
          const step = page.getByRole("dialog", { name: "Leia a comanda do cliente" });
          await step.getByLabel("Número da comanda").fill(String(who.card.number));
          await step.getByRole("button", { name: "Usar o número" }).click();
        }
        const before = requests.length;
        const sentAt = Date.now();
        await page
          .getByRole("dialog", { name: new RegExp(`^Conferir: Mesa ${table}(?!\\d)`) })
          .getByRole("button", { name: /^(Confirmar|Lançar mesmo assim)$/ })
          .click();
        const ack = page.getByText(/^Pedido \d+ enviado para a cozinha/).first();
        await ack.waitFor({ timeout: 30000 });
        const okAt = Date.now();
        const text = await ack.textContent();
        const requestId = requests[before];
        if (!requestId) throw new Error("tela confirmou sem envio ao servidor");
        confirmed.push({
          who: "garçonete",
          channel: "garçom",
          requestId,
          // "Pedido 5 enviado para a cozinha · Mesa 12 · Comanda 045 · R$ 68,00"
          shown: { number: +/^Pedido (\d+) /.exec(text)[1], total: /R\$ ([\d.,]+)/.exec(text)?.[1] ?? null },
          card: who.card?.number ?? null,
          table,
          sentAt,
          okAt,
        });
      } catch (e) {
        failures.push({ who: "garçonete", what: e.message.split("\n")[0] });
      }
      await sleep(rnd(1000, 4000));
    }
  }

  async function phoneStart(page, person) {
    if (person.card) {
      await page.goto(`/c/${person.card.code}`);
      await page
        .getByRole("heading", { level: 1, name: cardLabel(person.card.number) })
        .waitFor({ timeout: 30000 });
    } else {
      await page.goto(`/m/${person.table.qrToken}`);
      await page.getByRole("heading", { name: `Mesa ${person.table.name}` }).waitFor({ timeout: 30000 });
    }
  }

  // Celular ou tablet no navegador: monta o carrinho, toca em Confirmar (a primeira rodada todos juntos)
  // e espera a confirmação na tela. O número e o total vêm da resposta do servidor.
  async function browserDevice(kind, idx, person, barrier) {
    const tablet = kind === "tablet";
    let b = browser;
    if (tablet && mode === "comanda") {
      // A câmera da frente do tablet vê o cartão desta comanda: um navegador por câmera.
      const file = path.join(tmpdir(), `carga-camera-${person.card.number}-${Date.now()}.y4m`);
      writeFileSync(file, qrVideo(`${BASE}/c/${person.card.code}`));
      b = await chromium.launch({
        args: [
          "--use-fake-ui-for-media-stream",
          "--use-fake-device-for-media-stream",
          `--use-file-for-fake-video-capture=${file}`,
        ],
      });
      extraBrowsers.push(b);
    }
    const device = tablet ? devices["Galaxy Tab S4 landscape"] : devices["Pixel 7"];
    const page = await (
      await b.newContext({ ...device, locale: "pt-BR", baseURL: BASE, extraHTTPHeaders: SALON })
    ).newPage();
    const who = `${tablet ? "tab" : "cel"}${idx}-${person.card ? cardLabel(person.card.number) : `mesa${person.table.name}`}`;
    watch(page, who);
    const requests = orderRequests(page);
    try {
      if (tablet) {
        await page.goto(`/t/${person.table.tabletToken}`);
        const welcome = page.getByRole("region", { name: "Boas-vindas" });
        await welcome.getByRole("button", { name: "Ver o cardápio" }).click({ timeout: 30000 });
        await welcome.waitFor({ state: "detached" });
      } else await phoneStart(page, person);
    } catch (e) {
      failures.push({ who, what: "abrir cardápio: " + e.message.split("\n")[0] });
      if (barrier) barrier();
      return;
    }
    const scope = tablet ? page.locator("main") : page;
    let lastText = "";
    for (let r = 0; r < CONFIG.rounds && !stopOrdering; r++) {
      try {
        const add = scope.getByRole("button", { name: /^Pôr .* no carrinho$/ });
        const n = await add.count();
        for (let k = 0; k < rnd(1, 3); k++) await add.nth(rnd(0, n - 1)).click();
        if (!tablet) await page.getByRole("button", { name: /^Ver pedido/ }).click();
        await scope.getByRole("button", { name: "Enviar pedido" }).click();
        let confirm;
        if (tablet && mode === "comanda") {
          await page.getByRole("dialog", { name: "Leia a sua comanda" }).waitFor();
          confirm = page.getByRole("dialog", { name: `Enviar para a ${cardLabel(person.card.number)}?` });
        } else confirm = page.getByRole("dialog", { name: "Confira o pedido" });
        await confirm.waitFor({ timeout: 30000 });
        if (barrier && r === 0) await barrier();
        const before = requests.length;
        const sentAt = Date.now();
        await confirm.getByRole("button", { name: "Confirmar" }).click();
        const ack = tablet
          ? page.getByTestId("tablet-sent")
          : page.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" });
        // O aviso do celular da rodada anterior pode continuar na tela: espera o texto mudar.
        let text = "";
        for (const until = Date.now() + 30000; Date.now() < until; await sleep(50)) {
          text = tablet
            ? (await ack
                .first()
                .isVisible()
                .catch(() => false))
              ? "ok"
              : ""
            : ((await ack
                .first()
                .textContent({ timeout: 100 })
                .catch(() => "")) ?? "");
          if (text && text !== lastText) break;
        }
        if (!text || text === lastText) throw new Error("sem confirmação na tela em 30 s");
        if (!tablet) lastText = text;
        const okAt = Date.now();
        const requestId = requests[before];
        if (!requestId) throw new Error("tela confirmou sem envio ao servidor");
        // O celular mostra "Pedido nº 12 · R$ 28,00"; o tablet só "Pedido enviado para a cozinha".
        const m = /Pedido nº (\d+) · R\$ ([\d.,]+)/.exec(text);
        confirmed.push({
          who,
          channel: tablet ? "tablet" : "celular",
          requestId,
          shown: m ? { number: +m[1], total: m[2] } : null,
          card: person.card?.number ?? null,
          // O celular da comanda pede sem mesa (spec 021, US6).
          table: person.card && !tablet ? null : person.table.name,
          sentAt,
          okAt,
        });
        if (tablet)
          await ack
            .first()
            .waitFor({ state: "detached", timeout: 15000 })
            .catch(() => {});
        else await page.keyboard.press("Escape").catch(() => {});
      } catch (e) {
        failures.push({ who, what: e.message.split("\n")[0] });
        if (barrier && r === 0) barrier();
        await page.reload().catch(() => {});
        if (tablet)
          await page
            .getByRole("button", { name: "Ver o cardápio" })
            .click({ timeout: 5000 })
            .catch(() => {});
      }
      await sleep(rnd(2000, 5000));
    }
  }

  /** Segue os redirecionamentos guardando os cookies, como o navegador faz ao ler o QR code. */
  async function scan(url, previous = "") {
    const jar = new Map(previous ? previous.split("; ").map((kv) => kv.split(/=(.*)/s).slice(0, 2)) : []);
    for (let i = 0; i < 5; i++) {
      const res = await fetch(new URL(url, BASE), {
        redirect: "manual",
        headers: { ...SALON, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") },
      });
      for (const c of res.headers.getSetCookie()) {
        const [kv] = c.split(";");
        const eq = kv.indexOf("=");
        jar.set(kv.slice(0, eq), kv.slice(eq + 1));
      }
      const next = res.headers.get("location");
      if (!next || res.status < 300 || res.status >= 400 || next === "/cardapio") break;
      url = next;
    }
    return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  // Celular ou tablet sem navegador: lê o QR code (ou liga o tablet) e manda o mesmo envio que a tela
  // manda (submitOrderAction). O tablet no modo Comanda manda o código da comanda lida a cada envio.
  async function httpDevice(kind, idx, person, barrier) {
    const tablet = kind === "tablet";
    const who = `http-${tablet ? "tab" : "cel"}${idx}-${person.card ? cardLabel(person.card.number) : `mesa${person.table.name}`}`;
    let cookie = "";
    try {
      cookie = await scan(
        tablet
          ? `/t/${person.table.tabletToken}`
          : person.card
            ? `/c/${person.card.code}`
            : `/m/${person.table.qrToken}`,
      );
      if (!cookie) throw new Error("sem cookie");
      const menu = await fetch(`${BASE}/cardapio`, { headers: { ...SALON, cookie } });
      if (menu.status !== 200) throw new Error(`cardápio ${menu.status}`);
    } catch (e) {
      failures.push({ who, what: "abrir cardápio: " + e.message });
      if (barrier) barrier();
      return;
    }
    const qrUrl = person.card ? `/c/${person.card.code}` : `/m/${person.table.qrToken}`;
    for (let r = 0; r < CONFIG.rounds && !stopOrdering; r++) {
      // Na metade, o celular lê o QR code de novo, como quem passou dos 20 minutos (spec 028: a
      // releitura conta no limite da comanda, da mesa e do IP e não pode ser barrada).
      if (!tablet && r > 0 && r === Math.floor(CONFIG.rounds / 2)) {
        const again = await scan(qrUrl, cookie);
        if (again === cookie) {
          failures.push({ who, what: "ler o QR code de novo: barrado (sem acesso novo)" });
          break;
        }
        cookie = again;
        rescans++;
      }
      const lines = [...Array(rnd(1, 3))].map(() => {
        const p = pick(s.products);
        return { recipeId: p.id, quantity: rnd(1, 2), unitPrice: p.price, addons: [], removals: [] };
      });
      // O tablet atende as comandas da mesa: cada envio, uma comanda lida (a 1ª rodada, a da pessoa).
      const card =
        tablet && mode === "comanda" ? (r === 0 ? person.card : pick(cardsAt(person.table))) : person.card;
      const body = [
        { clientRequestId: crypto.randomUUID(), lines, ...(tablet && card ? { cardCode: card.code } : {}) },
      ];
      if (barrier && r === 0) await barrier();
      const sentAt = Date.now();
      try {
        const res = await fetch(`${BASE}/cardapio`, {
          method: "POST",
          headers: {
            ...SALON,
            cookie,
            "next-action": SUBMIT,
            accept: "text/x-component",
            "content-type": "text/plain;charset=UTF-8",
          },
          body: JSON.stringify(body),
        });
        const text = await res.text();
        if (res.status >= 500) serverErrors.push({ name: who, url: "POST /cardapio", status: res.status });
        const m = /"number":(\d+),"total":"([\d.]+)"/.exec(text);
        if (!m) failures.push({ who, what: `envio ${res.status}: ${text.slice(-200)}` });
        else
          confirmed.push({
            who,
            channel: tablet ? "tablet" : "celular",
            requestId: body[0].clientRequestId,
            shown: { number: +m[1], total: m[2] },
            card: card?.number ?? null,
            table: person.card && !tablet ? null : person.table.name,
            sentAt,
            okAt: Date.now(),
          });
      } catch (e) {
        failures.push({ who, what: "envio: " + e.message });
      }
      await sleep(rnd(1000, 4000));
    }
  }

  function makeBarrier(n) {
    let count = 0;
    let release;
    const p = new Promise((r) => (release = r));
    if (n <= 0) release();
    return async () => {
      if (++count >= n) release();
      await p;
    };
  }

  // Durante a carga, o banco nunca pode ter duas contas abertas da mesma comanda (ou mesa).
  async function watchOpenTabs() {
    while (!stopStaff) {
      const rows = await q(
        `select coalesce('Comanda ' || c.number, 'Mesa ' || t.name) as owner
           from table_tabs tt left join tab_cards c on c.id = tt.card_id left join dining_tables t on t.id = tt.table_id
          where tt.restaurant_id = $1 and tt.status = 'OPEN'
          group by tt.card_id, case when tt.card_id is null then tt.table_id end, c.number, t.name
         having count(*) > 1`,
        [s.restaurantId],
      ).catch(() => []);
      for (const r of rows) duplicateOpenTabsSeen.add(r.owner);
      await sleep(1000);
    }
  }

  // O caixa recebe cada conta aberta (formas variadas, dinheiro sem troco) e fecha.
  async function closeAllTabs(page) {
    const methods = ["Dinheiro", "Pix", "Cartão de débito", "Cartão de crédito"];
    await page.goto("/caixa");
    const links = page.locator("main").getByRole("link", { name: /^(Mesa|Comanda) / });
    const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")));
    let i = 0;
    for (const href of hrefs) {
      try {
        await page.goto(href);
        const pay = page.getByRole("form", { name: "Lançar pagamento" });
        const method = methods[i++ % methods.length];
        await pay.getByRole("radio", { name: method }).check();
        if (method === "Dinheiro")
          await pay
            .getByLabel("Recebido em dinheiro (R$)")
            .fill(await pay.getByLabel("Valor (R$)").inputValue());
        await pay.getByRole("button", { name: "Lançar pagamento" }).click();
        const totals = page.getByRole("region", { name: "Total da conta" });
        await totals.getByRole("row", { name: "Falta R$ 0,00" }).waitFor({ timeout: 20000 });
        await page.getByRole("button", { name: "Fechar conta" }).click();
        await page.getByText(/^Conta da .* fechada\./).waitFor({ timeout: 20000 });
      } catch (e) {
        failures.push({ who: "caixa", what: `fechar ${href}: ${e.message.split("\n")[0]}` });
      }
    }
    return hrefs.length;
  }

  // Fecha o turno e lê o "Total recebido" do relatório do turno: o número que o app mostra.
  async function closeTurn(page) {
    try {
      await page.goto("/caixa/fechar");
      await page.getByLabel("Dinheiro contado na gaveta (R$)").fill("0,00");
      await page.getByRole("button", { name: "Confirmar contagem" }).click();
      await page.getByLabel(/^Observação/).fill("Fechamento do teste de carga");
      await page.getByRole("button", { name: "Fechar caixa" }).click();
      await page.waitForURL(/\/caixa\/turnos\/[\w-]+\?fechado=1$/, { timeout: 30000 });
      const id = /\/caixa\/turnos\/([\w-]+)/.exec(page.url())[1];
      const row = page
        .getByRole("table", { name: "Recebido por forma de pagamento" })
        .getByRole("row", { name: /^Total recebido/ });
      const received = (await row.getByRole("cell").last().textContent()).trim();
      return { id, received };
    } catch (e) {
      failures.push({ who: "caixa", what: `fechar o turno: ${e.message.split("\n")[0]}` });
      return null;
    }
  }

  log(`[${mode}] restaurante ${s.restaurantName}: ${s.tables.length} mesas, ${s.cards.length} comandas`);
  const cashier = await login(s.staff.cashier, "/caixa");
  const bar = cashier.getByRole("region", { name: "Situação do caixa" });
  await bar.getByRole("button", { name: "Abrir caixa" }).click();
  await bar.getByLabel("Troco inicial (R$)").fill("0,00");
  await bar.getByRole("form", { name: "Abrir o caixa" }).getByRole("button", { name: "Abrir caixa" }).click();
  await bar.getByText(/^Caixa aberto desde/).waitFor();
  const [kitchen, kitchen2, waiter, garconete] = await Promise.all([
    login(s.staff.chef, "/pedidos/cozinha"),
    login(s.staff.cook, "/pedidos/cozinha"),
    login(s.staff.waiter, "/pedidos/garcom"),
    login(s.staff.launcher, "/pedidos/lancar"),
  ]);
  log(`[${mode}] caixa aberto e telas da equipe abertas`);
  const kb = kitchenBot(kitchen, "first");
  const kb2 = kitchenBot(kitchen2, "last");
  const wb = waiterBot(waiter, "first");
  const watcher = watchOpenTabs();

  // Os aparelhos: celulares (navegador e HTTP), um tablet por mesa (os primeiros no navegador) e a
  // garçonete. A primeira rodada de todos sai no mesmo instante: no modo Comanda, a comanda livre
  // recebe o primeiro pedido pelo celular e pelo tablet juntos (as duas contas que não podem abrir).
  const browserTablets = Math.min(CONFIG.browserTablets, s.tables.length);
  const firstOf = (table) => people.find((p) => p.table.name === table.name);
  const barrier = makeBarrier(
    CONFIG.browserPhones + browserTablets + CONFIG.httpPhones + s.tables.length - browserTablets,
  );
  const devicesRunning = [
    ...[...Array(CONFIG.browserPhones).keys()].map((i) =>
      browserDevice("celular", i, people[i % people.length], barrier),
    ),
    ...s.tables.slice(0, browserTablets).map((t, i) => browserDevice("tablet", i, firstOf(t), barrier)),
    ...[...Array(CONFIG.httpPhones).keys()].map((i) =>
      httpDevice("celular", i, people[(CONFIG.browserPhones + i) % people.length], barrier),
    ),
    ...s.tables
      .slice(browserTablets)
      .map((t, i) => httpDevice("tablet", browserTablets + i, firstOf(t), barrier)),
    launcher(garconete, CONFIG.rounds * 2),
  ];
  await Promise.all(devicesRunning);
  stopOrdering = true;
  const sentDone = Date.now();
  log(`[${mode}] ${confirmed.length} pedidos confirmados; esperando a cozinha e o garçom terminarem`);

  // A garçonete vira mais um garçom entregando. Tudo entregue, o caixa pode fechar as contas.
  const wb2 = waiterBot(garconete, "last");
  const drainLimit = Date.now() + (short ? 90000 : 300000);
  let pending = 1;
  while (Date.now() < drainLimit) {
    const rows = await q(`select number, status from orders where restaurant_id = $1`, [s.restaurantId]);
    pending = rows.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED").length;
    if (!pending && rows.every((o) => seenInKitchen.has(o.number))) break;
    await sleep(1000);
  }
  if (pending) failures.push({ who: "salão", what: `${pending} pedidos não foram entregues a tempo` });
  log(
    `[${mode}] pedidos entregues em ${((Date.now() - sentDone) / 1000).toFixed(0)} s; o caixa fecha as contas`,
  );
  const closeStart = Date.now();
  const closedTabs = await closeAllTabs(cashier);
  const turn = await closeTurn(cashier);
  log(
    `[${mode}] ${closedTabs} contas e o turno fechados em ${((Date.now() - closeStart) / 1000).toFixed(0)} s`,
  );
  stopStaff = true;
  const maxLag = Math.max(await kb, await kb2);
  await Promise.all([wb, wb2, watcher]);

  // Conferência com o banco.
  const orders = (
    await q(
      `select o.number, o.total::text, o.status, o.tab_id, c.number as card, t.name as table
         from orders o left join tab_cards c on c.id = o.card_id left join dining_tables t on t.id = o.table_id
        where o.restaurant_id = $1 order by o.number`,
      [s.restaurantId],
    )
  ).map((o) => ({
    number: o.number,
    total: o.total,
    status: o.status,
    tabId: o.tab_id,
    card: o.card,
    table: o.table,
  }));
  const tabs = (
    await q(
      `select tt.id, tt.status, c.number as card, t.name as table, tt.subtotal::text, tt.total::text, tt.cash_session_id
         from table_tabs tt left join tab_cards c on c.id = tt.card_id left join dining_tables t on t.id = tt.table_id
        where tt.restaurant_id = $1`,
      [s.restaurantId],
    )
  ).map((t) => ({ ...t, cashSessionId: t.cash_session_id }));
  // Número e total de cada envio confirmado, pelo id do envio. O que a tela (ou a resposta) mostrou
  // tem de ser o mesmo pedido; envio confirmado sem pedido no banco é pedido perdido.
  const saved = new Map(
    (
      await q(
        `select client_request_id::text as id, number, total::text from orders where restaurant_id = $1`,
        [s.restaurantId],
      )
    ).map((o) => [o.id, o]),
  );
  const lostRequests = confirmed.filter((c) => !saved.has(c.requestId)).map((c) => c.who);
  const shownWrong = confirmed
    .filter((c) => saved.has(c.requestId) && c.shown)
    .filter((c) => {
      const o = saved.get(c.requestId);
      return (
        o.number !== c.shown.number || (c.shown.total !== null && cents(o.total) !== cents(c.shown.total))
      );
    })
    .map((c) => `${c.who} viu ${c.shown.number}, banco ${saved.get(c.requestId).number}`);
  const resolved = confirmed
    .filter((c) => saved.has(c.requestId))
    .map((c) => ({ ...c, number: saved.get(c.requestId).number, total: saved.get(c.requestId).total }));
  const result = audit({
    mode,
    confirmed: resolved,
    orders,
    tabs,
    seenInKitchen: new Set(seenInKitchen.keys()),
    duplicateOpenTabsSeen: [...duplicateOpenTabsSeen],
    turn,
  });
  const [stock] = await q(
    `select
       (select count(*)::int from orders o where o.restaurant_id = $1 and o.status in ('PREPARING','READY','DELIVERED')
          and not exists (select 1 from stock_movements m where m.order_id = o.id)) as "pedidosIniciadosSemBaixa",
       (select count(*)::int from (select order_id, item_id from stock_movements where restaurant_id = $1 and order_id is not null
          and type = 'SALE_RECIPE' group by 1, 2 having count(*) > 1) x) as "baixaDuplicada",
       (select count(*)::int from stock_balances b where b.restaurant_id = $1 and b.quantity <>
          (select coalesce(sum(quantity), 0) from stock_movements m where m.item_id = b.item_id)) as "saldosDiferentesDaSomaDosLancamentos"`,
    [s.restaurantId],
  );
  if (lostRequests.length)
    result.problemas.unshift(`envios confirmados na tela sem pedido no banco: ${lostRequests.join(", ")}`);
  if (shownWrong.length) result.problemas.unshift(`a tela mostrou outro pedido: ${shownWrong.join("; ")}`);
  for (const [k, v] of Object.entries(stock)) if (v) result.problemas.push(`estoque: ${k} = ${v}`);
  if (failures.length) result.problemas.push(`${failures.length} falhas nos aparelhos ou nas telas`);
  if (serverErrors.length) result.problemas.push(`${serverErrors.length} erros 500 do servidor`);
  if (pageErrors.length) result.problemas.push(`${pageErrors.length} erros nas telas`);

  const ms = (list) => ({
    p50: percentile(list, 0.5),
    p95: percentile(list, 0.95),
    max: list.length ? Math.max(...list) : null,
  });
  const send = (filter = () => true) => ms(confirmed.filter(filter).map((c) => c.okAt - c.sentAt));
  const report = {
    modo: mode,
    configuracao: { ...CONFIG, comandas: s.cards.length },
    // Spec 028: todos saem do mesmo IP; leituras recusadas pelo limite viram falha acima.
    leituras: { ipDoSalao: SALON_IP, releiturasNoMeio: rescans },
    inicio: startedAt.toISOString(),
    ...result,
    estoque: stock,
    envioMs: {
      todos: send(),
      celularNavegador: send((c) => c.channel === "celular" && !c.who.startsWith("http")),
      celularHttp: send((c) => c.channel === "celular" && c.who.startsWith("http")),
      tablet: send((c) => c.channel === "tablet"),
      garcom: send((c) => c.channel === "garçom"),
    },
    ateACozinhaMs: ms(
      resolved.filter((c) => seenInKitchen.has(c.number)).map((c) => seenInKitchen.get(c.number) - c.okAt),
    ),
    atualizacaoCozinhaMs: { n: refreshTimes.kitchen.length, ...ms(refreshTimes.kitchen) },
    atualizacaoGarcomMs: { n: refreshTimes.waiter.length, ...ms(refreshTimes.waiter) },
    carimbosPerguntados: stamps,
    maiorDemoraLendoTelaCozinhaMs: maxLag,
    toquesQueNaoAconteceram: missedTaps,
    situacoes: orders.reduce((a, o) => ((a[o.status] = (a[o.status] || 0) + 1), a), {}),
    falhas: failures,
    errosDoServidor: serverErrors,
    errosNasTelas: pageErrors,
  };
  await Promise.all([browser.close(), ...extraBrowsers.map((b) => b.close())]);
  return report;
}

const reports = [];
for (const mode of MODES) reports.push(await runMode(mode));
await db.end();
mkdirSync("reports", { recursive: true });
const file = `reports/carga-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(reports, null, 2));
console.log(JSON.stringify(reports, null, 2));
console.log("\nResumo");
for (const r of reports)
  console.log(
    `${r.modo.padEnd(8)} pedidos ${String(r.pedidosConfirmados).padStart(4)} · contas ${r.contas} · ` +
      `envio p50 ${r.envioMs.todos.p50} ms p95 ${r.envioMs.todos.p95} ms · ` +
      `até a cozinha p50 ${r.ateACozinhaMs.p50} ms p95 ${r.ateACozinhaMs.p95} ms · ` +
      `turno R$ ${r.totalDoTurno} = contas R$ ${r.somaDasContasFechadas} · ` +
      `${r.leituras.releiturasNoMeio} releituras do QR code no IP ${r.leituras.ipDoSalao} · ` +
      (r.problemas.length ? `PROBLEMAS: ${r.problemas.join("; ")}` : "tudo confere"),
  );
console.log(`Relatório em ${file}. Tempo total: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(reports.some((r) => r.problemas.length) ? 1 : 0);
