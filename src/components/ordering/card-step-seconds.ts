/**
 * Sem leitura por este tempo, a etapa da comanda fecha e volta para onde estava; o mesmo vale para a
 * pergunta e para os pedidos mostrados (spec 021, US5-4). Fica à parte da etapa, que só chega no
 * modo Comanda (validação da 021, B8.1).
 */
export const CARD_STEP_SECONDS = 60;
