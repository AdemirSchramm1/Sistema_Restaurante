// Conferência do teste de carga (scripts/perf/carga.mjs): compara o que os aparelhos viram confirmado
// com o que ficou no banco e com o que o app diz no relatório do turno. Funções puras, sem banco e sem
// navegador, testadas em tests/support/carga-conferencia.test.ts. Dinheiro em centavos inteiros
// (BigInt), nunca em número de ponto flutuante.

/**
 * Centavos de um valor em reais: "28.00" (banco e resposta do servidor), "1234.5", "R$ 1.234,56" ou
 * "30,80" (tela).
 * @param {string} text
 * @returns {bigint}
 */
export function cents(text) {
  let s = String(text)
    .replace(/R\$\s*/, "")
    .replace(/\s/g, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) throw new Error(`valor em reais inválido: ${text}`);
  const value = BigInt(m[2]) * 100n + BigInt((m[3] ?? "0").padEnd(2, "0"));
  return m[1] ? -value : value;
}

/** @param {bigint} c */
export const brl = (c) => {
  const abs = c < 0n ? -c : c;
  return `${c < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
};

/** @template T @param {T[]} list @param {(t: T) => string | number} key */
function groupBy(list, key) {
  /** @type {Map<string | number, T[]>} */
  const out = new Map();
  for (const item of list) {
    const k = key(item);
    out.set(k, [...(out.get(k) ?? []), item]);
  }
  return out;
}

/**
 * @typedef {{ who: string, channel: string, number: number, total: string, card: number | null, table: string | null }} Confirmed
 * @typedef {{ number: number, total: string, status: string, tabId: string | null, card: number | null, table: string | null }} DbOrder
 * @typedef {{ id: string, status: string, card: number | null, table: string | null, subtotal: string | null, total: string | null, cashSessionId: string | null }} DbTab
 * @typedef {{
 *   mode: "mesa" | "comanda",
 *   confirmed: Confirmed[],
 *   orders: DbOrder[],
 *   tabs: DbTab[],
 *   seenInKitchen: Set<number>,
 *   duplicateOpenTabsSeen: string[],
 *   turn: { id: string, received: string } | null,
 * }} Input
 */

/**
 * Tudo o que tem de dar zero (ou igual) no fim da carga. `problemas` lista cada conferência que
 * falhou, em português, para o relatório e para a saída do processo.
 * @param {Input} input
 */
export function audit({ mode, confirmed, orders, tabs, seenInKitchen, duplicateOpenTabsSeen, turn }) {
  const byNumber = groupBy(orders, (o) => o.number);
  const confirmedByNumber = groupBy(confirmed, (c) => c.number);

  const lost = confirmed.filter((c) => !byNumber.has(c.number)).map((c) => c.number);
  const repeatedInDb = [...byNumber].filter(([, l]) => l.length > 1).map(([n]) => Number(n));
  const repeatedConfirmations = [...confirmedByNumber]
    .filter(([, l]) => l.length > 1)
    .map(([n]) => Number(n));
  const notConfirmed = orders.filter((o) => !confirmedByNumber.has(o.number)).map((o) => o.number);
  const wrongTotal = confirmed
    .filter((c) => {
      const o = byNumber.get(c.number)?.[0];
      return o && cents(o.total) !== cents(c.total);
    })
    .map((c) => c.number);
  // O pedido foi para a comanda ou a mesa que o aparelho escolheu.
  const wrongOwner = confirmed
    .filter((c) => {
      const o = byNumber.get(c.number)?.[0];
      if (!o) return false;
      if (mode === "comanda") return o.card !== c.card || (c.table !== null && o.table !== c.table);
      return o.table !== c.table;
    })
    .map((c) => c.number);
  const notInKitchen = confirmed.filter((c) => !seenInKitchen.has(c.number)).map((c) => c.number);
  const withoutTab = orders.filter((o) => !o.tabId).map((o) => o.number);

  // Nenhuma conta fecha durante os pedidos: cada comanda (ou mesa) tem de ter uma conta só.
  const owner = (/** @type {DbOrder} */ o) => (mode === "comanda" ? `Comanda ${o.card}` : `Mesa ${o.table}`);
  const splitOwners = [...groupBy(orders, owner)]
    .filter(([, l]) => new Set(l.map((o) => o.tabId)).size > 1)
    .map(([k]) => String(k));

  const tabsOfRun = new Set(orders.map((o) => o.tabId));
  const runTabs = tabs.filter((t) => tabsOfRun.has(t.id));
  const stillOpen = runTabs.filter((t) => t.status !== "CLOSED").map((t) => t.id);
  const ordersByTab = groupBy(
    orders.filter((o) => o.status !== "CANCELLED"),
    (o) => o.tabId ?? "",
  );
  const wrongSubtotal = runTabs
    .filter((t) => t.status === "CLOSED")
    .filter((t) => {
      const sum = (ordersByTab.get(t.id) ?? []).reduce((a, o) => a + cents(o.total), 0n);
      return cents(t.subtotal ?? "0") !== sum;
    })
    .map((t) => t.id);
  const outsideTurn = turn
    ? runTabs.filter((t) => t.status === "CLOSED" && t.cashSessionId !== turn.id).map((t) => t.id)
    : [];
  const closedSum = runTabs
    .filter((t) => t.status === "CLOSED")
    .reduce((a, t) => a + cents(t.total ?? "0"), 0n);
  const turnReceived = turn ? cents(turn.received) : null;

  /** @type {string[]} */
  const problems = [];
  const check = (/** @type {unknown[]} */ list, /** @type {string} */ text) => {
    if (list.length) problems.push(`${text}: ${list.slice(0, 20).join(", ")}${list.length > 20 ? "…" : ""}`);
  };
  if (!confirmed.length) problems.push("nenhum pedido confirmado");
  check(lost, "pedidos confirmados que não estão no banco");
  check(repeatedInDb, "números repetidos no banco");
  check(repeatedConfirmations, "o mesmo pedido confirmado duas vezes");
  check(notConfirmed, "pedidos no banco sem confirmação no aparelho");
  check(wrongTotal, "total diferente do confirmado");
  check(wrongOwner, mode === "comanda" ? "pedido em outra comanda ou mesa" : "pedido em outra mesa");
  check(notInKitchen, "pedidos que não apareceram na cozinha");
  check(withoutTab, "pedidos sem conta");
  check(splitOwners, mode === "comanda" ? "comanda com duas contas" : "mesa com duas contas");
  check(duplicateOpenTabsSeen, "duas contas abertas ao mesmo tempo");
  check(stillOpen, "contas que não fecharam");
  check(wrongSubtotal, "conta com subtotal diferente da soma dos pedidos");
  check(outsideTurn, "conta fechada fora do turno");
  if (!turn) problems.push("turno do caixa não fechou");
  else if (turnReceived !== closedSum)
    problems.push(
      `total do turno (R$ ${brl(turnReceived ?? 0n)}) diferente da soma das contas fechadas (R$ ${brl(closedSum)})`,
    );

  return {
    pedidosConfirmados: confirmed.length,
    pedidosNoBanco: orders.length,
    perdidos: lost,
    repetidosNoBanco: repeatedInDb,
    confirmacoesRepetidas: repeatedConfirmations,
    noBancoSemConfirmacao: notConfirmed,
    totalDiferente: wrongTotal,
    donoErrado: wrongOwner,
    naoApareceramNaCozinha: notInKitchen,
    contas: runTabs.length,
    contasDivididas: splitOwners,
    contasAbertasDuplicadasVistas: duplicateOpenTabsSeen,
    contasNaoFechadas: stillOpen.length,
    somaDasContasFechadas: brl(closedSum),
    totalDoTurno: turnReceived === null ? null : brl(turnReceived),
    problemas: problems,
  };
}

/**
 * Percentil por posição (o valor da lista ordenada no ponto p), em milissegundos inteiros.
 * @param {number[]} values
 * @param {number} p
 */
export function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}
