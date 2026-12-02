import { expect, test, type Page } from "@playwright/test";
import { login, seedMenu } from "../support/seed";

/**
 * Spec 020, US3 (FR-005, SC-004): o clique no menu mostra retorno antes de o servidor responder, e a
 * atualização automática nunca troca a tela pelo esqueleto. Antes, nada mudava na tela até a página
 * nova chegar inteira (research.md, achado N1). O servidor fica "lento" segurando as respostas de
 * navegação (cabeçalho `rsc`) por 1,5 s.
 */
const DELAY = 1_500;

async function slowServer(page: Page) {
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (!headers["rsc"] && !headers["next-action"]) return route.fallback();
    await new Promise((r) => setTimeout(r, DELAY));
    await route.fallback();
  });
}

/** Marca na página o momento do clique e o primeiro momento em que o seletor aparece. */
async function watchFor(page: Page, selector: string) {
  await page.evaluate((sel) => {
    const w = window as unknown as { __clickAt?: number; __seenAt?: number };
    w.__clickAt = undefined;
    w.__seenAt = undefined;
    document.addEventListener("click", () => (w.__clickAt ??= performance.now()), {
      capture: true,
      once: true,
    });
    const check = () => {
      if (w.__seenAt === undefined && document.querySelector(sel)) w.__seenAt = performance.now();
    };
    new MutationObserver(check).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  }, selector);
  return () =>
    page.evaluate(() => {
      const w = window as unknown as { __clickAt?: number; __seenAt?: number };
      return { clickAt: w.__clickAt, seenAt: w.__seenAt };
    });
}

test("clique no menu com o servidor lento mostra o carregando em menos de 100 ms", async ({ page }) => {
  const s = seedMenu("plain");
  await login(page, s.manager, s.password);
  await page.goto("/pedidos/cozinha");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await slowServer(page);

  const menu = page.getByRole("navigation", { name: "Menu principal" });
  const caixa = menu.getByRole("link", { name: "Caixa" });
  const result = await watchFor(page, 'nav[aria-label="Menu principal"] a[href="/caixa"] [data-pending]');
  await caixa.click();

  // O ícone do item vira o indicador de carregando enquanto a página não chega.
  await expect(caixa.locator("[data-pending]")).toBeVisible();
  const { clickAt, seenAt } = await result();
  expect(clickAt).toBeDefined();
  expect(seenAt! - clickAt!).toBeLessThan(100);

  await expect(page).toHaveURL(/\/caixa$/);
  await expect(caixa).toHaveAttribute("aria-current", "page");
  await expect(caixa.locator("[data-pending]")).toHaveCount(0);
});

test("a atualização automática da cozinha não mostra o esqueleto", async ({ page }) => {
  const s = seedMenu("plain");
  await page.clock.install();
  await login(page, s.chef, s.password);
  await page.goto("/pedidos/cozinha");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await slowServer(page);

  const skeleton = await watchFor(page, '[data-testid="tela-carregando"]');
  await page.clock.runFor(5_000);
  // A atualização está no ar, segurada pelo servidor lento: a tela continua a mesma.
  await page.waitForTimeout(DELAY / 2);
  await expect(heading).toBeVisible();
  await page.waitForTimeout(DELAY);
  expect((await skeleton()).seenAt).toBeUndefined();
});
