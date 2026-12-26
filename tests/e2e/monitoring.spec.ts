import { readFile } from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { signUp } from "./helpers";

/**
 * Monitoramento de erros (spec 027) de ponta a ponta, com o repórter de arquivo no lugar do Sentry
 * (`ERROR_REPORTER=file`, `ERROR_DIR`).
 */
const ERROR_DIR = process.env.ERROR_DIR ?? ".errors";

type Report = { kind: string; screen: string; restaurantId: string | null; message: string; test: boolean };

async function reports(): Promise<Report[]> {
  const text = await readFile(path.join(ERROR_DIR, "erros.jsonl"), "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as Report);
}

test("gerente gera o erro de teste e o aviso sai como erro de ação, com o restaurante (US5)", async ({
  page,
}) => {
  await signUp(page, "Cantina do Monitoramento");
  await page.goto("/equipe");
  await page.getByRole("link", { name: "Monitoramento" }).click();
  await expect(page.getByRole("heading", { name: "Monitoramento" })).toBeVisible();
  await page.getByRole("button", { name: "Gerar erro de teste" }).click();
  await expect(
    page.getByText("Erro de teste gerado. O e-mail do Sentry chega em alguns minutos."),
  ).toBeVisible();
  // A tela continua de pé e sem falha grave de acessibilidade. Depois de uma Server Action o <title>
  // chega por streaming, às vezes depois do conteúdo (PR #52): espera o título antes do axe, como os
  // outros e2e; tela sem título de verdade continua falhando aqui.
  await expect(page).toHaveTitle(/\S/);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  await expect
    .poll(
      async () => (await reports()).filter((r) => r.test && r.screen === "/equipe/monitoramento").length,
      {
        timeout: 15_000,
      },
    )
    .toBeGreaterThan(0);
  const r = (await reports()).filter((x) => x.test).at(-1)!;
  expect(r).toMatchObject({ kind: "action", message: "Erro de teste do monitoramento" });
  expect(r.restaurantId).toMatch(/^[0-9a-f-]{36}$/);
});

test("erro no navegador chega pela /api/erros, limpo e com o restaurante (US2, US3)", async ({ page }) => {
  await signUp(page, "Cantina do Navegador");
  // Só letras: número longo também sai da mensagem (US3).
  const unique = `falha${Math.random()
    .toString(36)
    .replace(/[^a-z]/g, "")}`;
  await page.evaluate((u) => {
    setTimeout(() => {
      throw new Error(`${u} para ana@exemplo.com com R$ 12,50`);
    });
  }, unique);
  await expect
    .poll(async () => (await reports()).find((r) => r.message.startsWith(unique)), { timeout: 15_000 })
    .toMatchObject({
      kind: "browser",
      screen: "/estoque/itens",
      message: `${unique} para [e-mail] com [valor]`,
      test: false,
    });
  const r = (await reports()).find((x) => x.message.startsWith(unique))!;
  expect(r.restaurantId).toMatch(/^[0-9a-f-]{36}$/);
});
