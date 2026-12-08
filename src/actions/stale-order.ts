import type { ActionState } from "./_session";

/**
 * Trava otimista dos passos do pedido (cozinha, garçom, Pedidos da mesa): a versão velha vira um
 * aviso que diz o que houve quando o servidor conta a situação atual (validação do PR #62, A4.1.3);
 * sem ela, "Este pedido mudou em outra tela.".
 */
export function staleOrderState(state: ActionState): ActionState {
  if (!state || state.ok || state.error.code !== "STALE_RECORD") return state;
  const status = state.error.details?.status;
  const message =
    status === "CANCELLED"
      ? "Este pedido foi cancelado em outra tela."
      : status === "DELIVERED"
        ? "Este pedido já foi entregue em outra tela."
        : "Este pedido mudou em outra tela.";
  return { ...state, error: { ...state.error, message } };
}
