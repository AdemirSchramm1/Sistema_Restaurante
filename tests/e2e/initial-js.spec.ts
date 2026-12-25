import { devices, expect, test, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";
import { login, seedMenu, type Seeded } from "../support/seed";
import { openTabletMenu } from "../support/tablet";
import { openCash } from "./ordering-helpers";

/**
 * Validação da 021 (B8.1): o JavaScript que o Caixa, a mesa do Lançar pedido e o tablet da mesa
 * baixam ao abrir. No modo Conta por mesa não vem nada da comanda (o campo Ler comanda, a etapa que
 * lê a comanda, a câmera); no modo Comanda, a etapa da leitura só chega quando a pessoa envia. Nos
 * dois modos o navegador nunca recebe o catálogo inteiro de mensagens de erro, que fica no servidor.
 * Cada tela abre num navegador limpo, sem cache, como na primeira visita.
 */

const tabletDevice = devices["Galaxy Tab S4 landscape"];

/** Textos que só existem no código da comanda (Caixa, Lançar pedido, tablet, câmera, aviso). */
const CARD_DESK = "Passe a comanda no leitor, use a câmera ou digite o número.";
const CARD_STEP = "Leia a comanda do cliente";
const TABLET_CARD_ORDERS = "Ver os pedidos da minha comanda";
const TABLET_CARD_STEP = "Mostre o QR code da sua comanda para a câmera";
const CARD_CAMERA = ["Câmera para ler a comanda", "Abrindo a câmera"];
const NO_CARDS_BANNER = "ainda não tem comandas: sem elas, nenhum pedido entra";
/**
 * As comandas da mesa no Lançar pedido e o aviso do fechamento do caixa com comanda aberta. O texto
 * de um template (`${n} comandas…`) sai com os acentos escapados (`t\xeam`): use um trecho sem eles.
 */
const CARD_PIECES = ["Comandas nesta mesa", "1 comanda ainda tem conta aberta"];
const CARD_CODE = [
  CARD_DESK,
  CARD_STEP,
  TABLET_CARD_ORDERS,
  TABLET_CARD_STEP,
  ...CARD_CAMERA,
  NO_CARDS_BANNER,
  ...CARD_PIECES,
];

/**
 * A lista de contas abertas do Caixa, que o servidor desenha nos dois modos: no modo Comanda, o Ler
 * comanda só escolhe quais contas mostrar.
 */
const OPEN_TABS_LIST = [
  "1 pedido ainda não foi entregue",
  "Nenhuma comanda com conta aberta.",
  "Nenhuma mesa com conta aberta.",
];

/** Mensagens do catálogo que nenhuma destas telas mostra: se aparecem, veio o catálogo inteiro. */
const CATALOG = ["Não há mais códigos de 2 dígitos disponíveis.", "Este preparo acabaria usando a si mesmo."];

/**
 * Peças de outras telas que vinham no arquivo de uma peça que estas telas usam, porque o empacotador
 * não corta o arquivo por export: o desconto da conta aberta (024) com o limite de desconto do Caixa,
 * e os passos da cozinha e do garçom (PR #74) com a atualização automática.
 */
const OTHER_SCREENS = [
  "Confirmar desconto",
  "Sim, tirar o desconto",
  "Sem resposta do servidor: o pedido não mudou. Toque de novo.",
];

type Opened = { page: Page; html: string; js: () => Promise<string> };

/** Abre a tela num navegador limpo e guarda o texto de todo JavaScript que ela baixar. */
async function open(
  browser: Browser,
  path: string,
  options: BrowserContextOptions,
  opened: Page[],
): Promise<Opened> {
  const context = await browser.newContext({ locale: "pt-BR", ...options });
  const page = await context.newPage();
  opened.push(page);
  const bodies: Promise<string>[] = [];
  page.on("response", (r) => {
    if (r.request().resourceType() === "script") bodies.push(r.text().catch(() => ""));
  });
  const response = await page.goto(path, { waitUntil: "networkidle" });
  return { page, html: await response!.text(), js: async () => (await Promise.all(bodies)).join("\n") };
}

const present = (js: string, texts: readonly string[]) => texts.filter((t) => js.includes(t));

/** O gerente entra e abre o caixa; devolve a sessão e o endereço da Mesa 12 no Lançar pedido. */
async function manager(page: Page, s: Seeded) {
  await login(page, s.manager, s.password);
  await openCash(page);
  await page.goto("/pedidos/lancar");
  const href = await page
    .getByRole("list", { name: "Mesas" })
    .getByRole("link", { name: /Mesa 12/ })
    .getAttribute("href");
  return { storageState: await page.context().storageState(), table: href! };
}

/** Na mesa do Lançar pedido, põe um produto pela lista. */
async function waiterAdds(page: Page) {
  await expect(page.getByRole("heading", { name: "Mesa 12", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Lista" }).click();
  await page.getByRole("button", { name: "Mais um Suco de laranja", exact: true }).click();
}

/** Do carrinho da mesa, toca em Enviar pedido. */
async function waiterSends(page: Page) {
  await page.getByRole("button", { name: /^Carrinho ·/ }).click();
  await page.getByRole("button", { name: "Enviar pedido" }).click();
}

/** No tablet, sai das boas-vindas e põe um produto. */
async function tabletAdds(page: Page) {
  await openTabletMenu(page);
  await page.locator("main").getByRole("button", { name: "Pôr Suco de laranja no carrinho" }).click();
}

const tabletSends = (page: Page) =>
  page.locator("main").getByRole("button", { name: "Enviar pedido" }).click();

test.describe("JavaScript inicial por modo de conta (validação da 021, B8.1)", () => {
  const opened: Page[] = [];
  test.afterEach(async () => {
    for (const p of opened.splice(0)) await p.context().close();
  });

  test("Conta por mesa: Caixa, Lançar pedido e tablet abrem sem o código da comanda", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const s = seedMenu("board", { tabMode: "TABLE" });
    const { storageState, table } = await manager(page, s);

    const cash = await open(browser, "/caixa", { ...devices["Desktop Chrome"], storageState }, opened);
    await expect(cash.page.getByText("Nenhuma mesa com conta aberta.")).toBeVisible();
    const cashJs = await cash.js();
    expect(present(cashJs, CARD_CODE), "comanda no Caixa").toEqual([]);
    expect(present(cashJs, OPEN_TABS_LIST), "lista de contas no Caixa").toEqual([]);
    expect(present(cashJs, CATALOG), "catálogo no Caixa").toEqual([]);
    expect(present(cashJs, OTHER_SCREENS), "outras telas no Caixa").toEqual([]);

    const waiter = await open(browser, table, { ...devices["Desktop Chrome"], storageState }, opened);
    await waiterAdds(waiter.page);
    await waiterSends(waiter.page);
    await expect(waiter.page.getByRole("dialog", { name: "Conferir: Mesa 12" })).toBeVisible();
    const waiterJs = await waiter.js();
    expect(present(waiterJs, CARD_CODE), "comanda no Lançar pedido").toEqual([]);
    expect(present(waiterJs, CATALOG), "catálogo no Lançar pedido").toEqual([]);
    expect(present(waiterJs, OTHER_SCREENS), "outras telas no Lançar pedido").toEqual([]);

    const tablet = await open(browser, s.tabletPath!, tabletDevice, opened);
    await tabletAdds(tablet.page);
    await tabletSends(tablet.page);
    await expect(tablet.page.getByRole("dialog", { name: "Confira o pedido" })).toBeVisible();
    const tabletJs = await tablet.js();
    expect(present(tabletJs, CARD_CODE), "comanda no tablet").toEqual([]);
    expect(present(tabletJs, CATALOG), "catálogo no tablet").toEqual([]);
    expect(present(tabletJs, OTHER_SCREENS), "outras telas no tablet").toEqual([]);
  });

  test("Comanda: o Caixa traz o Ler comanda; a leitura no Lançar pedido e no tablet chega no Enviar", async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const s = seedMenu("board", { tabMode: "CARD", cards: true });
    const { storageState, table } = await manager(page, s);

    const cash = await open(browser, "/caixa", { ...devices["Desktop Chrome"], storageState }, opened);
    await expect(cash.page.getByLabel("Ler comanda")).toBeVisible();
    // O servidor já desenha o Ler comanda: a tela não pula quando o arquivo dele chega.
    expect(cash.html, "Ler comanda desenhado no servidor").toContain(CARD_DESK);
    const cashJs = await cash.js();
    expect(present(cashJs, [CARD_DESK]), "Ler comanda no Caixa").toEqual([CARD_DESK]);
    expect(cash.html, "lista de contas desenhada no servidor").toContain("Nenhuma comanda com conta aberta.");
    expect(present(cashJs, OPEN_TABS_LIST), "lista de contas no Caixa").toEqual([]);
    expect(present(cashJs, CATALOG), "catálogo no Caixa").toEqual([]);
    expect(present(cashJs, OTHER_SCREENS), "outras telas no Caixa").toEqual([]);

    const waiter = await open(browser, table, { ...devices["Desktop Chrome"], storageState }, opened);
    await expect(waiter.page.getByRole("heading", { name: "Mesa 12", level: 1 })).toBeVisible();
    expect(present(await waiter.js(), [CARD_STEP, ...CARD_CAMERA]), "leitura ao abrir a mesa").toEqual([]);
    await waiterAdds(waiter.page);
    // Com o primeiro item no carrinho, a leitura da comanda já baixa: chega antes do Enviar.
    await expect
      .poll(async () => present(await waiter.js(), [CARD_STEP]), "leitura com o 1º item")
      .toEqual([CARD_STEP]);
    await waiterSends(waiter.page);
    await expect(waiter.page.getByRole("dialog", { name: CARD_STEP })).toBeVisible();
    const waiterJs = await waiter.js();
    expect(present(waiterJs, [CARD_STEP]), "leitura depois do Enviar").toEqual([CARD_STEP]);
    expect(present(waiterJs, CATALOG), "catálogo no Lançar pedido").toEqual([]);
    expect(present(waiterJs, OTHER_SCREENS), "outras telas no Lançar pedido").toEqual([]);

    const tablet = await open(browser, s.tabletPath!, tabletDevice, opened);
    await expect(tablet.page.getByRole("button", { name: TABLET_CARD_ORDERS })).toBeAttached();
    expect(tablet.html, "Pedidos enviados desenhado no servidor").toContain(TABLET_CARD_ORDERS);
    const tabletAtOpen = await tablet.js();
    expect(present(tabletAtOpen, [TABLET_CARD_ORDERS]), "Pedidos enviados da comanda").toEqual([
      TABLET_CARD_ORDERS,
    ]);
    expect(present(tabletAtOpen, [TABLET_CARD_STEP, ...CARD_CAMERA]), "leitura ao abrir o tablet").toEqual(
      [],
    );
    await tabletAdds(tablet.page);
    await expect
      .poll(async () => present(await tablet.js(), [TABLET_CARD_STEP]), "leitura com o 1º item")
      .toEqual([TABLET_CARD_STEP]);
    await tabletSends(tablet.page);
    await expect(tablet.page.getByRole("dialog", { name: "Leia a sua comanda" })).toBeVisible();
    await expect(tablet.page.getByRole("heading", { name: TABLET_CARD_STEP })).toBeVisible();
    const tabletJs = await tablet.js();
    expect(present(tabletJs, CATALOG), "catálogo no tablet").toEqual([]);
    expect(present(tabletJs, OTHER_SCREENS), "outras telas no tablet").toEqual([]);
  });
});
