"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Esconde o que o casco das telas mostra na tela `path` e nas de dentro dela (validação da 021,
 * B8.1). O casco não se desenha de novo a cada navegação, então não sabe em que tela está: o
 * conteúdo vem pronto do servidor, fora do JavaScript, e o navegador só decide onde ele some.
 */
export function HiddenOn({ path, children }: { path: string; children: ReactNode }) {
  return usePathname().startsWith(path) ? null : children;
}
