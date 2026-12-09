import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

export const MAIL_DIR = process.env.MAIL_DIR ?? ".mail";
export const PASSWORD = "senha-forte-123";

export const uniqueEmail = (who: string) =>
  `${who}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@teste.com.br`;

/** IP de um "cliente" novo (spec 023: o cadastro aceita 5 por IP por hora). */
export const uniqueIp = () =>
  `10.${Math.floor(Math.random() * 254) + 1}.${Math.floor(Math.random() * 254) + 1}.${Math.floor(Math.random() * 254) + 1}`;

/**
 * Preenche e envia o cadastro do restaurante, de um IP novo; fica em "Confira seu e-mail" (spec 025).
 */
export async function submitSignUp(page: Page, email: string, restaurantName = "Restaurante E2E") {
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": uniqueIp() });
  await page.goto("/criar-conta");
  await page.getByLabel("Nome do restaurante").fill(restaurantName);
  await page.getByLabel("Seu nome").fill("Gerente E2E");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(PASSWORD);
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Confira seu e-mail" })).toBeVisible();
}

/** Link de confirmação do último e-mail do endereço, como caminho do site (spec 025). */
export async function confirmationPath(email: string): Promise<string> {
  const mail = await lastMailTo(email);
  const link = /https?:\/\/\S+\/api\/auth\/verify-email\?\S+/.exec(mail.text)?.[0];
  if (!link) throw new Error(`sem link de confirmação para ${email}`);
  const url = new URL(link);
  return url.pathname + url.search;
}

/** Cria um restaurante novo pela tela, confirma o e-mail pelo link e fica logado como gerente. */
export async function signUp(page: Page, restaurantName = "Restaurante E2E") {
  const email = uniqueEmail("gerente");
  await submitSignUp(page, email, restaurantName);
  await page.goto(await confirmationPath(email));
  await expect(page).toHaveURL(/\/estoque\/itens/);
  return email;
}

/** Quantos e-mails o FileMailer gravou para o destinatário. */
export async function mailCountTo(to: string): Promise<number> {
  const files = await readdir(MAIL_DIR).catch(() => []);
  let n = 0;
  for (const f of files) {
    const m = JSON.parse(await readFile(path.join(MAIL_DIR, f), "utf8")) as { to: string };
    if (m.to === to) n++;
  }
  return n;
}

/** Último e-mail gravado pelo FileMailer para o destinatário. */
export async function lastMailTo(to: string): Promise<{ subject: string; text: string }> {
  for (let i = 0; i < 20; i++) {
    const files = (await readdir(MAIL_DIR).catch(() => [])).sort().reverse();
    for (const f of files) {
      const m = JSON.parse(await readFile(path.join(MAIL_DIR, f), "utf8")) as {
        to: string;
        subject: string;
        text: string;
      };
      if (m.to === to) return m;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`nenhum e-mail para ${to}`);
}
