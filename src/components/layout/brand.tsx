import { useId } from "react";
import { cn } from "@/lib/utils";

export const PRODUCT_NAME = "OrderMenu";

/**
 * Símbolo OrderMenu (spec 021, manual de marca v1): o cloche (tampa de prato) diz que é restaurante;
 * a comanda embaixo diz que é pedido. Desenhado só com `currentColor`; o reflexo da tampa e as
 * linhas da comanda são vazados por máscara, então a mesma peça serve na versão principal
 * (`text-primary`), na negativa (branco sobre o vermelho) e no fundo escuro. É enfeite.
 */
export function BrandMark({ className }: { className?: string }) {
  const mask = `marca-${useId().replace(/:/g, "")}`;
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={cn("size-9 shrink-0 text-primary", className)}>
      <mask id={mask}>
        <rect width="64" height="64" fill="white" />
        <path
          d="M17 29.5a16 16 0 0 1 6.5-9.5"
          fill="none"
          stroke="black"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <rect x="35.5" y="46" width="9" height="2.6" rx="1.3" fill="black" />
        <rect x="35.5" y="50.8" width="5.5" height="2.6" rx="1.3" fill="black" />
      </mask>
      <g fill="currentColor" mask={`url(#${mask})`}>
        <circle cx="32" cy="10.5" r="4" />
        <path d="M10 35a22 22 0 0 1 44 0z" />
        <rect x="5" y="35" width="54" height="5.5" rx="2.75" />
        <path d="M33 42h15v17l-2.5-2-2.5 2-2.5-2-2.5 2-2.5-2-2.5 2z" />
      </g>
    </svg>
  );
}

/** Logo horizontal: símbolo e o nome em Space Grotesk Bold, com "Menu" na cor da marca. */
export function BrandLogo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span role="img" aria-label={PRODUCT_NAME} className={cn("inline-flex items-center gap-2", className)}>
      <BrandMark className={cn("size-8", markClassName)} />
      <span aria-hidden="true" className="font-display text-xl font-bold leading-none tracking-tight">
        Order<span className="text-primary">Menu</span>
      </span>
    </span>
  );
}

/** Marca do casco e das telas de entrada: a logo e, quando houver, o restaurante embaixo. */
export function Brand({ restaurant, className }: { restaurant?: string | null; className?: string }) {
  return (
    <div className={cn("grid min-w-0 gap-1", className)}>
      <BrandLogo />
      {restaurant && <p className="truncate text-xs font-medium text-muted-foreground">{restaurant}</p>}
    </div>
  );
}
