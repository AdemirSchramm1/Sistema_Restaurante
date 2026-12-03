"use client";

import { Button, type ButtonProps } from "@/components/ui/button";

/** Imprimir a página; `size="lg"` nas folhas que a pessoa também abre no celular ou no tablet. */
export function PrintButton({ size }: { size?: ButtonProps["size"] }) {
  return (
    <Button type="button" size={size} onClick={() => window.print()}>
      Imprimir
    </Button>
  );
}
