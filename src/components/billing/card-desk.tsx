"use client";

import { useState } from "react";
import { CardScanField, type OpenCardFn } from "./card-scan-field";
import { OpenTabs, type OpenTabCard } from "./open-tabs";

/**
 * Caixa no modo Comanda (spec 021, US4-1 e US4-4): o campo Ler comanda em cima e as comandas com
 * conta aberta embaixo. O número digitado mostra só aquela comanda, pelo número inteiro como na tela
 * Comandas: "45" não mostra a 145 (a conta de mesa reaberta só aparece na lista inteira).
 */
export function CardDesk({
  tabs,
  serverNow,
  open,
}: {
  tabs: OpenTabCard[];
  serverNow: string;
  open: OpenCardFn;
}) {
  const [search, setSearch] = useState<number | null>(null);
  const shown = search === null ? tabs : tabs.filter((t) => t.card?.number === search);
  return (
    <div className="grid gap-4">
      <CardScanField open={open} onSearch={setSearch} />
      {tabs.length > 0 && shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{`Nenhuma comanda aberta com o número ${search}.`}</p>
      ) : (
        <OpenTabs tabs={shown} serverNow={serverNow} cards />
      )}
    </div>
  );
}
