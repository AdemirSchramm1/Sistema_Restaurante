import type * as React from "react";
import NextLink from "next/link";

/**
 * Link do sistema: o `next/link` sem pré-carga. As telas da equipe se atualizam sozinhas
 * (`AutoRefresh`) e cada `router.refresh()` apaga a pré-carga; com ela ligada, cada link visível
 * pedia a página de novo (teste de carga de 2026-11-29: 13 chamadas a cada 5 s por tela, em vez de
 * 1). As páginas são dinâmicas: a pré-carga traria no máximo o esqueleto do `loading.tsx`, que já
 * chega logo no começo da resposta. O retorno do clique é o ícone do menu girando (spec 020, US3).
 * Use `prefetch` só onde medir que ajuda.
 */
export function Link({ prefetch = false, ...props }: React.ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={prefetch} {...props} />;
}
