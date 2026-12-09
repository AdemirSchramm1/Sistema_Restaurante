import { tab, browser, db, q, sleep, observe } from "./common.mjs";
const TAB3 = "01a252d5-3c42-743b-919d-94c807a10ac2";
const A = await tab("/caixa/fechar");
async function closeCash() {
  await A.goto("/caixa/fechar");
  const count = A.getByLabel("Dinheiro contado na gaveta (R$)");
  if (await count.count()) { await count.fill("200,00"); await A.getByRole("button", { name: "Confirmar contagem" }).click(); }
  await A.getByRole("form", { name: "Fechar o caixa" }).getByRole("button", { name: "Fechar caixa" }).click();
  await A.waitForFunction(async () => true);
  for (let i = 0; i < 100 && (await q("select 1 from cash_sessions where status='OPEN'")).length; i++) await sleep(100);
}
const blocked = () => document.body.innerText.includes("Abra o caixa antes de receber.");
const payButtonState = (p) => p.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Lançar pagamento"); return b ? (b.disabled || b.getAttribute("aria-disabled") === "true" ? "desligado" : "ligado") : "sem botão"; });
if ((await q("select 1 from cash_sessions where status='OPEN'")).length) await closeCash();
const B = await tab(`/caixa/${TAB3}`);
console.log("conta, caixa fechado: aviso?", await B.evaluate(blocked), "| botão:", await payButtonState(B));
await sleep(15000);
// 2a. Abrir o turno no Caixa (aba A); a conta (aba B) deve liberar o pagamento.
await A.goto("/caixa");
const bar = A.getByRole("region", { name: "Situação do caixa" });
await bar.getByRole("button", { name: "Abrir caixa" }).click();
await bar.getByRole("form", { name: "Abrir o caixa" }).getByRole("button", { name: "Abrir caixa" }).click();
await bar.getByRole("link", { name: "Fechar caixa" }).waitFor();
let t0 = Date.now();
console.log("== 2a abrir o turno");
await observe(B, t0, () => !document.body.innerText.includes("Abra o caixa antes de receber."), null, "conta libera");
console.log("botão:", await payButtonState(B));
await sleep(5000);
// 2b. Fechar o turno; a conta volta a bloquear.
await closeCash();
t0 = Date.now();
console.log("== 2b fechar o turno");
await observe(B, t0, blocked, null, "conta bloqueia");
console.log("botão:", await payButtonState(B));
// 2c. Sangria com o turno aberto não deve mudar o carimbo da conta (por desenho).
await sleep(3000);
await A.goto("/caixa");
await bar.getByRole("button", { name: "Abrir caixa" }).click();
await bar.getByRole("form", { name: "Abrir o caixa" }).getByRole("button", { name: "Abrir caixa" }).click();
await bar.getByRole("link", { name: "Fechar caixa" }).waitFor();
await B.waitForFunction(() => !document.body.innerText.includes("Abra o caixa antes de receber."), null, { timeout: 30000 });
await sleep(12000);
const before = B.ev.filter((e) => e.k === "carimbo").at(-1).v;
await bar.getByRole("button", { name: "Sangria" }).click();
const entry = bar.getByRole("form", { name: "Registrar sangria" });
await entry.getByLabel("Valor (R$)").fill("10,00");
await entry.getByRole("radio", { name: "Cofre" }).check();
await entry.getByRole("button", { name: "Registrar sangria" }).click();
await sleep(12000);
const after = B.ev.filter((e) => e.k === "carimbo").at(-1).v;
console.log("== 2c sangria: carimbo da conta mudou?", before !== after);
await browser.close(); await db.end();
