"use client";

import { lazy, Suspense } from "react";
import type { QrReaderProps } from "./qr-reader";

const QrReader = lazy(() => import("./qr-reader").then((m) => ({ default: m.QrReader })));

/**
 * O leitor de QR code chega só quando a etapa da leitura abre (`import()`, research R7): o JavaScript
 * das telas não cresce para quem não lê comanda.
 */
export function LazyQrReader(props: QrReaderProps) {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-sm text-muted-foreground">
          Abrindo a câmera…
        </p>
      }
    >
      <QrReader {...props} />
    </Suspense>
  );
}
