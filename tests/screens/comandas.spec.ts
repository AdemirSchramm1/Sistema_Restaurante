import type { Locator, Page } from "@playwright/test";
import { expect, seriousViolations, test } from "./fixtures";
import { expectInsideCards, expectNoClippedText, expectNoSideScroll, expectTapTargets } from "./layout";
import { COLOR_MODES, screen } from "./matrix";
import { openTabletMenu } from "../support/tablet";

/**
 * Telas da comanda individual (spec 021, T050): Comandas e a folha para imprimir; a etapa da comanda
 * no Lançar pedido (garçom) e no tablet da mesa; a grade de mesas e a Cozinha com pedidos de comanda;
 * o caixa com Ler comanda e a conta da comanda; o cardápio aberto pela comanda no celular. O
 * restaurante destes testes está no modo Comanda, num processo só dele (`comandas: true`). Só
 * asserções de layout: os códigos dos cartões e os horários mudam a cada execução.
 */
test.use({ comandas: true });

const MANAGER = ["celular-android", "tablet-em-pe", "computador"].map(screen);
// As folhas de QR code abrem também no celular do gerente (validação da 021, achado 8).
const SHEET = ["celular-pequeno", "celular-android", "celular-iphone", "tablet-em-pe", "computador"].map(
  screen,
);
const WAITER = ["celular-pequeno", "celular-android", "celular-iphone", "tablet-em-pe"].map(screen);
const TABLET = ["tablet-em-pe", "tablet-deitado", "computador"].map(screen);
const KITCHEN = ["tablet-em-pe", "tablet-deitado", "computador"].map(screen);
const DESK = ["celular-android", "tablet-em-pe", "tablet-deitado", "computador"].map(screen);
const PHONE = ["celular-pequeno", "celular-android", "celular-iphone"].map(screen);

async function checkLayout(page: Page, where: Locator = page.locator("main")) {
  await expectNoSideScroll(page);
  await expectNoClippedText(where);
  await expectTapTargets(where);
  expect(await seriousViolations(page)).toEqual([]);
}

/**
 * A câmera ligando, ainda sem imagem: o quadro do vídeo fica no lugar, como no aparelho, e nada é
 * lido. O navegador dos testes de tela não tem câmera (e o WebKit não tem câmera falsa).
 */
async function cameraStarting(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: () => new Promise<MediaStream>(() => undefined) },
    });
  });
}

const camera = (where: Locator) => where.locator('video[aria-label="Câmera para ler a comanda"]');

/** Abre a Mesa 12 no Lançar pedido, põe uma Água e toca em Enviar pedido: a etapa da comanda abre. */
async function waiterStep(page: Page) {
  await page.goto("/pedidos/lancar");
  await page.evaluate(() => localStorage.clear());
  await page
    .getByRole("list", { name: "Mesas" })
    .getByRole("link", { name: /Mesa 12/ })
    .click();
  await page.getByRole("button", { name: "Lista" }).click();
  await page.getByRole("button", { name: "Mais um Água", exact: true }).click();
  await page.getByRole("button", { name: /^Carrinho ·/ }).click();
  await page.getByRole("button", { name: "Enviar pedido" }).click();
  return page.getByRole("dialog", { name: "Leia a comanda do cliente" });
}

/** O garçom digita a comanda e confirma: a Água vai para a conta dela (aberta agora ou não). */
async function sendToCard(page: Page, number: string) {
  const step = await waiterStep(page);
  await step.getByLabel("Número da comanda").fill(number);
  await step.getByRole("button", { name: "Usar o número" }).click();
  await page
    .getByRole("dialog", { name: /^Conferir: Mesa 12 · Comanda/ })
    .getByRole("button", { name: /^(Confirmar|Lançar mesmo assim)$/ })
    .click();
  await expect(page.getByText(/^Pedido \d+ enviado para a cozinha$/)).toBeVisible();
}

/** Abre o caixa do restaurante de teste, se ainda não estiver aberto: receber pede caixa aberto. */
async function ensureCashOpen(page: Page) {
  await page.goto("/caixa");
  const bar = page.getByRole("region", { name: "Situação do caixa" });
  await expect(bar.getByText(/^Caixa (aberto|fechado)/)).toBeVisible();
  if (await bar.getByText("Caixa fechado").isVisible()) {
    await bar.getByRole("button", { name: "Abrir caixa" }).click();
    await bar.getByLabel("Troco inicial (R$)").fill("150,00");
    const reason = bar.getByLabel("Por que o troco é outro?");
    if (await reason.isVisible()) await reason.fill("Teste de tela");
    await bar
      .getByRole("form", { name: "Abrir o caixa" })
      .getByRole("button", { name: "Abrir caixa" })
      .click();
  }
  await expect(bar.getByText(/^Caixa aberto desde/)).toBeVisible();
}

for (const mode of COLOR_MODES) {
  for (const size of MANAGER) {
    test.describe(`comandas ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("Comandas com o modo, a faixa e a lista; a troca de modo aberta", async ({ asStaff: page }) => {
        await page.goto("/pedidos/comandas");
        const box = page.getByRole("region", { name: "Modo de conta" });
        await expect(box.getByText("Modo de agora: Comanda")).toBeVisible();
        await expect(page.getByRole("listitem", { name: "Comanda 048" })).toBeVisible();
        await checkLayout(page);
        await box.getByRole("button", { name: "Trocar para Conta por mesa" }).click();
        await expect(box.getByRole("button", { name: "Sim, trocar para Conta por mesa" })).toBeVisible();
        await checkLayout(page);
      });
    });
  }

  for (const size of SHEET) {
    test.describe(`folhas de QR code ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("folha com os cartões de 045 a 048", async ({ asStaff: page }) => {
        await page.goto("/pedidos/comandas/imprimir?de=45&ate=48");
        await expect(page.getByRole("img", { name: /^QR code da Comanda 04[5-8]$/ })).toHaveCount(4);
        await expectInsideCards(page.getByRole("figure"));
        await checkLayout(page);
      });

      // A folha das mesas tem o mesmo cartão e a mesma grade: o QR code também passava da coluna.
      test("folha das mesas", async ({ asStaff: page }) => {
        await page.goto("/pedidos/mesas/imprimir");
        await expect(page.getByRole("img", { name: "QR code da Mesa 12" })).toBeVisible();
        await expectInsideCards(page.getByRole("figure"));
        await checkLayout(page);
      });
    });
  }

  for (const size of WAITER) {
    test.describe(`garçom ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("etapa da comanda com a câmera, o Conferir com a comanda e a grade de mesas", async ({
        asStaff: page,
      }) => {
        await cameraStarting(page);
        const step = await waiterStep(page);
        await expect(camera(step)).toBeVisible();
        await checkLayout(page, step);
        await step.getByLabel("Número da comanda").fill("45");
        await step.getByRole("button", { name: "Usar o número" }).click();
        const confirm = page.getByRole("dialog", { name: "Conferir: Mesa 12 · Comanda 045" });
        await expect(confirm).toBeVisible();
        await checkLayout(page, confirm);
        await confirm.getByRole("button", { name: /^(Confirmar|Lançar mesmo assim)$/ }).click();
        await expect(page.getByText("Mesa 12 · Comanda 045 ·", { exact: false })).toBeVisible();
        // A comanda que já pediu nesta mesa aparece na etapa do próximo envio.
        const next = await waiterStep(page);
        await expect(next.getByRole("list", { name: "Comandas abertas nesta mesa" })).toBeVisible();
        await checkLayout(page, next);
        await page.goto("/pedidos/lancar");
        await expect(
          page.getByRole("list", { name: "Mesas" }).getByRole("link", { name: /Mesa 12/ }),
        ).toContainText(/comandas? ·/);
        await checkLayout(page);
      });
    });
  }

  for (const size of TABLET) {
    test.describe(`tablet ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("etapa da comanda no tablet, com a câmera da frente", async ({ asTablet: page }) => {
        await cameraStarting(page);
        await page.reload();
        await openTabletMenu(page);
        await page.locator("main").getByRole("button", { name: "Pôr Suco de laranja no carrinho" }).click();
        // Em pé o carrinho abre pelo Ver pedido; deitado e no computador ele fica ao lado.
        if (size.layout !== "grid3side" && size.layout !== "grid4side")
          await page.getByRole("button", { name: /^Ver pedido/ }).click();
        await page.getByRole("button", { name: "Enviar pedido" }).click();
        const step = page.getByRole("dialog", { name: "Leia a sua comanda" });
        await expect(camera(step)).toBeVisible();
        await checkLayout(page, step);
      });
    });
  }

  for (const size of KITCHEN) {
    test.describe(`cozinha ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("quadro com o pedido da comanda", async ({ asStaff: page }) => {
        await sendToCard(page, "46");
        await page.goto("/pedidos/cozinha");
        await expect(
          page
            .getByRole("region", { name: "Recebidos" })
            .getByRole("article", { name: /Mesa 12 · Comanda 046$/ })
            .first(),
        ).toBeVisible();
        await checkLayout(page);
      });
    });
  }

  for (const size of DESK) {
    test.describe(`caixa ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("Caixa com Ler comanda, a câmera e a conta da comanda", async ({ asStaff: page }) => {
        await cameraStarting(page);
        await sendToCard(page, "47");
        await ensureCashOpen(page);
        const main = page.locator("main");
        await expect(main.getByRole("link", { name: /Comanda 047/ })).toBeVisible();
        await checkLayout(page);
        await main.getByRole("button", { name: "Câmera" }).click();
        await expect(camera(main)).toBeVisible();
        await checkLayout(page);
        const reader = main.getByLabel("Ler comanda");
        await reader.fill("47");
        await reader.press("Enter");
        await expect(
          page.getByRole("heading", { level: 1, name: /^Comanda 047 · conta aberta/ }),
        ).toBeVisible();
        await checkLayout(page);
      });
    });
  }

  for (const size of PHONE) {
    test.describe(`celular pela comanda ${size.name} ${mode}`, () => {
      test.use({ viewport: { width: size.width, height: size.height }, colorScheme: mode });

      test("cardápio aberto pelo QR code da comanda, com a comanda no topo", async ({
        asCustomer: page,
        seeded,
      }) => {
        // O QR code da mesa, no modo Comanda, manda usar a comanda.
        await expect(page.getByText("Use o QR code da sua comanda para pedir.")).toBeVisible();
        await page.goto(`/c/${seeded.cards["47"]}`);
        await expect(page.getByRole("heading", { level: 1, name: "Comanda 047" })).toBeVisible();
        await page.getByRole("button", { name: "Pôr Água no carrinho" }).click();
        await expect(page.getByRole("button", { name: /^Ver pedido/ })).toBeVisible();
        await checkLayout(page);
      });
    });
  }
}
