import { tab, browser, db, q, sleep } from "./common.mjs";
const M3 = "01a252d0-8e8d-764d-98eb-f0f1fd3fdbbb", BACON = "01a252d0-725f-711c-8b20-d01309af1e61";
const A = await tab();
async function setBacon(active) {
  await A.goto(`/estoque/itens/${BACON}`);
  await A.getByRole("button", { name: active ? /Reativar/ : "Inativar" }).first().click(); await sleep(300);
  const d = A.getByRole("dialog"); if (await d.count()) await d.getByRole("button", { name: active ? /Reativar/ : /Inativar/ }).first().click();
  for (let i = 0; i < 50 && (await q("select active from items where id=$1", [BACON]))[0].active !== active; i++) await sleep(100);
}
if (!(await q("select active from items where id=$1", [BACON]))[0].active) await setBacon(true);
const B = await tab(`/pedidos/lancar/${M3}`);
const has = async () => { await B.getByRole("button", { name: "Ver X-Burger da casa" }).click(); await sleep(400); const n = await B.getByRole("button", { name: "Mais Bacon extra" }).count(); await B.getByRole("button", { name: "Voltar ao cardápio" }).click(); await sleep(300); return n; };
console.log("antes (bacon ativo):", await has());
await sleep(15000);
await setBacon(false);
const t0 = Date.now();
for (let i = 0; i < 9; i++) { await sleep(10000 - 700); console.log(((Date.now() - t0) / 1000).toFixed(0), "s: Mais Bacon extra na tela?", await has(), "| telas inteiras:", B.ev.filter((e) => e.k === "POST" && e.t > t0).map((e) => ((e.t - t0) / 1000).toFixed(1)).join(",")); }
await setBacon(true);
await browser.close(); await db.end();
