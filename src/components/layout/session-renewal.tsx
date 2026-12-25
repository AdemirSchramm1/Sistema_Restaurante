"use client";

import { useEffect } from "react";

export const SESSION_RENEWAL_URL = "/api/auth/get-session";

/**
 * Renova a sessão da equipe onde o cookie pode ser gravado. A renderização das telas lê a sessão sem
 * renovar (`currentSession`), porque ali o Next não grava cookie: o banco ganhava mais 7 dias e o
 * cookie ficava com a data do login. Esta chamada passa pela rota do Better Auth, que renova uma vez
 * por dia (no máximo um `update sessions`) e devolve o cookie novo. Uma vez por carregamento da tela:
 * o casco não se monta de novo nas navegações pelo menu. Sem internet, não faz nada.
 */
export function SessionRenewal() {
  useEffect(() => {
    // A resposta é lida até o fim: sem isso a requisição não termina para o navegador.
    fetch(SESSION_RENEWAL_URL, { cache: "no-store", credentials: "same-origin" })
      .then((r) => r.arrayBuffer())
      .catch(() => {});
  }, []);
  return null;
}
