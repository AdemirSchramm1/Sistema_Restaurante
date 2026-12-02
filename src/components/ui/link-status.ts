"use client";

/**
 * Navegação do `Link` em volta no ar (spec 020, US3): só funciona dentro de um `Link` de
 * `./link`. Fica num arquivo de cliente à parte porque o `link.tsx` também roda em Server
 * Components, e o hook não pode ser importado lá.
 */
export { useLinkStatus } from "next/link";
