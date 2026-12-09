import { tab, browser, db, q, sleep, observe, has, hasNot } from "./common.mjs";
const M3 = "01a252d0-8e8d-764d-98eb-f0f1fd3fdbbb", TAB3 = "01a252d5-3c42-743b-919d-94c807a10ac2";
// Pedido 2 (Mesa 4) pronto, para o garçom ter o que mostrar.
const k = await tab("/pedidos/cozinha");
const t2 = k.getByRole("article", { name: "Pedido 2, Mesa 4" });
await t2.getByRole("button", { name: "Começar preparo" }).click(); await sleep(1500);
await k.getByRole("article", { name: "Pedido 2, Mesa 4" }).getByRole("button", { name: "Pronto" }).click(); await sleep(1500);
await k.context().close();
const A = await tab("/pedidos/mesas");
const obs = {
  lancar: await tab("/pedidos/lancar"), caixa: await tab("/caixa"), conta: await tab(`/caixa/${TAB3}`),
  mesa: await tab(`/pedidos/lancar/${M3}`), cozinha: await tab("/pedidos/cozinha"), garcom: await tab("/pedidos/garcom"),
};
console.log("visibilidade:", JSON.stringify(Object.fromEntries(await Promise.all(Object.entries(obs).map(async ([n, p]) => [n, await p.evaluate(() => document.visibilityState)])))));
await sleep(15000); // passa a 1ª atualização inteira de cada aba
// 1a. Renomear a Mesa 3 (tem conta aberta, pedido 1 na cozinha).
let f = A.getByRole("form", { name: "Renomear a mesa 3" });
await f.getByRole("textbox").fill("Varanda");
await f.getByRole("button", { name: "Renomear" }).click();
await A.getByRole("form", { name: "Renomear a mesa Varanda" }).waitFor();
let t0 = Date.now();
console.log("== 1a renomear Mesa 3 -> Varanda");
await Promise.all(["lancar", "caixa", "conta", "mesa", "cozinha"].map((n) => observe(obs[n], t0, has, "Varanda", n)));
// 1b. Renomear a Mesa 4 (pedido pronto): o garçom.
await sleep(3000);
f = A.getByRole("form", { name: "Renomear a mesa 4" });
await f.getByRole("textbox").fill("Terraço");
await f.getByRole("button", { name: "Renomear" }).click();
await A.getByRole("form", { name: "Renomear a mesa Terraço" }).waitFor();
t0 = Date.now();
console.log("== 1b renomear Mesa 4 -> Terraço");
await Promise.all(["garcom", "lancar", "caixa"].map((n) => observe(obs[n], t0, has, "Terraço", n)));
// 1c. Inativar a Mesa 5 (sem conta): some do Lançar pedido. Antes, dá um nome único a ela.
f = A.getByRole("form", { name: "Renomear a mesa 5" });
await f.getByRole("textbox").fill("Quintal");
await f.getByRole("button", { name: "Renomear" }).click();
await obs.lancar.waitForFunction(has, "Quintal", { timeout: 90000 });
await sleep(3000);
await A.getByRole("form", { name: "Inativar a mesa Quintal" }).getByRole("button").click();
await sleep(300);
const dlg = A.getByRole("dialog"); if (await dlg.count()) { console.log("confirmação:", (await dlg.innerText()).replace(/\n/g, " ")); await dlg.getByRole("button").filter({ hasText: /Inativar/ }).click(); }
await A.waitForFunction(() => !document.querySelector('form[aria-label="Inativar a mesa Quintal"]'), null, { timeout: 15000 }).catch(() => console.log("form ainda lá"));
console.log("banco:", JSON.stringify(await q("select name, active, version from dining_tables where name = 'Quintal'")));
t0 = Date.now();
console.log("== 1c inativar Mesa Quintal (sem conta)");
await observe(obs.lancar, t0, hasNot, "Quintal", "lancar");
// 1d. Inativar a Terraço (com conta aberta): o app deixa?
await sleep(3000);
await A.reload();
await A.getByRole("form", { name: "Inativar a mesa Terraço" }).getByRole("button").click();
await sleep(300);
const dlg2 = A.getByRole("dialog"); if (await dlg2.count()) { console.log("confirmação:", (await dlg2.innerText()).replace(/\n/g, " ")); await dlg2.getByRole("button").filter({ hasText: /Inativar/ }).click(); }
await sleep(1500);
console.log("resposta:", JSON.stringify(await A.getByRole("alert").allInnerTexts()), JSON.stringify(await A.getByRole("status").allInnerTexts()));
console.log("banco:", JSON.stringify(await q("select name, active, version from dining_tables where name = 'Terraço'")));
const row = (await q("select active from dining_tables where name='Terraço'"))[0];
if (!row.active) {
  t0 = Date.now();
  console.log("== 1d inativar Terraço (com conta)");
  await Promise.all([
    observe(obs.lancar, t0, hasNot, "Terraço", "lancar (some?)"),
    observe(obs.caixa, t0, () => document.body.innerText.includes("Terraço"), null, "caixa (continua mostrando a conta)"),
  ]);
}
await browser.close(); await db.end();
