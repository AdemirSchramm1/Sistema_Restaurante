"use client";

import dynamic from "next/dynamic";

/**
 * O Caixa da comanda (`CardDesk`) num arquivo à parte (validação da 021, achado 6). A página só o
 * desenha no modo Comanda, e só então o navegador baixa o código dele (o campo Ler comanda, o leitor
 * USB e a lista das comandas): no modo Conta por mesa o Caixa fica sem esse peso. Continua desenhado
 * no servidor, e o Next já manda o arquivo junto com a página, sem esperar a hidratação.
 */
export const LazyCardDesk = dynamic(() => import("./card-desk").then((m) => m.CardDesk));
