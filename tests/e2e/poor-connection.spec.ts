import { devices, expect, test, type Page } from "@playwright/test";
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
  const s = seedMenu("plain");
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
