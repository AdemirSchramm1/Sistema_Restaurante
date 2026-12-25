// O custo da câmera aberta no Caixa (validação da 021, B3.2), no Chromium com câmera falsa e a CPU
// 1x, 4x e 6x mais lenta. O Chromium do Linux não tem BarcodeDetector: o caminho medido é o do
// Safari e do iPad (jsQR). Para cada CPU:
// - thread principal por quadro: do drawImage até a leitura do quadro soltar a thread (o resto do
//   quadro, no worker, não conta); e a fração do tempo em que a thread principal ficou ocupada
//   (TaskDuration do protocolo de depuração) com a câmera aberta, sem QR code na imagem;
// - INP: a pior interação (clicar e digitar no campo Ler comanda), câmera fechada e aberta;
// - tempo até ler o cartão: do clique em Câmera até a conta da comanda na tela, com o QR code dela na
//   câmera falsa (mediana de 3).
// Uso: node scripts/perf/qr-camera.mjs <base> <cookie> <número da comanda> <código da comanda>
// Ex.: node scripts/perf/qr-camera.mjs http://localhost:3000 /tmp/comandas/comanda.cookie 46 "$CODE"
import { chromium } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import QRCode from "qrcode";

const [base, cookieFile, number, code] = process.argv.slice(2);
if (!code) {
  console.error("Uso: node scripts/perf/qr-camera.mjs <base> <cookie> <número> <código>");
  process.exit(1);
}
const rates = (process.env.RATES ?? "1,4,6").split(",").map(Number);
const cookie = readFileSync(cookieFile, "utf8").trim();
const cookieName = cookie.split("=")[0];
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

/** Vídeo Y4M com o QR code no meio (o mesmo de tests/support/qr-video.ts, sem TypeScript). */
function qrVideo(text, width = 640, height = 480, frames = 2) {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  const scale = Math.floor((Math.min(width, height) * 0.8) / (size + 8));
  const left = Math.floor((width - size * scale) / 2);
  const top = Math.floor((height - size * scale) / 2);
  const luma = Buffer.alloc(width * height, 255);
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++)
      if (data[r * size + c])
        for (let y = 0; y < scale; y++)
          luma.fill(
            0,
            (top + r * scale + y) * width + left + c * scale,
            (top + r * scale + y) * width + left + (c + 1) * scale,
          );
  const frame = Buffer.concat([
    Buffer.from("FRAME\n"),
    luma,
    Buffer.alloc((width / 2) * (height / 2) * 2, 128),
  ]);
  return Buffer.concat([
    Buffer.from(`YUV4MPEG2 W${width} H${height} F15:1 Ip A1:1 C420jpeg\n`),
    ...Array(frames).fill(frame),
  ]);
}

const launch = (video) =>
  chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      ...(video ? [`--use-file-for-fake-video-capture=${video}`] : []),
    ],
  });

async function open(browser, rate) {
  const ctx = await browser.newContext({
    baseURL: base,
    locale: "pt-BR",
    viewport: { width: 1280, height: 800 },
  });
  await ctx.addCookies([{ name: cookieName, value: cookie.slice(cookieName.length + 1), url: base }]);
  await ctx.addInitScript(() => {
    window.__frames = [];
    window.__events = [];
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) {
      const t0 = performance.now();
      // A microtarefa roda quando a leitura do quadro solta a thread (o primeiro await dela).
      queueMicrotask(() => window.__frames.push(performance.now() - t0));
      return draw.apply(this, a);
    };
    new PerformanceObserver((l) =>
      l.getEntries().forEach((e) => window.__events.push([Math.round(e.duration), e.interactionId])),
    ).observe({ type: "event", durationThreshold: 16, buffered: true });
  });
  const page = await ctx.newPage();
  const workers = [];
  page.on("worker", (w) => workers.push(w.url()));
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.goto("/caixa");
  await page.waitForLoadState("networkidle");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  return { ctx, page, cdp, workers };
}

const taskSeconds = async (cdp) =>
  (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "TaskDuration").value;

async function interact(page) {
  const field = page.getByLabel("Ler comanda");
  for (let i = 0; i < 5; i++) {
    await field.click();
    await field.pressSequentially("12", { delay: 80 });
    await field.fill("");
    await page.waitForTimeout(120);
  }
}
const inp = (page) => page.evaluate(() => window.__events.filter((e) => e[1] > 0).map((e) => e[0]));
const worst = (a) => (a.length ? Math.max(...a) : "<16");
const quantile = (s, x) => s[Math.min(s.length - 1, Math.floor(s.length * x))];
const fmt = (n) => n?.toFixed(1).replace(".", ",");

const dir = mkdtempSync(path.join(tmpdir(), "qr-camera-"));
const video = path.join(dir, "comanda.y4m");
writeFileSync(video, qrVideo(`${base}/c/${code}`));
const blank = await launch();
const card = await launch(video);
const heading = `Comanda ${number.padStart(3, "0")} · conta aberta`;

for (const rate of rates) {
  // Câmera aberta sem QR code: o custo de cada quadro e a resposta da tela.
  const { ctx, page, cdp, workers } = await open(blank, rate);
  await interact(page);
  const closed = await inp(page);
  await page.evaluate(() => (window.__events = []));
  await page.getByRole("button", { name: "Câmera" }).click();
  await page.waitForTimeout(1500);
  const detector = await page.evaluate(() => "BarcodeDetector" in window);
  await page.evaluate(() => (window.__frames = []));
  const t0 = await taskSeconds(cdp);
  const w0 = Date.now();
  await page.waitForTimeout(4000);
  const busy = (await taskSeconds(cdp)) - t0;
  const wall = (Date.now() - w0) / 1000;
  const frames = (await page.evaluate(() => window.__frames)).sort((a, b) => a - b);
  await interact(page);
  const opened = await inp(page);
  await ctx.close();

  // Tempo até ler o cartão.
  const reads = [];
  for (let i = 0; i < 3; i++) {
    const r = await open(card, rate);
    const start = Date.now();
    await r.page.getByRole("button", { name: "Câmera" }).click();
    await r.page.getByRole("heading", { name: heading }).waitFor({ timeout: 30_000 });
    reads.push(Date.now() - start);
    await r.ctx.close();
  }
  reads.sort((a, b) => a - b);

  console.log(
    `CPU ${rate}x: BarcodeDetector=${detector} worker=${workers.length > 0} | thread principal por quadro ` +
      `(${frames.length} quadros) mediana ${fmt(quantile(frames, 0.5))} · p90 ${fmt(quantile(frames, 0.9))} · ` +
      `máx ${fmt(frames.at(-1))} ms | ocupada ${Math.round((busy / wall) * 100)}% do tempo | INP câmera ` +
      `fechada ${worst(closed)} ms, aberta ${worst(opened)} ms | leitura do cartão ${reads.join(" / ")} ms ` +
      `(mediana ${reads[1]})`,
  );
}
await blank.close();
await card.close();
