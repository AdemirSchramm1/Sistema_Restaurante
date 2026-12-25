"use client";

import { useState, type ReactNode } from "react";
import { CardScanField, type OpenCardFn } from "./card-scan-field";
import { OPEN_TABS_GRID } from "./open-tabs-grid";

/** Uma conta da lista, com o cartão já desenhado no servidor (`OpenTabLink`) e o número da comanda. */
export type DeskTab = { id: string; cardNumber: number | null; link: ReactNode };

/**
 * Caixa no modo Comanda (spec 021, US4-1 e US4-4): o campo Ler comanda em cima e as comandas com
 * conta aberta embaixo. O número digitado mostra só aquela comanda, pelo número inteiro como na tela
 * Comandas: "45" não mostra a 145 (a conta de mesa reaberta só aparece na lista inteira). Os cartões
 * e a lista vazia (`empty`) vêm desenhados do servidor: daqui, só a escolha de quais mostrar
 * (validação da 021, B8.1).
 */
export function CardDesk({ tabs, empty, open }: { tabs: DeskTab[]; empty: ReactNode; open: OpenCardFn }) {
  const [search, setSearch] = useState<number | null>(null);
  const shown = search === null ? tabs : tabs.filter((t) => t.cardNumber === search);
  return (
    <div className="grid gap-4">
      <CardScanField open={open} onSearch={setSearch} />
      {!tabs.length ? (
        empty
      ) : shown.length ? (
        <ul className={OPEN_TABS_GRID}>
          {shown.map((t) => (
            <li key={t.id}>{t.link}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{`Nenhuma comanda aberta com o número ${search}.`}</p>
      )}
    </div>
  );
}
