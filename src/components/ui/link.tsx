"use client";

import type * as React from "react";
import NextLink from "next/link";
import { refuseOfflineNavigation } from "./offline-navigation";

/**
 * Link do sistema: o `next/link` sem pré-carga. As telas da equipe se atualizam sozinhas
 * (`AutoRefresh`) e cada `router.refresh()` apaga a pré-carga; com ela ligada, cada link visível
 * pedia a página de novo (teste de carga de 2026-11-29: 13 chamadas a cada 5 s por tela, em vez de
 * 1). As páginas são dinâmicas e sem `loading.tsx`, então a pré-carga não acelerava o clique. O
 * retorno do clique é o ícone do menu girando (spec 020, US3).
 * Use `prefetch` só onde medir que ajuda.
 *
 * Sem internet, o clique não troca de tela e avisa (`OfflineNavigationNotice`), em vez de o Next
 * carregar a página pelo navegador e mostrar a página de erro dele (validação da 020, A6.1). O
 * `onClick` de quem usa o link (fechar o menu) só roda quando a tela vai mesmo trocar.
 */
export function Link({ prefetch = false, onClick, ...props }: React.ComponentProps<typeof NextLink>) {
  return (
    <NextLink
      prefetch={prefetch}
      onClick={(e) => {
        if (refuseOfflineNavigation(e)) return;
        onClick?.(e);
      }}
      {...props}
    />
  );
}
