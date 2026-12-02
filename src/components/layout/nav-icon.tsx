"use client";

import { useLinkStatus } from "@/components/ui/link-status";
import { LoaderCircle, type LucideIcon } from "lucide-react";

/**
 * Ícone do item do menu. Do clique até a página nova chegar, vira o indicador de carregando (spec
 * 020, US3): o retorno aparece no toque, sem esperar o servidor. Fica dentro do `Link`, que é quem
 * sabe que a navegação está no ar.
 */
export function NavIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  const { pending } = useLinkStatus();
  if (pending)
    return (
      <LoaderCircle
        aria-hidden="true"
        data-pending=""
        className="size-4 shrink-0 animate-spin text-sidebar-primary motion-reduce:animate-none"
      />
    );
  return <Icon aria-hidden="true" className={className} />;
}
