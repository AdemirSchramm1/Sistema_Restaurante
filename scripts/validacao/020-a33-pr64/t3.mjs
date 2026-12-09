import { tab, browser, db, q, sleep, observe } from "./common.mjs";
const TAB3 = "01a252d5-3c42-743b-919d-94c807a10ac2";
const A = await tab("/caixa"), B = await tab("/caixa"), C = await tab(`/caixa/${TAB3}`);
const formState = (p) => p.evaluate(() => {
  const f = document.querySelector('form[aria-label="Taxa de serviço do restaurante"]');
  return { taxa: f.querySelector("#service-rate").value, versao: f.querySelector('input[name="version"]')?.value };
});
console.log("antes: banco", JSON.stringify(await q("select service_charge_rate, version from restaurants")), "B:", JSON.stringify(await formState(B)));
const contaAntes = await C.locator("main").innerText();
await sleep(15000);
await A.getByText("Taxa de serviço do restaurante").click();
const fa = A.getByRole("form", { name: "Taxa de serviço do restaurante" });
await fa.getByLabel("Taxa de serviço (%)").fill("12");
await fa.getByRole("button", { name: "Salvar taxa" }).click();
await fa.getByText("Taxa salva.").waitFor();
const t0 = Date.now();
console.log("== 3 taxa 10 -> 12. banco:", JSON.stringify(await q("select service_charge_rate, version from restaurants")));
const v = (await q("select version from restaurants"))[0].version;
const [rb] = await Promise.all([
  observe(B, t0, (v) => document.querySelector('form[aria-label="Taxa de serviço do restaurante"] input[name="version"]')?.value === String(v), v, "caixa: versão nova no formulário"),
  observe(C, t0, () => false, null, "conta (carimbo; nada na tela depende da taxa do restaurante)").catch(() => {}),
]);
console.log("B depois:", JSON.stringify(await formState(B)));
console.log("conta: texto igual ao de antes?", (await C.locator("main").innerText()).replace(/há \d+ min/g, "") === contaAntes.replace(/há \d+ min/g, ""));
// B salva outra taxa com o formulário atualizado: aceita ou "mudou em outra tela"?
await B.getByText("Taxa de serviço do restaurante").click();
const fb = B.getByRole("form", { name: "Taxa de serviço do restaurante" });
await fb.getByLabel("Taxa de serviço (%)").fill("10");
await fb.getByRole("button", { name: "Salvar taxa" }).click();
await sleep(2000);
console.log("B salvou 10:", JSON.stringify(await fb.innerText()).slice(0, 300), "banco:", JSON.stringify(await q("select service_charge_rate, version from restaurants")));
await browser.close(); await db.end();
