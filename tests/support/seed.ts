import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";
import type { TabMode } from "../../src/domain/ordering/tab-mode";

export type Seeded = {
  restaurant: string;
  password: string;
  manager: string;
  chef: string;
  stockkeeper: string;
  /** Caminho do QR code da mesa 12 (o que a câmera do celular abre). */
  qrPath: string;
  /** Link do tablet da mesa 12 (só no cenário "board", spec 016). */
  tabletPath: string | null;
  sections: Record<string, string>;
  products: Record<string, string>;
  /** Código do QR code de cada comanda, pelo número (só com `comandas`, spec 021). */
  cards: Record<string, string>;
};

export type SeedScenario = "plain" | "board" | "sections8" | "weight40";

/**
 * Restaurante de teste criado pelos casos de uso (tests/support/seed-menu.mts), sempre no modo de
 * conta que o teste declara (`TABLE` ou `CARD`, spec 021). Com `cards`, também as Comandas 045 a 048.
 */
export function seedMenu(scenario: SeedScenario, options: { tabMode: TabMode; cards?: boolean }): Seeded {
  const args = [
    "tests/support/seed-menu.mts",
    scenario,
    options.tabMode,
    ...(options.cards ? ["comandas"] : []),
  ];
  const out = execFileSync("node_modules/.bin/tsx", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return JSON.parse(out.trim().split("\n").at(-1)!) as Seeded;
}

/** Entra pela tela de login. */
export async function login(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).not.toHaveURL(/\/entrar/);
}
