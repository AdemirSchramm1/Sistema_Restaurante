import { tab, browser, db, q, sleep, observe } from "./common.mjs";
const M3 = "01a252d0-8e8d-764d-98eb-f0f1fd3fdbbb", PUDIM = "01a252d0-839e-772a-90b9-25c4e66c1f37";
const A = await tab(`/estoque/produtos/${PUDIM}`), B = await tab(`/pedidos/lancar/${M3}`);
const item = () => [...document.querySelectorAll("li")].find((li) => li.innerText.includes("Pudim de leite"))?.innerText.replace(/\s+/g, " ") ?? "(não está no cardápio)";
console.log("B antes:", await B.evaluate(item));
await sleep(15000);
async function step(label, act, cond, arg) {
  await act();
  const t0 = Date.now();
  console.log("==", label, "| banco:", JSON.stringify(await q("select active, sale_price, sold_out_on, version from recipes where id=$1", [PUDIM])));
  await observe(B, t0, cond, arg, "lancar/mesa");
  console.log("B depois:", await B.evaluate(item));
  await sleep(4000);
}
const dump = async () => console.log("A botões:", JSON.stringify(await A.locator("main > div, main").first().getByRole("button").allInnerTexts()).slice(0, 200));
await step("4a esgotar", async () => {
  await A.getByRole("button", { name: "Esgotado hoje" }).click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button").first().click();
  for (let i = 0; i < 50 && !(await q("select sold_out_on from recipes where id=$1", [PUDIM]))[0].sold_out_on; i++) await sleep(100);
}, () => [...document.querySelectorAll("li")].find((li) => li.innerText.includes("Pudim de leite"))?.innerText.includes("sgotado"));
await dump();
await step("4b voltar a ter", async () => {
  await A.reload();
  const b = A.getByRole("button", { name: /Esgotado|Voltou|Tem de novo|Disponível/ }).first();
  console.log("A clica:", await b.innerText()); await b.click(); await sleep(300);
  for (let i = 0; i < 50 && (await q("select sold_out_on from recipes where id=$1", [PUDIM]))[0].sold_out_on; i++) await sleep(100);
}, () => !([...document.querySelectorAll("li")].find((li) => li.innerText.includes("Pudim de leite"))?.innerText.includes("sgotado")));
await step("4c preço 16,90 -> 17,40", async () => {
  await A.reload();
  await A.getByLabel("Vendo por (R$)").fill("17,40");
  await A.getByRole("button", { name: "Salvar preço" }).click();
  await A.getByText("Preço salvo.").waitFor();
}, (t) => document.body.innerText.includes(t), "R$ 17,40");
await step("4d inativar (esconder)", async () => {
  await A.reload();
  await A.getByRole("button", { name: "Inativar" }).click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) { console.log("confirmação:", (await d.innerText()).replace(/\n/g, " ").slice(0, 150)); await d.getByRole("button", { name: /Inativar/ }).click(); }
  for (let i = 0; i < 50 && (await q("select active from recipes where id=$1", [PUDIM]))[0].active; i++) await sleep(100);
}, () => !document.body.innerText.includes("Pudim de leite"));
await step("4e reativar (mostrar)", async () => {
  await A.reload();
  await A.getByRole("button", { name: /Reativar|Ativar/ }).first().click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: /ativar/i }).first().click();
  for (let i = 0; i < 50 && !(await q("select active from recipes where id=$1", [PUDIM]))[0].active; i++) await sleep(100);
}, () => document.body.innerText.includes("Pudim de leite"));
await step("4f preço volta 16,90", async () => {
  await A.reload();
  await A.getByLabel("Vendo por (R$)").fill("16,90");
  await A.getByRole("button", { name: "Salvar preço" }).click();
  await A.getByText("Preço salvo.").waitFor();
}, (t) => [...document.querySelectorAll("li")].find((li) => li.innerText.includes("Pudim de leite"))?.innerText.includes(t), "R$ 16,90");
await browser.close(); await db.end();
