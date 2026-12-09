import { tab, browser, db, q, sleep, cookie, base } from "./common.mjs";
const TAB3 = "01a252d5-3c42-743b-919d-94c807a10ac2", PUDIM = "01a252d0-839e-772a-90b9-25c4e66c1f37", BACON = "01a252d0-725f-711c-8b20-d01309af1e61";
const screens = { cozinha: "", garcom: "", lancar: "", caixa: "", conta: `&id=${TAB3}` };
const stamps = async () => Object.fromEntries(await Promise.all(Object.entries(screens).map(async ([s, x]) => [s, (await (await fetch(`${base}/api/tela/carimbo?tela=${s}${x}`, { headers: { cookie } })).json()).stamp])));
const A = await tab();
async function check(label, act) {
  const b = await stamps();
  let note = "";
  try { note = (await act()) ?? ""; } catch (e) { note = "ERRO: " + e.message.split("\n")[0]; }
  await sleep(300);
  const a = await stamps();
  console.log(label.padEnd(48), Object.keys(screens).map((s) => `${s}:${a[s] === b[s] ? "igual" : "MUDOU"}`).join(" "), note);
}
await check("I1 renomear produto (Pudim de leite)", async () => {
  await A.goto(`/estoque/produtos/${PUDIM}`);
  const f = A.getByRole("form", { name: "Cadastro do produto" });
  await f.getByLabel("Nome do produto").fill("Pudim da vovó");
  await f.getByRole("button", { name: "Salvar alterações" }).click();
  await A.waitForFunction(() => document.querySelector("h1")?.textContent.includes("vovó"), null, { timeout: 10000 });
});
await check("I2 mudar a receita (quantidade, versão nova)", async () => {
  await A.reload();
  const f = A.getByRole("form", { name: "Cadastro do produto" });
  await f.getByLabel("Quanto vai (linha 4)").fill("35");
  await f.getByRole("button", { name: "Salvar alterações" }).click();
  await A.waitForFunction(() => document.body.innerText.includes("versão 2"), null, { timeout: 10000 }).catch(() => {});
  return JSON.stringify(await q("select version, (select max(number) from recipe_versions v where v.recipe_id=r.id) from recipes r where id=$1", [PUDIM]));
});
await check("I3 inativar item (Bacon) do adicional Bacon extra", async () => {
  await A.goto(`/estoque/itens/${BACON}`);
  await A.getByRole("button", { name: "Inativar" }).first().click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: /Inativar/ }).first().click();
  await sleep(1500);
  return "banco: " + JSON.stringify(await q("select active, version from items where id=$1", [BACON])) + " " + JSON.stringify((await A.getByRole("alert").allInnerTexts()).filter(Boolean));
});
await check("I4 parar de receber pedidos pelo QR", async () => {
  await A.goto("/pedidos/mesas");
  await A.getByRole("button", { name: "Parar de receber pedidos" }).click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: /Parar/ }).first().click();
  await A.getByRole("button", { name: /Voltar a receber|Receber pedidos/ }).first().waitFor({ timeout: 10000 });
});
await check("I5 voltar a receber pelo QR", async () => {
  await A.getByRole("button", { name: /Voltar a receber|Receber pedidos/ }).first().click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button").first().click();
  await A.getByRole("button", { name: "Parar de receber pedidos" }).waitFor({ timeout: 10000 });
});
await check("I6 sangria (turno aberto)", async () => {
  await A.goto("/caixa");
  const bar = A.getByRole("region", { name: "Situação do caixa" });
  await bar.getByRole("button", { name: "Sangria" }).click();
  const e = bar.getByRole("form", { name: "Registrar sangria" });
  await e.getByLabel("Valor (R$)").fill("5,00"); await e.getByRole("radio", { name: "Cofre" }).check();
  await e.getByRole("button", { name: "Registrar sangria" }).click();
  await e.getByRole("link", { name: "Imprimir comprovante" }).waitFor();
});
await check("I7 trocar logo do cardápio (só no cardápio do cliente)", async () => { return "pulado: nenhuma tela com carimbo mostra o logo"; });
await browser.close(); await db.end();
