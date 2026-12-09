// Dois restaurantes de exemplo para medir a comanda (spec 021): um na Conta por mesa e um no modo
// Comanda (seed dos testes de tela, cenário "board"). Em cada um: caixa aberto e dois pedidos da
// Mesa 12 lançados pela tela do garçom (no modo Comanda, nas Comandas 045 e 046), o primeiro pronto
// na Cozinha. Grava o cookie do gerente e o do tablet da Mesa 12 de cada um, e os caminhos da mesa.
// Uso: node scripts/perf/comandas.mjs <pasta>   (app em BASE_URL, padrão http://localhost:3000)
// Saída: <pasta>/{mesa,comanda}.cookie, <pasta>/{mesa,comanda}-tablet.cookie, <pasta>/dados.json
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const dir = process.argv[2];
if (!dir) {
  console.error("Uso: node scripts/perf/comandas.mjs /tmp/comandas");
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
const base = process.env.BASE_URL ?? "http://localhost:3000";

const seed = (extra) =>
  JSON.parse(
    execFileSync("node_modules/.bin/tsx", ["tests/support/seed-menu.mts", "board", ...extra], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    })
      .trim()
      .split("\n")
      .at(-1),
  );

const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
);

async function waitFor(locator) {
  await locator.waitFor({ state: "visible", timeout: 20_000 });
}

async function order(page, product, card) {
  await page.goto("/pedidos/lancar");
  await page.evaluate(() => localStorage.clear());
  const link = page.getByRole("list", { name: "Mesas" }).getByRole("link", { name: /Mesa 12/ });
  const href = await link.getAttribute("href");
  await link.click();
  await page.getByRole("button", { name: "Lista" }).click();
  await page.getByRole("button", { name: `Mais um ${product}`, exact: true }).click();
  await page.getByRole("button", { name: /^Carrinho ·/ }).click();
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  if (card) {
    const step = page.getByRole("dialog", { name: "Leia a comanda do cliente" });
    await step.getByLabel("Número da comanda").fill(card);
    await step.getByRole("button", { name: "Usar o número" }).click();
  }
  await page
    .getByRole("dialog", { name: /^Conferir: Mesa 12/ })
    .getByRole("button", { name: /^(Confirmar|Lançar mesmo assim)$/ })
    .click();
  await waitFor(page.getByText(/^Pedido \d+ enviado para a cozinha$/));
  return href;
}

async function prepare(name, s, cards) {
  const context = await browser.newContext({ baseURL: base, locale: "pt-BR" });
  const page = await context.newPage();
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(s.manager);
  await page.getByLabel("Senha").fill(s.password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));

  await page.goto("/caixa");
  const bar = page.getByRole("region", { name: "Situação do caixa" });
  await bar.getByRole("button", { name: "Abrir caixa" }).click();
  await bar.getByLabel("Troco inicial (R$)").fill("0,00");
  await bar.getByRole("form", { name: "Abrir o caixa" }).getByRole("button", { name: "Abrir caixa" }).click();
  await waitFor(bar.getByText(/^Caixa aberto desde/));

  const table = await order(page, "Água", cards?.[0]);
  await order(page, "Suco de laranja", cards?.[1]);
  await page.goto("/pedidos/cozinha");
  await page
    .getByRole("form", { name: /^Começar preparo do pedido/ })
    .first()
    .getByRole("button", { name: "Começar preparo" })
    .click();
  await page
    .getByRole("form", { name: /^Pronto: pedido/ })
    .first()
    .getByRole("button")
    .click();
  await waitFor(page.getByRole("region", { name: "Prontos" }).getByRole("article").first());

  const session = (await context.cookies()).find((c) => c.name.endsWith("session_token"));
  writeFileSync(`${dir}/${name}.cookie`, `${session.name}=${session.value}\n`);
  await context.close();

  const tablet = await browser.newContext({ baseURL: base, locale: "pt-BR" });
  const t = await tablet.newPage();
  await t.goto(s.tabletPath);
  await waitFor(t.getByRole("region", { name: "Boas-vindas" }));
  const bound = (await tablet.cookies()).find((c) => c.name === "menu_tablet");
  writeFileSync(`${dir}/${name}-tablet.cookie`, `${bound.name}=${bound.value}\n`);
  await tablet.close();
  return { table, cards: s.cards };
}

const out = {
  mesa: await prepare("mesa", seed(["TABLE", "comandas"]), null),
  comanda: await prepare("comanda", seed(["CARD", "comandas"]), ["45", "46"]),
};
writeFileSync(`${dir}/dados.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out));
await browser.close();
