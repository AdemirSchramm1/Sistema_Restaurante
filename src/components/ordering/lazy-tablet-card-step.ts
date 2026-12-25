import { onDemand } from "@/components/ui/on-demand";

/**
 * A leitura da comanda pelo tablet (spec 021, US5) só existe no modo Comanda: fica fora do
 * JavaScript do tablet e chega quando o carrinho ganha o primeiro item ou quando a etapa abre
 * (validação da 021, B8.1).
 */
export const TabletCardStep = onDemand(() => import("./tablet-card-step").then((m) => m.TabletCardStep));
