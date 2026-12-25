import { devices, expect, test, type Page } from "@playwright/test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { login, seedMenu } from "../support/seed";
import { openCash } from "./ordering-helpers";

/**
 * O que sai no papel (validação da 021, B2.6): as folhas impressas pelo casco das telas da equipe
 * levam só o conteúdo. O link "Pular para o conteúdo" fica fora da tela, mas saía impresso na folha
 * de 80 mm e na folha das comandas. O teste imprime cada folha em PDF, como o navegador faz ao
 * apertar Imprimir, e lê o texto do PDF.
 *
 * O link só aparecia quando a folha passa de uma página: o Chromium repete o elemento `fixed` na
 * folha e não o leva para fora do papel. Por isso o papel tem 80 mm de largura e só 60 mm de
 * altura, e o teste confere que cada folha ocupa mais de uma página.
 */
const SKIP_LINK = "Pular para o conteúdo";
// `expect.soft` nas folhas: uma falha mostra todas as folhas que imprimem o link, não só a primeira.

async function pdfText(page: Page) {
  await page.emulateMedia({ media: "print" });
  const data = new Uint8Array(await page.pdf({ width: "80mm", height: "60mm" }));
  const loading = getDocument({ data, useSystemFonts: false });
  const doc = await loading.promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((i) => ("str" in i ? i.str : "")).join(" "));
  }
  await loading.destroy();
  expect(pages.length, "a folha passa de uma página").toBeGreaterThan(1);
  return pages.join("\n").replace(/\s+/g, " ");
}

test("folhas impressas sem o link Pular para o conteúdo: conta, turno, sangria, comandas e mesas (validação 021, B2.6)", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const s = seedMenu("plain", { tabMode: "TABLE", cards: true });
  await login(page, s.manager, s.password);

  // O link existe na tela (é o primeiro Tab de quem usa teclado).
  await page.goto("/pedidos/comandas/imprimir?de=45&ate=48");
  await expect(page.getByRole("link", { name: SKIP_LINK })).toHaveCount(1);

  // Folha das comandas e folha das mesas.
  await expect(page.getByRole("img", { name: /^QR code da Comanda 04[5-8]$/ })).toHaveCount(4);
  const cards = await pdfText(page);
  expect(cards).toContain("Comanda 045");
  expect.soft(cards).not.toContain(SKIP_LINK);

  await page.goto("/pedidos/mesas/imprimir");
  await expect(page.getByRole("img", { name: "QR code da Mesa 12" })).toBeVisible();
  const tables = await pdfText(page);
  expect(tables).toContain("Mesa 12");
  expect.soft(tables).not.toContain(SKIP_LINK);

  // Conta da mesa: um pedido do celular abre a conta da Mesa 12.
  await openCash(page, "100,00");
  const phoneContext = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" });
  const cell = await phoneContext.newPage();
  await cell.goto(s.qrPath);
  await cell.getByRole("button", { name: "Pôr Água no carrinho" }).click();
  await cell.getByRole("button", { name: /^Ver pedido/ }).click();
  await cell.getByRole("button", { name: "Enviar pedido" }).click();
  await cell
    .getByRole("dialog", { name: "Confira o pedido" })
    .getByRole("button", { name: "Confirmar" })
    .click();
  await expect(cell.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" })).toBeVisible();
  await phoneContext.close();

  await page.goto("/caixa");
  await page.getByRole("link", { name: /Mesa 12/ }).click();
  await page.getByRole("link", { name: "Imprimir conta" }).click();
  await expect(page).toHaveURL(/\/caixa\/[\w-]+\/imprimir$/);
  await expect(page.getByText("Não é documento fiscal")).toBeVisible();
  const bill = await pdfText(page);
  expect(bill).toContain("Não é documento fiscal");
  expect.soft(bill).not.toContain(SKIP_LINK);

  // Comprovante da sangria.
  await page.goto("/caixa");
  const bar = page.getByRole("region", { name: "Situação do caixa" });
  await bar.getByRole("button", { name: "Sangria" }).click();
  const entry = bar.getByRole("form", { name: "Registrar sangria" });
  await entry.getByLabel("Valor (R$)").fill("20,00");
  await entry.getByRole("radio", { name: "Cofre" }).check();
  await entry.getByRole("button", { name: "Registrar sangria" }).click();
  await expect(entry.getByText("Sangria registrada.")).toBeVisible();
  await page.goto((await entry.getByRole("link", { name: "Imprimir comprovante" }).getAttribute("href"))!);
  await expect(page.getByText("Não é documento fiscal")).toBeVisible();
  const receipt = await pdfText(page);
  expect(receipt).toContain("Sangria");
  expect.soft(receipt).not.toContain(SKIP_LINK);

  // Relatório do turno.
  await page.goto("/caixa/turnos");
  await page.getByRole("table").getByRole("link").first().click();
  await page.getByRole("link", { name: "Imprimir" }).click();
  await expect(page).toHaveURL(/\/caixa\/turnos\/[\w-]+\/imprimir$/);
  await expect(page.getByText("Não é documento fiscal")).toBeVisible();
  const shift = await pdfText(page);
  expect(shift).toContain("Não é documento fiscal");
  expect.soft(shift).not.toContain(SKIP_LINK);
});
