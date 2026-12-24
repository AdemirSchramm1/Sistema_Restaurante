import AxeBuilder from "@axe-core/playwright";
import { test as base, type Page } from "@playwright/test";
import { login, seedMenu, type Seeded, type SeedScenario } from "../support/seed";
import { newScanHour } from "../support/scan-limit";

/**
 * Dados fixos dos testes de tela (spec 013, contracts/screens.md). Cada processo de teste cria o
 * seu restaurante uma vez (pelos casos de uso, em tests/support/seed-menu.mts) e entra uma vez como
 * gerente; os testes reaproveitam a sessão.
 */
type WorkerFixtures = {
  scenario: SeedScenario;
  /**
   * Restaurante no modo Comanda, com as Comandas 045 a 048 (spec 021). Opção do processo: o arquivo
   * que liga ganha um restaurante só dele, e os outros continuam na Conta por mesa.
   */
  comandas: boolean;
  seeded: Seeded;
  /** Arquivo com a sessão do gerente já logado. */
  staffSession: string;
  /** Arquivo com o cookie do tablet da mesa 12, ligado uma vez por processo (spec 016). */
  tabletSession: string;
};

export const test = base.extend<{ asStaff: Page; asCustomer: Page; asTablet: Page }, WorkerFixtures>({
  scenario: ["board", { scope: "worker", option: true }],
  comandas: [false, { scope: "worker", option: true }],
  seeded: [
    async ({ scenario, comandas }, provide) => {
      await provide(seedMenu(scenario, comandas ? { tabMode: "CARD", cards: true } : { tabMode: "TABLE" }));
    },
    { scope: "worker" },
  ],
  staffSession: [
    async ({ browser, seeded }, provide, info) => {
      const context = await browser.newContext({ baseURL: info.project.use.baseURL });
      const page = await context.newPage();
      await login(page, seeded.manager, seeded.password);
      const file = info.project.outputDir + `/sessao-${info.workerIndex}-${info.project.name}.json`;
      await context.storageState({ path: file });
      await context.close();
      await provide(file);
    },
    { scope: "worker" },
  ],
  tabletSession: [
    async ({ browser, seeded }, provide, info) => {
      if (!seeded.tabletPath) throw new Error("o cenário não tem o link do tablet");
      const context = await browser.newContext({ baseURL: info.project.use.baseURL });
      const page = await context.newPage();
      await page.goto(seeded.tabletPath);
      await page.getByRole("region", { name: "Boas-vindas" }).waitFor();
      const file = info.project.outputDir + `/tablet-${info.workerIndex}-${info.project.name}.json`;
      await context.storageState({ path: file });
      await context.close();
      await provide(file);
    },
    { scope: "worker" },
  ],
  /**
   * O tablet da mesa 12 nas boas-vindas, no tamanho e no modo de cor do teste, com o relógio da
   * página falso para os 3 minutos parados (spec 016).
   */
  asTablet: async ({ browser, tabletSession, viewport, colorScheme }, provide, info) => {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      storageState: tabletSession,
      viewport,
      colorScheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto("/cardapio");
    await page.getByRole("region", { name: "Boas-vindas" }).waitFor();
    await provide(page);
    await context.close();
  },
  /** Página já logada como gerente, no tamanho e no modo de cor do teste. */
  asStaff: async ({ browser, staffSession, viewport, colorScheme }, provide, info) => {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      storageState: staffSession,
      viewport,
      colorScheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await provide(page);
    await context.close();
  },
  /** Página de um cliente que acabou de ler o QR code da mesa 12 (acesso novo a cada teste). */
  asCustomer: async ({ browser, seeded, viewport, colorScheme }, provide, info) => {
    const context = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport,
      colorScheme,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    await newScanHour(seeded.qrPath);
    await page.goto(seeded.qrPath);
    await provide(page);
    await context.close();
  },
});

export { expect } from "@playwright/test";

/** Falhas graves de acessibilidade (WCAG 2.1 A e AA) na página (TDD-005). */
export async function seriousViolations(page: Page): Promise<string[]> {
  // Espera o <title>. Na resposta de uma Server Action ou de uma atualização da tela, o Next 16 manda
  // os metadados com uma chave nova a cada pedido, num Suspense próprio: o <title> antigo sai junto
  // com o conteúdo antigo e o novo chega por streaming, às vezes depois. Num servidor ocupado (a CI),
  // a página ficava uns instantes sem <title> e o axe acusava "document-title" de vez em quando
  // (validação da 021, achado 3). Se o título não chegar, o axe continua acusando.
  await page
    .waitForFunction(() => document.title.trim() !== "", undefined, { timeout: 5_000 })
    .catch(() => undefined);
  // Espera as transições de cor acabarem: no meio delas (botão que acabou de ser tocado) o axe lê
  // uma cor de passagem que a pessoa nunca vê parada e acusa contraste baixo de vez em quando.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id}: ${v.help} → ${v.nodes
          .map((n) => n.target.join(" "))
          .slice(0, 3)
          .join(" | ")}`,
    );
}
