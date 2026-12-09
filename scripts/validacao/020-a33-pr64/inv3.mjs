import { tab, browser, db, q, sleep, observe } from "./common.mjs";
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
await B.getByRole("button", { name: "Ver X-Burger da casa" }).click(); await sleep(500);
const btn = () => [...document.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === "Mais Bacon extra");
console.log("antes: botão Mais Bacon extra?", await B.evaluate(btn));
await sleep(15000);
await setBacon(false);
let t0 = Date.now();
console.log("== I3 inativar item Bacon");
await observe(B, t0, () => ![...document.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === "Mais Bacon extra"), null, "lancar/mesa: Bacon extra some");
await sleep(5000);
await setBacon(true);
t0 = Date.now();
console.log("== I3b reativar item Bacon");
await observe(B, t0, btn, null, "lancar/mesa: Bacon extra volta");
await browser.close(); await db.end();
