/**
 * Avisos do fechamento do caixa com contas abertas. Num arquivo só deles, usado só pelo resultado do
 * fechamento: em `format.ts`, que as telas do caixa importam, o aviso da comanda ia para o JavaScript
 * do Caixa também no modo Conta por mesa (validação da 021, B8.1).
 */

/** Aviso do fechamento com mesas ainda abertas (US4-5). */
export const openTabsText = (n: number) =>
  n === 1
    ? "1 mesa ainda tem conta aberta. Os pagamentos dela vão entrar no próximo turno."
    : `${n} mesas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno.`;

/** O aviso do fechamento no modo Comanda (spec 021, US4-6). */
export const openCardsText = (n: number) =>
  n === 1
    ? "1 comanda ainda tem conta aberta. Os pagamentos dela vão entrar no próximo turno."
    : `${n} comandas ainda têm conta aberta. Os pagamentos delas vão entrar no próximo turno.`;
