"use server";

import { refresh } from "next/cache";

/**
 * Atualiza a tela aberta (research R4) pela resposta de uma Server Action, não pelo
 * `router.refresh()`: quando a rede falha, o `router.refresh()` desiste e recarrega a página pelo
 * navegador, que mostra a página de erro dele e perde o que só existia na tela (o carrinho do
 * celular). A Server Action só falha, e a tela continua como estava (validação de 2026-11-29,
 * item 6). Não lê nada: a página que volta confere a sessão ou o cookie da mesa como sempre.
 */
export async function refreshScreenAction(): Promise<void> {
  refresh();
}
