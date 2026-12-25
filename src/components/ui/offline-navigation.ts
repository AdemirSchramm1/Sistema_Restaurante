import type * as React from "react";

/**
 * Clique num link recusado por falta de internet. Num arquivo só dele (regra 13 de
 * `docs/sistema/04-desempenho.md`): o `Link` vai para toda tela e não pode levar o aviso junto.
 */
export const OFFLINE_NAVIGATION_EVENT = "ordermenu:offline-navigation";

/**
 * Recusa o clique que o Next trataria (botão principal, sem tecla, na mesma aba) quando o
 * navegador sabe que está sem rede (`navigator.onLine` falso). Sem isso, o Next tenta buscar a tela,
 * a busca falha e ele carrega o endereço pelo navegador, que mostra a página de erro dele
 * (validação da 020, A6.1). Abrir em outra aba fica com o navegador.
 */
export function refuseOfflineNavigation(e: React.MouseEvent<HTMLAnchorElement>): boolean {
  if (navigator.onLine) return false;
  if (e.defaultPrevented || e.button !== 0) return false;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const target = e.currentTarget.getAttribute("target");
  if ((target && target !== "_self") || e.currentTarget.hasAttribute("download")) return false;
  e.preventDefault();
  window.dispatchEvent(new Event(OFFLINE_NAVIGATION_EVENT));
  return true;
}
