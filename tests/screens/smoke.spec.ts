import { expect, test } from "@playwright/test";
import { expectNoSideScroll } from "./layout";
import { MATRIX } from "./matrix";

/**
 * Prova de fumaça das ferramentas de tela (spec 013, T010): a tela de entrar, que já existia, em
 * toda a matriz, com uma imagem de referência.
 */
for (const screen of MATRIX) {
  test.describe(screen.name, () => {
    test.use({ viewport: { width: screen.width, height: screen.height } });

    test("a tela de entrar não rola para o lado", async ({ page }) => {
      await page.goto("/entrar");
      await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
      await expectNoSideScroll(page);
    });
  });
}

test.describe("imagem de referência", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a tela de entrar no celular é a da referência", async ({ page }) => {
    await page.goto("/entrar");
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    await expect(page).toHaveScreenshot("entrar-celular-iphone.png");
  });
});

/**
 * A Space Grotesk dos títulos vem de um só arquivo variável. Ela precisa ser uma só face com a faixa
 * de pesos (como a Inter), e não uma face por peso apontando para o mesmo arquivo: com três faces
 * (500, 600 e 700) o Chromium às vezes desenhava o título 600 com outra instância do arquivo, perto
 * de 590, e a imagem de referência do cardápio escuro no celular pequeno falhava na CI.
 */
test("a fonte dos títulos é uma só face variável por subconjunto", async ({ page }) => {
  await page.goto("/entrar");
  await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
  const faces = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((face) => face.family.replaceAll(/["']/g, "") === "Space Grotesk")
      .map((face) => ({ weight: face.weight, unicodeRange: face.unicodeRange }));
  });
  expect(faces.length).toBeGreaterThan(0);
  for (const face of faces) expect(face.weight).toBe("300 700");
  const ranges = faces.map((face) => face.unicodeRange);
  expect(new Set(ranges).size).toBe(ranges.length);
});
