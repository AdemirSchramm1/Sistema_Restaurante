/**
 * Pedido de atualização da tela, ouvido pela `AutoRefresh` (o toque sem resposta prendeu a fila;
 * validação do PR #62). Num arquivo só dele porque o empacotador não corta um arquivo por export:
 * vindo de `optimistic-step.tsx`, os passos da cozinha e do garçom iam junto para toda tela que se
 * atualiza sozinha, como o Caixa e o Lançar pedido (validação da 021, B8.1).
 */
export const SCREEN_STALE_EVENT = "ordermenu:tela-desatualizada";
