import { chromium, devices, expect, test, type Browser } from "@playwright/test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { qrVideo } from "../support/qr-video";
import { login, seedMenu } from "../support/seed";

/**
 * Validação da 021 (B3.2): sem BarcodeDetector (Safari e iPad), o jsQR lê os quadros da câmera num
 * Web Worker, que só chega quando a câmera abre. Se o worker não carrega, a leitura continua na
 * thread principal. O BarcodeDetector é tirado da página para o Chromium seguir o caminho do Safari
 * em qualquer máquina.
 */

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const desktop = { ...devices["Desktop Chrome"], locale: "pt-BR", baseURL: BASE };
/** O arquivo de partida do worker que o Turbopack monta (`turbopack-worker-*.js`). */
const WORKER_SCRIPT = /\/_next\/static\/chunks\/turbopack-worker-[^/]+\.js/;

test.describe("leitura da comanda pela câmera, sem BarcodeDetector (validação da 021, B3.2)", () => {
  let camera: Browser;
  let seeded: ReturnType<typeof seedMenu>;

  test.beforeAll(async () => {
    seeded = seedMenu("board", { tabMode: "CARD", cards: true });
    // Fora de test-results: o Playwright limpa a pasta de saída de cada teste quando ele começa.
    const file = path.join(mkdtempSync(path.join(tmpdir(), "qr-worker-")), "camera-045.y4m");
    writeFileSync(file, qrVideo(`${BASE}/c/${seeded.cards["45"]}`));
    camera = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-video-capture=${file}`,
      ],
    });
  });
  test.afterAll(async () => camera?.close());

  async function caixa() {
    const context = await camera.newContext(desktop);
    await context.addInitScript(() => Reflect.deleteProperty(window, "BarcodeDetector"));
    const page = await context.newPage();
    const workers: string[] = [];
    page.on("worker", (w) => workers.push(w.url()));
    await login(page, seeded.manager, seeded.password);
    await page.goto("/caixa");
    await expect(page.getByLabel("Ler comanda")).toBeVisible();
    return { page, workers };
  }

  test("o worker só chega quando a câmera abre, e lê o cartão", async () => {
    const { page, workers } = await caixa();
    expect(workers, "worker antes da câmera").toEqual([]);
    await page.getByRole("button", { name: "Câmera" }).click();
    await expect(page.getByText("Comanda 045 sem consumo.")).toBeVisible();
    expect(workers).toHaveLength(1);
    expect(workers[0]).toMatch(WORKER_SCRIPT);
  });

  test("o worker não carrega: a leitura continua na thread principal", async () => {
    const { page } = await caixa();
    let blocked = 0;
    await page.context().route(WORKER_SCRIPT, (route) => {
      blocked++;
      return route.abort();
    });
    await page.getByRole("button", { name: "Câmera" }).click();
    await expect(page.getByText("Comanda 045 sem consumo.")).toBeVisible();
    expect(blocked).toBe(1);
  });
});
