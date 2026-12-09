"use client";

import { usePathname } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";

const CARDS_PATH = "/pedidos/comandas";
const REASON = "O restaurante está no modo Comanda e ainda não tem comandas: sem elas, nenhum pedido entra.";

/**
 * Aviso no topo das telas quando o restaurante está no modo Comanda e ainda não criou nenhuma
 * comanda (revisão da 021): o restaurante novo nasce assim, e sem comanda nenhum pedido entra. O
 * gerente cria as comandas ou troca o modo, pelo link; na tela Comandas não aparece, porque ela já
 * mostra "Nenhuma comanda ainda." e o formulário. Caixa e garçom (validação B1.6) veem o mesmo
 * motivo, sem o link, e chamam o gerente.
 */
export function NoCardsBanner({ canManage }: { canManage: boolean }) {
  const path = usePathname();
  if (!canManage)
    return (
      <Alert tone="warning" className="mb-4">
        {REASON} Chame o gerente para criar as comandas.
      </Alert>
    );
  if (path.startsWith(CARDS_PATH)) return null;
  return (
    <Alert tone="warning" className="mb-4">
      {REASON} Crie as comandas ou troque para Conta por mesa.{" "}
      <TextLink className="inline-flex min-h-11 min-w-11 items-center" href={CARDS_PATH}>
        Ir para Comandas
      </TextLink>
    </Alert>
  );
}
