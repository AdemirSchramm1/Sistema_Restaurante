import { chromium } from "@playwright/test"; import { readFileSync } from "node:fs";
const B = "http://localhost:3000"; const ck = readFileSync("/tmp/val/A-MANAGER.cookie", "utf8").trim(); const n = ck.split("=")[0];
const video = process.argv[2];
const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...(video ? [`--use-file-for-fake-video-capture=${video}`] : [])] });
for (const rate of [1, 4, 6]) {
  const ctx = await b.newContext({ baseURL: B, locale: "pt-BR", viewport: { width: 1280, height: 800 } });
  await ctx.addCookies([{ name: n, value: ck.slice(n.length + 1), url: B }]);
  await ctx.addInitScript(() => {
    window.__frames = []; window.__events = [];
    const g = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { const t0 = performance.now(); queueMicrotask(() => window.__frames.push(performance.now() - t0)); return g.apply(this, a); };
    new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__events.push([e.name, Math.round(e.duration), e.interactionId]))).observe({ type: "event", durationThreshold: 16, buffered: true });
  });
  const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
  await p.goto("/caixa"); await p.waitForLoadState("networkidle");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const interact = async () => { const f = p.getByLabel("Ler comanda"); for (let i = 0; i < 5; i++) { await f.click(); await f.pressSequentially("12", { delay: 80 }); await f.fill(""); await p.waitForTimeout(120); } };
  await interact(); const closed = await p.evaluate(() => window.__events.filter((e) => e[2] > 0).map((e) => e[1]));
  await p.evaluate(() => (window.__events = []));
  await p.getByRole("button", { name: "Câmera" }).click(); await p.waitForTimeout(1500);
  const bd = await p.evaluate(() => "BarcodeDetector" in window);
  await p.evaluate(() => (window.__frames = [])); await p.waitForTimeout(4000);
  await interact();
  const r = await p.evaluate(() => ({ f: window.__frames, ev: window.__events.filter((e) => e[2] > 0).map((e) => e[1]) }));
  const s = r.f.slice().sort((a, b) => a - b); const q = (x) => s[Math.min(s.length - 1, Math.floor(s.length * x))]?.toFixed(1);
  const mx = (a) => (a.length ? Math.max(...a) : "<16");
  console.log(`CPU ${rate}x: BarcodeDetector=${bd} | quadros ${s.length} · mediana ${q(0.5)} ms · p90 ${q(0.9)} · máx ${s.at(-1)?.toFixed(1)} ms | INP (pior interação) câmera fechada ${mx(closed)} ms, aberta ${mx(r.ev)} ms (${r.ev.length} acima de 16 ms)`);
  await ctx.close();
}
await b.close();
