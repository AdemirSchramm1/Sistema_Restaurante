import { tab, browser, db, sleep } from "./common.mjs";
const p = await tab();
for (const id of process.argv.slice(2)) {
  await p.goto(`/pedidos/lancar/${id}`);
  await p.getByRole("button", { name: "Adicionar Pudim de leite" }).click();
  await p.getByRole("button", { name: /^Carrinho/ }).click();
  await sleep(500);
  const dump = async () => console.log((await p.locator("body").ariaSnapshot()).split("\n").filter(l=>/button|dialog|status|alert/.test(l)).slice(-12).join("\n"));
  const send = p.getByRole("button", { name: "Enviar pedido" });
  if (await send.count()) { await send.click(); await sleep(400); }
  const confirm = p.getByRole("dialog", { name: /^Conferir/ }).getByRole("button", { name: "Confirmar" });
  if (await confirm.count()) await confirm.click();
  await sleep(1500);
  console.log(await p.getByRole("status").allInnerTexts());
}
await browser.close(); await db.end();
