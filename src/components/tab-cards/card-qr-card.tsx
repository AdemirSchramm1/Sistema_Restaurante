import { formatCardNumber } from "@/domain/ordering/tab-card";

/**
 * Cartão da comanda para imprimir (spec 021, US2-4), no padrão do cartão da mesa: QR code, "Comanda
 * 045" e o nome do restaurante. O SVG é gerado no servidor a partir do endereço `/c/{código}`.
 */
export function CardQrCard({
  restaurantName,
  card,
}: {
  restaurantName: string;
  card: { number: number; label: string; svg: string };
}) {
  return (
    <figure className="qr-card grid justify-items-center gap-2 rounded-lg border border-border p-4 text-center">
      <div
        role="img"
        aria-label={`QR code da ${card.label}`}
        className="w-40 [&_svg]:h-auto [&_svg]:w-full"
        dangerouslySetInnerHTML={{ __html: card.svg }}
      />
      <figcaption className="grid gap-0.5">
        <strong className="text-2xl tabular-nums">{card.label}</strong>
        <span className="text-sm text-muted-foreground">{restaurantName}</span>
      </figcaption>
      <a
        href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(card.svg)}`}
        download={`comanda-${formatCardNumber(card.number)}.svg`}
        aria-label={`Baixar imagem da ${card.label}`}
        className="no-print inline-flex min-h-11 items-center text-sm text-primary-soft-foreground underline underline-offset-4"
      >
        Baixar imagem
      </a>
    </figure>
  );
}
