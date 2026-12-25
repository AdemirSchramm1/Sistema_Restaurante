"use client";

import { onDemand } from "@/components/ui/on-demand";

/**
 * O Ler comanda do Caixa (spec 021, US4) só no modo Comanda (validação da 021, B8.1). A página escolhe
 * no servidor entre a lista das mesas e a da comanda, mas todo componente de cliente que ela importa
 * vai para o navegador nos dois modos; daqui, o da comanda só baixa quando a página o desenha. O
 * servidor manda a tela pronta, com o campo; o arquivo dele chega quando o navegador liga a tela.
 */
export const LazyCardDesk = onDemand(() => import("./card-desk").then((m) => m.CardDesk));
