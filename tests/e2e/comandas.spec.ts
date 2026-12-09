import AxeBuilder from "@axe-core/playwright";
import { chromium, devices, expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { qrVideo } from "../support/qr-video";
import { login, seedMenu, type Seeded } from "../support/seed";
import { openTabletMenu } from "../support/tablet";
import { signUp } from "./helpers";
import { openCash } from "./ordering-helpers";

/**
 * Roteiro do quickstart da spec 021 (SC-001): quatro pessoas na Mesa 12, cada uma com a sua comanda,
 * pedem pelos três canais (garçom com a câmera e com o número, tablet com a câmera, celular) e pagam
 * separadas, em formas e momentos diferentes. A câmera é a falsa do Chromium, com o vídeo do QR code
 * impresso no cartão; o vídeo é escolhido quando o navegador abre, então há um navegador por câmera.
 */

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const desktop = { ...devices["Desktop Chrome"], locale: "pt-BR", baseURL: BASE };
const tabletDevice = { ...devices["Galaxy Tab S4 landscape"], locale: "pt-BR", baseURL: BASE };

/** Falhas graves de acessibilidade (WCAG 2.1 A e AA), como em accessibility.spec.ts. */
async function seriousViolations(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

/** Um Chromium cuja câmera mostra o QR code da comanda: o endereço `/c/{código}` do cartão. */
async function cameraOn(info: TestInfo, code: string): Promise<Browser> {
  const file = info.outputPath(`camera-${code.slice(0, 8)}.y4m`);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, qrVideo(`${BASE}/c/${code}`));
  return chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-video-capture=${file}`,
    ],
  });
}

/** O gerente entra num navegador (com a câmera daquele navegador). */
async function signedIn(browser: Browser, s: Seeded, device = desktop) {
  const page = await (await browser.newContext(device)).newPage();
  await login(page, s.manager, s.password);
  return page;
}

const cartBar = (p: Page) => p.getByRole("button", { name: /^Carrinho ·/ });

/** No Lançar pedido, abre a Mesa 12 e põe um produto pela lista. */
async function waiterCart(p: Page, product: string) {
  await p.goto("/pedidos/lancar");
  await p
    .getByRole("list", { name: "Mesas" })
    .getByRole("link", { name: /Mesa 12/ })
    .click();
  await expect(p.getByRole("heading", { name: "Mesa 12", level: 1 })).toBeVisible();
  await p.getByRole("button", { name: "Lista" }).click();
  await p.getByRole("button", { name: `Mais um ${product}`, exact: true }).click();
  await cartBar(p).click();
  await p.getByRole("button", { name: "Enviar pedido" }).click();
  return p.getByRole("dialog", { name: "Leia a comanda do cliente" });
}

/** Cozinha: começa e termina o pedido; o garçom entrega. */
async function deliver(p: Page, kitchenName: string, waiterName: string) {
  await p.goto("/pedidos/cozinha");
  const ticket = p.getByRole("article", { name: kitchenName });
  await ticket.getByRole("button", { name: "Começar preparo" }).click();
  await expect(
    p.getByRole("region", { name: "Em preparo" }).getByRole("article", { name: kitchenName }),
  ).toBeVisible({
    timeout: 10_000,
  });
  await p.getByRole("article", { name: kitchenName }).getByRole("button", { name: "Pronto" }).click();
  await expect(
    p.getByRole("region", { name: "Prontos" }).getByRole("article", { name: kitchenName }),
  ).toBeVisible({
    timeout: 10_000,
  });
  await p.goto("/pedidos/garcom");
  await p.getByRole("article", { name: waiterName }).getByRole("button", { name: "Entregue" }).click();
  await expect(p.getByRole("article", { name: waiterName })).toHaveCount(0, { timeout: 10_000 });
}

/** Na conta aberta: o que foi pedido nela, o total com a taxa, o pagamento e o fechamento. */
async function payAndClose(
  p: Page,
  owner: string,
  o: { products: string[]; total: string; method: string; received?: string; change?: string },
) {
  await expect(p.getByRole("heading", { name: `${owner} · conta aberta` })).toBeVisible();
  // A aba do navegador e o leitor de tela não chamam a conta da comanda de "Conta da mesa".
  await expect(p).toHaveTitle("Conta · OrderMenu");
  const orders = p.getByRole("article", { name: /^Pedido \d+/ });
  await expect(orders).toHaveCount(o.products.length);
  for (const [i, product] of o.products.entries()) await expect(orders.nth(i)).toContainText(product);
  const totals = p.getByRole("region", { name: "Total da conta" });
  await expect(totals.getByRole("row").filter({ hasText: /^Total/ })).toHaveText(`Total${o.total}`);
  const pay = p.getByRole("form", { name: "Lançar pagamento" });
  await pay.getByRole("radio", { name: o.method }).check();
  if (o.received) {
    await pay.getByLabel("Recebido em dinheiro (R$)").fill(o.received);
    await expect(pay.getByText(`Troco: ${o.change}`)).toBeVisible();
  }
  await pay.getByRole("button", { name: "Lançar pagamento" }).click();
  await expect(totals.getByRole("row").last()).toHaveText("FaltaR$ 0,00");
  await p.getByRole("button", { name: "Fechar conta" }).click();
  await expect(
    p.getByText(`Conta da ${owner} fechada. A comanda está livre para o próximo cliente.`),
  ).toBeVisible();
}

test("quatro comandas na Mesa 12 pelos três canais, cada uma paga separada (spec 021, SC-001)", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(420_000);
  const s = seedMenu("board", { tabMode: "TABLE", cards: true });
  const code = (n: number) => s.cards[String(n)]!;
  const opened: Browser[] = [];
  try {
    await login(page, s.manager, s.password);

    // 1. Comandas: criar de 45 a 50 (45 a 48 já existiam) e trocar para o modo Comanda.
    await page.goto("/pedidos/comandas");
    const create = page.getByRole("form", { name: "Criar comandas" });
    await create.getByLabel("Da comanda").fill("45");
    await create.getByLabel("até a comanda").fill("50");
    await create.getByRole("button", { name: "Criar comandas" }).click();
    await expect(create.getByRole("status")).toHaveText("2 comandas criadas. Já existiam: 45 a 48.");
    const mode = page.getByRole("region", { name: "Modo de conta" });
    await mode.getByRole("button", { name: "Trocar para Comanda" }).click();
    await mode.getByRole("button", { name: "Sim, trocar para Comanda" }).click();
    await expect(mode.getByText("Modo de agora: Comanda")).toBeVisible();
    expect(await seriousViolations(page), "/pedidos/comandas").toEqual([]);
    await page.goto("/pedidos/comandas/imprimir?de=45&ate=48");
    await expect(page.getByRole("img", { name: /^QR code da Comanda 04[5-8]$/ })).toHaveCount(4);
    expect(await seriousViolations(page), "folha das comandas").toEqual([]);

    // 2. O QR code da mesa no modo Comanda manda usar a comanda.
    const phone = await (await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" })).newPage();
    await phone.goto(s.qrPath);
    await expect(phone.getByText("Use o QR code da sua comanda para pedir.")).toBeVisible();

    // 3. Garçom com a câmera: X-Burger na Comanda 045.
    const waiterCamera = await cameraOn(info, code(45));
    opened.push(waiterCamera);
    const waiter = await signedIn(waiterCamera, s);
    const step = await waiterCart(waiter, "X-Burger");
    await expect(step).toBeVisible();
    expect(await seriousViolations(waiter), "etapa da comanda do garçom").toEqual([]);
    const toCard = waiter.getByRole("dialog", { name: "Conferir: Mesa 12 · Comanda 045" });
    await expect(toCard).toBeVisible({ timeout: 20_000 });
    await toCard.getByRole("button", { name: "Confirmar" }).click();
    await expect(waiter.getByText("Mesa 12 · Comanda 045 · R$ 28,00")).toBeVisible();

    // 4. Tablet da Mesa 12 com a câmera da frente: Suco de laranja na Comanda 046.
    const tabletCamera = await cameraOn(info, code(46));
    opened.push(tabletCamera);
    const tablet = await (await tabletCamera.newContext(tabletDevice)).newPage();
    await tablet.goto(s.tabletPath!);
    await openTabletMenu(tablet);
    const menu = tablet.locator("main");
    await menu.getByRole("button", { name: "Pôr Suco de laranja no carrinho" }).click();
    await menu.getByRole("button", { name: "Enviar pedido" }).click();
    await expect(tablet.getByRole("dialog", { name: "Leia a sua comanda" })).toBeVisible();
    expect(await seriousViolations(tablet), "etapa da comanda do tablet").toEqual([]);
    const ask = tablet.getByRole("dialog", { name: "Enviar para a Comanda 046?" });
    await expect(ask).toBeVisible({ timeout: 20_000 });
    await ask.getByRole("button", { name: "Confirmar" }).click();
    await expect(tablet.getByTestId("tablet-sent")).toBeVisible();

    // 5. Celular pelo QR code da Comanda 047: o topo diz a comanda; o pedido vai sem mesa.
    await phone.goto(`/c/${code(47)}`);
    await expect(phone).toHaveURL(/\/cardapio$/);
    await expect(phone.getByRole("heading", { level: 1, name: "Comanda 047" })).toBeVisible();
    expect(await seriousViolations(phone), "cardápio da comanda no celular").toEqual([]);
    await phone.getByRole("button", { name: "Pôr X-Salada no carrinho" }).click();
    await phone.getByRole("button", { name: /^Ver pedido/ }).click();
    await phone.getByRole("button", { name: "Enviar pedido" }).click();
    await phone
      .getByRole("dialog", { name: "Confira o pedido" })
      .getByRole("button", { name: "Confirmar" })
      .click();
    await expect(
      phone.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" }),
    ).toBeVisible();

    // 6. Garçom digita a Comanda 048: Água. A mesa mostra três comandas (a 047 não tem mesa).
    const typed = await waiterCart(page, "Água");
    await typed.getByLabel("Número da comanda").fill("48");
    await typed.getByRole("button", { name: "Usar o número" }).click();
    await page
      .getByRole("dialog", { name: "Conferir: Mesa 12 · Comanda 048" })
      .getByRole("button", { name: "Confirmar" })
      .click();
    await expect(page.getByText("Mesa 12 · Comanda 048 · R$ 5,00")).toBeVisible();
    await page.goto("/pedidos/lancar");
    await expect(
      page.getByRole("list", { name: "Mesas" }).getByRole("link", { name: /Mesa 12/ }),
    ).toContainText("3 comandas · R$ 42,00");

    // 7. A cozinha mostra de onde veio cada pedido e entrega tudo.
    await deliver(page, "Pedido 1, Mesa 12 · Comanda 045", "Mesa 12 · Comanda 045, pedido 1");
    await deliver(
      page,
      "Pedido 2, Mesa 12 · tablet · Comanda 046",
      "Mesa 12 · tablet · Comanda 046, pedido 2",
    );
    await deliver(page, "Pedido 3, Comanda 047 · celular", "Comanda 047 · celular, pedido 3");
    await deliver(page, "Pedido 4, Mesa 12 · Comanda 048", "Mesa 12 · Comanda 048, pedido 4");

    // 8. Caixa: a 045 pelo leitor USB (o endereço e o Enter, digitados em rajada), só com o
    // X-Burger, em Pix. O caixa clicou fora do campo Ler comanda antes: a leitura vale do mesmo jeito.
    await openCash(page);
    expect(await seriousViolations(page), "caixa com Ler comanda").toEqual([]);
    await page.getByRole("heading", { name: "Caixa", level: 1 }).click();
    await page.keyboard.type(`${BASE}/c/${code(45)}`);
    await page.keyboard.press("Enter");
    await payAndClose(page, "Comanda 045", { products: ["X-Burger"], total: "R$ 30,80", method: "Pix" });
    await expect(page).toHaveURL(/\/caixa\?comanda=45$/);

    // A 046 pela câmera do caixa, em dinheiro com troco.
    const cashierCamera = await cameraOn(info, code(46));
    opened.push(cashierCamera);
    const cashier = await signedIn(cashierCamera, s);
    await cashier.goto("/caixa");
    await cashier.getByRole("button", { name: "Câmera" }).click();
    await payAndClose(cashier, "Comanda 046", {
      products: ["Suco de laranja"],
      total: "R$ 9,90",
      method: "Dinheiro",
      received: "20,00",
      change: "R$ 10,10",
    });
    await expect(cashier).toHaveURL(/\/caixa\?comanda=46$/);

    // A 047 pela lista de contas abertas. Com o foco no Valor dela, o leitor lê a 048: abre a conta
    // da 048, e o Enter da leitura não lança pagamento na 047. A 048 no crédito.
    await page.goto("/caixa");
    await page.getByRole("link", { name: /Comanda 047/ }).click();
    await expect(page.getByRole("heading", { name: "Comanda 047 · conta aberta" })).toBeVisible();
    await page.getByRole("form", { name: "Lançar pagamento" }).getByLabel("Valor (R$)").click();
    await page.keyboard.type(`${BASE}/c/${code(48)}`);
    await page.keyboard.press("Enter");
    await payAndClose(page, "Comanda 048", {
      products: ["Água"],
      total: "R$ 5,50",
      method: "Cartão de crédito",
    });

    // A 047 pelo número, no débito: o celular dela vê que a comanda foi fechada. Uma comanda livre
    // diz que está sem consumo.
    await page.goto("/caixa");
    await page.getByLabel("Ler comanda").fill("47");
    await page.getByLabel("Ler comanda").press("Enter");
    await payAndClose(page, "Comanda 047", {
      products: ["X-Salada"],
      total: "R$ 28,60",
      method: "Cartão de débito",
    });
    await phone.reload();
    await expect(phone.getByText("Esta comanda foi fechada.")).toBeVisible();
    await page.getByLabel("Ler comanda").fill("50");
    await page.getByLabel("Ler comanda").press("Enter");
    await expect(page.getByText("Comanda 050 sem consumo.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Comanda 04/ })).toHaveCount(0);
  } finally {
    for (const b of opened) await b.close();
  }
});

test("restaurante novo nasce no modo Comanda sem comandas: o gerente vê o aviso até criar a primeira", async ({
  page,
}) => {
  await signUp(page);
  const banner = page.getByRole("status").filter({ hasText: "ainda não tem comandas" });
  await expect(banner).toHaveText(
    "O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra. " +
      "Crie as comandas ou troque para Conta por mesa. Ir para Comandas",
  );
  expect(await seriousViolations(page), "itens com o aviso").toEqual([]);
  await banner.getByRole("link", { name: "Ir para Comandas" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Comandas" })).toBeVisible();
  // A tela Comandas já diz que não há comandas: o aviso não repete.
  await expect(page.getByText("Nenhuma comanda ainda.")).toBeVisible();
  await expect(banner).toHaveCount(0);
  const create = page.getByRole("form", { name: "Criar comandas" });
  await create.getByLabel("Da comanda").fill("1");
  await create.getByLabel("até a comanda").fill("10");
  await create.getByRole("button", { name: "Criar comandas" }).click();
  await expect(create.getByRole("status")).toHaveText("10 comandas criadas.");
  await page.goto("/estoque/itens");
  await expect(page.getByRole("heading", { level: 1, name: "Itens" })).toBeVisible();
  await expect(banner).toHaveCount(0);
});
