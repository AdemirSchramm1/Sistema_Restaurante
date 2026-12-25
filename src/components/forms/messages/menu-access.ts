import type { ErrorCode } from "@/domain/shared/result";

/**
 * O tablet da mesa sem poder pedir (specs 016 e 021): a checagem do tablet diz o estado (mesa
 * inativa, pedidos pausados, sem comandas, tablet desligado, link trocado) e a tela cobre o cardápio
 * com o motivo, sem esperar outra resposta do servidor.
 */
export const MENU_ACCESS_MESSAGES = {
  TABLE_INACTIVE: "Esta mesa não está recebendo pedidos. Chame um garçom.",
  ORDERING_PAUSED: "O restaurante não está recebendo pedidos agora. Chame um garçom.",
  TABLET_LINK_INVALID: "Link inválido. Chame um garçom.",
  TABLET_RELEASED: "Este tablet foi desligado. Peça ao gerente.",
  NO_CARDS_CUSTOMER: "O restaurante ainda não tem comandas e não está recebendo pedidos. Chame o gerente.",
} as const satisfies Partial<Record<ErrorCode, string>>;
