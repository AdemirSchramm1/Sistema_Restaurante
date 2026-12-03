// Ler a comanda no caixa (spec 021, SC-002): do Enter do leitor USB (o endereço do cartão e o Enter)
// até a conta da comanda na tela. Mediana de 10 leituras, depois de 2 de aquecimento.
// Uso: node scripts/perf/card-read.mjs <base> <arquivo do cookie> <número> <código> [cpu]
// O último número é a CPU do Chromium (4 = computador ou tablet barato). O banco a 5 ms vem do
// latency-proxy.mjs (docs/sistema/04-desempenho.md, "Como medir").
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

const [base, cookieFile, number, code, cpu = "1"] = process.argv.slice(2);
if (!code) {
  console.error("Uso: node scripts/perf/card-read.mjs http://localhost:3001 /tmp/cookie.txt 45 <código> 4");
  process.exit(1);
}
const cookie = readFileSync(cookieFile, "utf8").trim();
const name = cookie.split("=")[0];
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
);
const context = await browser.newContext({ baseURL: base, locale: "pt-BR" });
await context.addCookies([{ name, value: cookie.slice(name.length + 1), url: base }]);
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(cpu) });

const heading = `Comanda ${number.padStart(3, "0")} · conta aberta`;
const times = [];
for (let i = 0; i < 12; i++) {
  await page.goto("/caixa");
  const reader = page.getByLabel("Ler comanda");
  await reader.fill(`${base}/c/${code}`);
  const start = performance.now();
  await reader.press("Enter");
  await page.getByRole("heading", { level: 1, name: heading }).waitFor({ timeout: 10_000 });
  if (i >= 2) times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
const median = (times[4] + times[5]) / 2;
console.log(
  `Ler comanda ${number} (CPU ${cpu}x): mediana ${median.toFixed(0)} ms (mín. ${times[0].toFixed(0)}, máx. ${times.at(-1).toFixed(0)})`,
);
await browser.close();
