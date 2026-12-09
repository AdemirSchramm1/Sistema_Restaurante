import { expect, test } from "@playwright/test";
import { confirmationPath, mailCountTo, PASSWORD, submitSignUp, uniqueEmail } from "./helpers";

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
}

test("dono cria a conta, confirma o e-mail pelo link e entra (spec 025, US1)", async ({ page }) => {
  const email = uniqueEmail("dono");
  await submitSignUp(page, email, "Cantina Confirmada");
  await expect(page.getByText(email)).toBeVisible();

  // Sem confirmar, não entra; a tela diz o que fazer.
  await signIn(page, email);
  await expect(page.getByText("Confirme seu e-mail antes de entrar.", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/entrar/);

  const link = await confirmationPath(email);
  await page.goto(link);
  await expect(page).toHaveURL(/\/estoque\/itens/);

  // O mesmo link depois de confirmado não entra sozinho.
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page.getByText("E-mail confirmado. Entre com seu e-mail e senha.")).toBeVisible();
  await signIn(page, email);
  await expect(page).toHaveURL(/\/estoque\/itens/);
});

test("link adulterado mostra link inválido (spec 025, US1)", async ({ page }) => {
  const email = uniqueEmail("dono");
  await submitSignUp(page, email);
  await page.goto((await confirmationPath(email)).replace("token=", "token=x"));
  await expect(page.getByText("Link inválido ou vencido.", { exact: false })).toBeVisible();
});

test("Reenviar e-mail para no 5º e-mail do mês (spec 025, US3)", async ({ page }) => {
  const email = uniqueEmail("dono");
  await submitSignUp(page, email);
  const resend = page.getByRole("button", { name: "Reenviar e-mail" });
  await expect.poll(() => mailCountTo(email)).toBe(1);
  for (let i = 2; i <= 5; i++) {
    await resend.click();
    await expect.poll(() => mailCountTo(email)).toBe(i);
    await expect(page.getByText(`Enviamos um novo link para ${email}.`)).toBeVisible();
  }
  await resend.click();
  await expect(
    page.getByText("Limite de 5 e-mails de confirmação em 30 dias", { exact: false }),
  ).toBeVisible();
});
