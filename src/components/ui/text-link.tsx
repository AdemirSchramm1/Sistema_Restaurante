import type * as React from "react";
import { Link } from "@/components/ui/link";
import { cn } from "@/lib/utils";

/**
 * Link de texto do padrão (spec 012), com sublinhado. Texto vermelho pequeno usa o vermelho escuro
 * do manual OrderMenu (spec 021): o vermelho da marca não passa 4,5:1 sobre os fundos suaves.
 */
export function TextLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "font-medium text-primary-soft-foreground underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary",
        className,
      )}
      {...props}
    />
  );
}
