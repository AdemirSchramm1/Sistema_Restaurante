import { tab, browser, db, q, sleep, observe } from "./common.mjs";
const M3 = "01a252d0-8e8d-764d-98eb-f0f1fd3fdbbb", TAB3 = "01a252d5-3c42-743b-919d-94c807a10ac2", PUDIM = "01a252d0-839e-772a-90b9-25c4e66c1f37", BACON = "01a252d0-725f-711c-8b20-d01309af1e61";
const A = await tab();
// Bacon volta a ficar ativo (preparação).
await A.goto(`/estoque/itens/${BACON}`);
const re = A.getByRole("button", { name: /Reativar/ }).first();
if (await re.count()) { await re.click(); await sleep(300); const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: /Reativar/ }).first().click(); await sleep(1500); }
console.log("bacon:", JSON.stringify(await q("select active from items where id=$1", [BACON])));
const obs = { cozinha: await tab("/pedidos/cozinha"), garcom: await tab("/pedidos/garcom"), conta: await tab(`/caixa/${TAB3}`), mesaPedidos: await tab(`/pedidos/lancar/${M3}?aba=pedidos`) };
const B = await tab(`/pedidos/lancar/${M3}`);
await B.getByRole("button", { name: "Ver X-Burger da casa" }).click(); await sleep(500);
console.log("B mostra Mais Bacon extra?", await B.getByRole("button", { name: "Mais Bacon extra" }).count());
await sleep(15000);
// I1: renomear o produto que está nos pedidos abertos.
await A.goto(`/estoque/produtos/${PUDIM}`);
const f = A.getByRole("form", { name: "Cadastro do produto" });
await f.getByLabel("Nome do produto").fill("Pudim da vovó");
await f.getByRole("button", { name: "Salvar alterações" }).click();
await A.waitForFunction(() => document.querySelector("h1")?.textContent.includes("vovó"), null, { timeout: 10000 });
let t0 = Date.now();
console.log("== I1 renomear produto Pudim de leite -> Pudim da vovó");
const p1 = Promise.all(Object.entries(obs).map(([n, p]) => observe(p, t0, (t) => document.body.innerText.includes(t), "Pudim da vovó", n)));
// I3: inativar o Bacon (o adicional Bacon extra sai do cardápio do Lançar).
await sleep(2000);
await A.goto(`/estoque/itens/${BACON}`);
await A.getByRole("button", { name: "Inativar" }).first().click(); await sleep(300);
const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: /Inativar/ }).first().click();
for (let i = 0; i < 50 && (await q("select active from items where id=$1", [BACON]))[0].active; i++) await sleep(100);
const t1 = Date.now();
console.log("== I3 inativar item Bacon");
// Na janela velha, o garçom tenta mandar um X-Burger com Bacon extra.
await B.getByRole("button", { name: "Mais Bacon extra" }).click();
const region = B.getByRole("region", { name: "X-Burger da casa" });
if (await region.count()) await region.getByRole("button", { name: "Adicionar ao pedido" }).click();
await B.getByRole("button", { name: /^Carrinho/ }).click(); await sleep(300);
await B.getByRole("button", { name: "Enviar pedido" }).click(); await sleep(400);
await B.getByRole("dialog", { name: /^Conferir/ }).getByRole("button", { name: "Confirmar" }).click(); await sleep(2000);
console.log("envio na tela velha:", JSON.stringify([...(await B.getByRole("alert").allInnerTexts()), ...(await B.getByRole("status").allInnerTexts())].filter(Boolean)).slice(0, 400));
const p3 = observe(B, t1, () => !document.body.innerText.includes("Bacon extra"), null, "lancar/mesa: Bacon extra some");
await Promise.all([p1, p3]);
await browser.close(); await db.end();
