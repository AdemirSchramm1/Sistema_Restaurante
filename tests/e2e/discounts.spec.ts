import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test, type Browser, type Page } from "@playwright/test";
import { lastMailTo, PASSWORD, signUp, uniqueEmail } from "./helpers";
import { createTables, newDish, newItem, openCash, qrPath, useTabMode } from "./ordering-helpers";

/** Violações sérias de acessibilidade (WCAG 2.1 AA), como em cash.spec.ts. */
async function seriousViolations(page: Page) {
  await expect(page).toHaveTitle(/\S/);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

/** Convida e aceita a caixa Ana; devolve a página dela, já logada, na tela Caixa. */
async function inviteCashier(page: Page, browser: Browser) {
  await page.goto("/equipe");
  const invite = page.getByRole("form", { name: "Convidar pessoa" });
  const email = uniqueEmail("ana");
  await invite.getByLabel("E-mail").fill(email);
  await invite.getByLabel("Chef").uncheck();
  await invite.getByLabel("Caixa", { exact: true }).check();
  await invite.getByRole("button", { name: "Enviar convite" }).click();
  await expect(invite.getByText("Convite enviado.")).toBeVisible();
  const link = /https?:\/\/\S+\/convite\/\S+/.exec((await lastMailTo(email)).text)?.[0];
  const context = await browser.newContext({ locale: "pt-BR" });
  const ana = await context.newPage();
  await ana.goto(new URL(link!).pathname);
  await ana.getByLabel("Seu nome").fill("Ana");
  await ana.getByLabel("Senha").fill(PASSWORD);
  await ana.getByRole("button", { name: "Aceitar convite" }).click();
  await expect(ana).toHaveURL(/\/caixa$/);
  return { ana, context };
}

/** Roteiro do quickstart da spec 024: desconto do caixa, limite, cortesia do gerente e relatórios. */
test("desconto e cortesia: caixa dentro do limite, gerente dá a cortesia, conta fechada mostra (spec 024)", async ({
  page,
  browser,
}) => {
  test.setTimeout(300_000);
  await signUp(page, `Restaurante Desconto ${Date.now()}`);
  await useTabMode(page, "TABLE");
  await newItem(page, "Carne", "kg");
  await newItem(page, "Laranja", "kg");
  await newDish(page, "X-Burger", [{ component: "Carne (kg)", quantity: "150", unit: "g" }], "30,00");
  await newDish(page, "Suco", [{ component: "Laranja (kg)", quantity: "300", unit: "g" }], "9,00");
  await createTables(page, 5, 5);
  const table5 = await qrPath(page, "5");
  const { ana, context } = await inviteCashier(page, browser);
  await openCash(ana);

  // Celular pede X-Burger e Suco (R$ 39,00 + 10%); cozinha e garçom entregam.
  const phoneContext = await browser.newContext({ ...devices["Pixel 7"], locale: "pt-BR" });
  const cell = await phoneContext.newPage();
  await cell.goto(table5);
  await cell.getByRole("button", { name: "Pôr X-Burger no carrinho" }).click();
  await cell.getByRole("button", { name: "Pôr Suco no carrinho" }).click();
  await cell.getByRole("button", { name: /^Ver pedido/ }).click();
  await cell.getByRole("button", { name: "Enviar pedido" }).click();
  await cell
    .getByRole("dialog", { name: "Confira o pedido" })
    .getByRole("button", { name: "Confirmar" })
    .click();
  await expect(cell.getByRole("status").filter({ hasText: "Pedido enviado para a cozinha" })).toBeVisible();
  const kitchen = await page.context().newPage();
  await kitchen.goto("/pedidos/cozinha");
  const ticket = kitchen.getByRole("article", { name: "Pedido 1, Mesa 5" });
  await ticket.getByRole("button", { name: "Começar preparo" }).click();
  await expect(
    kitchen.getByRole("region", { name: "Em preparo" }).getByRole("article", { name: "Pedido 1, Mesa 5" }),
  ).toBeVisible({ timeout: 10_000 });
  await ticket.getByRole("button", { name: "Pronto" }).click();
  await expect(
    kitchen.getByRole("region", { name: "Prontos" }).getByRole("article", { name: "Pedido 1, Mesa 5" }),
  ).toBeVisible({ timeout: 10_000 });
  await page.goto("/pedidos/garcom");
  await page
    .getByRole("article", { name: "Mesa 5, pedido 1" })
    .getByRole("button", { name: "Entregue" })
    .click();
  await expect(page.getByText("Nenhum pedido pronto para levar.")).toBeVisible();

  // 1. Ana dá R$ 3,00 de desconto (dentro dos 10% = R$ 3,90): a prévia e os totais com a taxa depois.
  await ana.goto("/caixa");
  await ana.getByRole("link", { name: /Mesa 5/ }).click();
  await expect(ana.getByRole("heading", { name: "Mesa 5 · conta aberta" })).toBeVisible();
  const tabUrl = new URL(ana.url()).pathname;
  await ana.getByRole("button", { name: "Dar desconto" }).click();
  const discount = ana.getByRole("form", { name: "Desconto da conta" });
  await discount.getByLabel("Desconto", { exact: true }).fill("3,00");
  await expect(discount.getByText("Novo total: R$ 39,60")).toBeVisible();
  await discount.getByLabel("Motivo do desconto").fill("Cliente da casa");
  await discount.getByRole("button", { name: "Confirmar desconto" }).click();
  await expect(ana.getByText("Desconto de R$ 3,00 · Cliente da casa")).toBeVisible();
  const totals = ana.getByRole("region", { name: "Total da conta" });
  await expect(totals.getByRole("row")).toHaveText([
    "SubtotalR$ 39,00",
    "Desconto−R$ 3,00",
    "Serviço 10%R$ 3,60",
    "TotalR$ 39,60",
    "PagoR$ 0,00",
    "FaltaR$ 39,60",
  ]);

  // 2. A cortesia do suco passaria do limite da Ana (R$ 3,00 + R$ 9,00 > R$ 3,90).
  const juice = ana.getByRole("article", { name: "Pedido 1" });
  await juice.getByRole("button", { name: "Cortesia: Suco" }).click();
  const courtesy = juice.getByRole("form", { name: "Cortesia: Suco" });
  await courtesy.getByLabel("Motivo da cortesia").fill("Demora na cozinha");
  await courtesy.getByRole("button", { name: "Dar cortesia" }).click();
  await expect(
    courtesy.getByText("O caixa pode dar até 10% desta conta (R$ 3,90). Chame o gerente."),
  ).toBeVisible();
  expect(await seriousViolations(ana), "conta com o formulário de cortesia").toEqual([]);

  // 3. O gerente dá a cortesia: o suco sai da base, o desconto e a taxa vêm depois.
  await page.goto(tabUrl);
  const managerJuice = page.getByRole("article", { name: "Pedido 1" });
  await managerJuice.getByRole("button", { name: "Cortesia: Suco" }).click();
  const managerCourtesy = managerJuice.getByRole("form", { name: "Cortesia: Suco" });
  await managerCourtesy.getByLabel("Motivo da cortesia").fill("Demora na cozinha");
  await managerCourtesy.getByRole("button", { name: "Dar cortesia" }).click();
  await expect(managerJuice.getByText("Cortesia · 1 de 1 · −R$ 9,00 · Demora na cozinha")).toBeVisible();
  await expect(page.getByRole("region", { name: "Total da conta" }).getByRole("row")).toHaveText([
    "SubtotalR$ 39,00",
    "Cortesias−R$ 9,00",
    "Desconto−R$ 3,00",
    "Serviço 10%R$ 2,70",
    "TotalR$ 29,70",
    "PagoR$ 0,00",
    "FaltaR$ 29,70",
  ]);

  // 4. Ana vê a conta nova, recebe e fecha; o histórico guarda quem deu o quê.
  await ana.reload();
  await expect(totals.getByRole("row").nth(4)).toHaveText("TotalR$ 29,70");
  const history = ana.getByRole("listitem").filter({ hasText: /Desconto de|Cortesia:/ });
  await expect(history).toHaveText([
    /Desconto de R\$ 3,00\. Motivo: Cliente da casa · Ana$/,
    /Cortesia: 1 × Suco \(R\$ 9,00\)\. Motivo: Demora na cozinha · /,
  ]);
  expect(await seriousViolations(ana), "conta com desconto e cortesia").toEqual([]);
  const pay = ana.getByRole("form", { name: "Lançar pagamento" });
  await pay.getByRole("radio", { name: "Pix" }).check();
  await expect(pay.getByLabel("Valor (R$)")).toHaveValue("29,70");
  await pay.getByRole("button", { name: "Lançar pagamento" }).click();
  await expect(totals.getByRole("row").last()).toHaveText("FaltaR$ 0,00");
  await ana.getByRole("button", { name: "Fechar conta" }).click();
  await expect(ana).toHaveURL(/\/caixa\?fechada=5$/);

  // 5. Contas fechadas: a conta com cortesia e desconto, e o resumo do período.
  await ana.goto("/caixa/contas");
  const row = ana.getByRole("table", { name: "Contas fechadas" }).getByRole("row").nth(1);
  await expect(row).toContainText("−R$ 9,00");
  await expect(row).toContainText("−R$ 3,00");
  await expect(row).toContainText("R$ 29,70");
  const summary = ana.getByRole("region", { name: "Resumo do período" });
  await expect(summary.getByRole("row").filter({ hasText: "Cortesias" })).toHaveText("Cortesias−R$ 9,00");
  await expect(summary.getByRole("row").filter({ hasText: "Descontos" })).toHaveText("Descontos−R$ 3,00");

  await context.close();
  await phoneContext.close();
});
