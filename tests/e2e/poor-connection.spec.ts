import { devices, expect, test, type Page, type Route } from "@playwright/test";
import { login, seedMenu } from "../support/seed";

/**
 * Celular e tablet com a internet ruim (validação de 2026-11-29, item 6). Antes da correção:
 * - a atualização automática sem rede trocava o cardápio (e a cozinha) pela página de erro do
 *   navegador, que não voltava sozinha, e o carrinho do celular sumia;
 * - com a resposta do envio perdida, o cliente podia pôr mais um item e confirmar: o mesmo envio
 *   trazia o pedido antigo de volta, e o item novo sumia sem aviso.
 * O relógio das páginas é falso (`page.clock`) só para não esperar os 5 e 10 s da atualização.
 */
const phoneDevice = devices["Pixel 7"];
const OFFLINE = "Sem conexão. Esta tela não está atualizando; ela volta sozinha com a internet.";

/** A tela nunca vira a página de erro do navegador. */
function watchErrorPage(page: Page) {
  const seen: string[] = [];
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame() && !f.url().startsWith("http")) seen.push(f.url());
  });
  return seen;
}

test("celular e cozinha com a internet caindo: a tela fica, avisa e volta; a resposta perdida não perde nem duplica item", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const s = seedMenu("plain", { tabMode: "TABLE" });
  await page.clock.install();
  await login(page, s.chef, s.password);
  await page.goto("/pedidos/cozinha");
  const kitchenErrors = watchErrorPage(page);

  const phoneContext = await browser.newContext({ ...phoneDevice, locale: "pt-BR" });
  const phone = await phoneContext.newPage();
  await phone.clock.install();
  const phoneErrors = watchErrorPage(phone);
  await phone.goto(s.qrPath);
  await expect(phone).toHaveURL(/\/cardapio$/);
  await phone.getByRole("button", { name: "Pôr Água no carrinho" }).click();
  const bar = phone.getByTestId("cart-bar").getByRole("button");
  await expect(bar).toHaveText("Ver pedido · 1 item · R$ 5,00");

  // A rede cai no celular: a atualização dos 10 s não derruba a tela nem o carrinho, e avisa.
  await phoneContext.setOffline(true);
  await phone.clock.runFor(30_000);
  await expect(bar).toHaveText("Ver pedido · 1 item · R$ 5,00");
  await expect(phone.getByRole("status").filter({ hasText: OFFLINE })).toBeVisible();
  await phoneContext.setOffline(false);
  await expect(phone.getByRole("status").filter({ hasText: OFFLINE })).toHaveCount(0);

  // A cozinha também fica sem rede por um tempo: continua na tela e volta a atualizar sozinha.
  await page.context().setOffline(true);
  await page.clock.runFor(5_000);
  await expect(page.getByRole("status").filter({ hasText: OFFLINE })).toBeVisible();
  await page.context().setOffline(false);
  await page.clock.runFor(5_000);
  await expect(page.getByRole("status").filter({ hasText: OFFLINE })).toHaveCount(0);

  // O pedido chega à cozinha, mas a resposta se perde no caminho de volta.
  await bar.click();
  await phone.route(
    "**/cardapio",
    async (route) => {
      if (!route.request().postData()?.includes("clientRequestId")) return route.fallback();
      await route.fetch();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await phone.getByRole("button", { name: "Enviar pedido" }).click();
  const confirm = phone.getByRole("dialog", { name: "Confira o pedido" });
  await confirm.getByRole("button", { name: "Confirmar" }).click();
  await expect(confirm.getByRole("alert")).toContainText("Não deu para saber se o pedido chegou");

  // Até saber, nada muda no pedido: nem a quantidade, nem outro prato.
  await confirm.getByRole("button", { name: "Voltar" }).click();
  await expect(phone.getByRole("button", { name: "Mais um Água" })).toBeDisabled();
  await phone.getByRole("button", { name: "Voltar ao cardápio" }).click();
  await expect(phone.getByRole("button", { name: "Pôr Suco de laranja no carrinho" })).toBeDisabled();
  await expect(bar).toHaveText("Pedido sem resposta · toque para conferir");

  // Confirmar de novo traz o mesmo pedido: um só na cozinha, e o carrinho volta a aceitar pratos.
  await bar.click();
  await phone.getByRole("button", { name: "Enviar pedido" }).click();
  await confirm.getByRole("button", { name: "Confirmar" }).click();
  await expect(phone.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" })).toContainText(
    "Pedido nº 1 · R$ 5,00",
  );
  await expect(phone.getByRole("button", { name: "Pôr Suco de laranja no carrinho" })).toBeEnabled();
  await page.clock.runFor(5_000);
  await expect(page.getByRole("article", { name: /Mesa 12/ })).toHaveCount(1);
  await expect(page.getByRole("article", { name: /Mesa 12/ })).toContainText("1 × Água");

  expect(phoneErrors).toEqual([]);
  expect(kitchenErrors).toEqual([]);
  await phoneContext.close();
});

/**
 * Validação do PR #62 (A4.1): o toque da cozinha que falha na rede volta com aviso, e o toque que
 * não recebe resposta nenhuma não prende o cartão nem a tela (antes: preso em "Em preparo" sem
 * aviso, e os outros toques e a atualização esperavam atrás dele).
 */
test("cozinha com a internet ruim: o toque que falha avisa, o que fica sem resposta solta em 15 s e a tela volta", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const s = seedMenu("plain", { tabMode: "TABLE" });
  const phoneContext = await browser.newContext({ ...phoneDevice, locale: "pt-BR" });
  const phone = await phoneContext.newPage();
  await phone.goto(s.qrPath);
  await expect(phone).toHaveURL(/\/cardapio$/);
  await phone.getByRole("button", { name: "Pôr Água no carrinho" }).click();
  await phone.getByTestId("cart-bar").getByRole("button").click();
  await phone.getByRole("button", { name: "Enviar pedido" }).click();
  await phone
    .getByRole("dialog", { name: "Confira o pedido" })
    .getByRole("button", { name: "Confirmar" })
    .click();
  await expect(phone.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" })).toBeVisible();
  await phoneContext.close();

  await page.clock.install();
  await login(page, s.chef, s.password);
  await page.goto("/pedidos/cozinha");
  const errors = watchErrorPage(page);
  const column = (name: string) => page.getByRole("region", { name });
  const card = page.getByRole("article", { name: /Pedido 1,/ });
  await expect(column("Recebidos").getByRole("article", { name: /Pedido 1,/ })).toBeVisible();

  // Sem internet: o cartão volta e o aviso, anunciado ao leitor de tela, diz que nada mudou.
  await page.context().setOffline(true);
  await card.getByRole("button", { name: "Começar preparo" }).click();
  await expect(column("Recebidos").getByRole("article").getByRole("alert")).toHaveText(
    "Sem resposta do servidor: o pedido não mudou. Toque de novo.",
  );
  await page.context().setOffline(false);

  // Sem resposta nenhuma: em 15 s o cartão volta, o aviso diz que o pedido pode ter mudado e a tela
  // se atualiza (passa na frente da ação presa).
  const held: Route[] = [];
  await page.route("**/pedidos/cozinha", (route) => {
    if (route.request().method() === "POST" && route.request().postData()?.includes("version"))
      held.push(route);
    else return route.fallback();
  });
  await card.getByRole("button", { name: "Começar preparo" }).click();
  await expect(column("Em preparo").getByRole("article")).toHaveCount(1);
  await page.clock.runFor(15_000);
  await expect(column("Recebidos").getByRole("article").getByRole("alert")).toHaveText(
    "Sem resposta do servidor. O pedido pode ter mudado: a tela vai se atualizar. Confira antes de tocar de novo.",
  );
  await expect(column("Em preparo").getByRole("article")).toHaveCount(0);

  // A conexão presa cai de vez (o pedido não chegou) e a rede volta ao normal: o próximo toque vale,
  // sem recarregar a página. (O Next anuncia a navegação num `alert` próprio, fora do cartão.)
  for (const r of held) await r.abort("connectionreset").catch(() => {});
  await page.unroute("**/pedidos/cozinha");
  await card.getByRole("button", { name: "Começar preparo" }).click();
  await expect(column("Em preparo").getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Pronto" })).toBeEnabled();
  await expect(card.getByRole("alert")).toHaveCount(0);
  await page.clock.runFor(5_000);
  await expect(column("Em preparo").getByRole("article")).toHaveCount(1);
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(errors).toEqual([]);
});

/**
 * Validação da 020 (A6.1) e de 2026-12-25: sem internet, o clique no menu fazia o Next desistir da
 * navegação no cliente e carregar a página pelo navegador, que mostrava a página de erro dele.
 */
test("menu sem internet: a tela fica, avisa que não trocou e troca quando a internet volta", async ({
  page,
}) => {
  const s = seedMenu("plain", { tabMode: "TABLE" });
  await login(page, s.manager, s.password);
  await page.goto("/pedidos/mesas");
  const errors = watchErrorPage(page);
  const menu = page.getByRole("navigation", { name: "Menu principal" });
  const notice = page
    .getByRole("status")
    .filter({ hasText: "Sem conexão. A tela não foi trocada; tente de novo quando a internet voltar." });

  await page.context().setOffline(true);
  await menu.getByRole("link", { name: "Adicionais" }).click();
  await expect(notice).toBeVisible();
  await expect(page).toHaveURL(/\/pedidos\/mesas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Mesas e QR codes" })).toBeVisible();

  await page.context().setOffline(false);
  await expect(notice).toHaveCount(0);
  await menu.getByRole("link", { name: "Adicionais" }).click();
  await expect(page).toHaveURL(/\/pedidos\/adicionais$/);
  expect(errors).toEqual([]);
});
