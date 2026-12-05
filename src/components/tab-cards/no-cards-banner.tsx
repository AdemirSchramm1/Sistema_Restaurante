"use client";

import { usePathname } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

const CARDS_PATH = "/pedidos/comandas";

/**
 * Aviso no topo das telas do gerente quando o restaurante está no modo Comanda e ainda não criou
 * nenhuma comanda (revisão da 021): o restaurante novo nasce assim, e sem comanda nenhum pedido
 * entra. Na tela Comandas não aparece: ela já mostra "Nenhuma comanda ainda." e o formulário.
 */
export function NoCardsBanner() {
  if (usePathname().startsWith(CARDS_PATH)) return null;
  return (
    <Alert tone="warning" className="mb-4">
      O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra. Crie as
      comandas ou troque para Conta por mesa.{" "}
      <TextLink className="inline-flex min-h-11 min-w-11 items-center" href={CARDS_PATH}>
        Ir para Comandas
      </TextLink>
    </Alert>
  );
}
