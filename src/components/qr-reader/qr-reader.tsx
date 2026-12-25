"use client";

import { useEffect, useRef, useState } from "react";
import { loadDecoder as browserDecoder, type Decoder } from "./decode-frame";

/** O porquê de a câmera não abrir, pelo nome do erro do navegador (research R7). */
const WHY: Record<string, string> = {
  NotAllowedError: "a permissão foi negada",
  SecurityError: "a permissão foi negada",
  NotFoundError: "o aparelho não tem câmera",
  OverconstrainedError: "o aparelho não tem câmera",
  NotReadableError: "ela está em uso por outro aplicativo",
  // Sem https o navegador nem oferece a câmera (`navigator.mediaDevices` some).
  INSECURE: "o endereço precisa ser https",
};

/** O quadro lido tem no máximo esta largura: o QR code do cartão é grande e lido de perto. */
const MAX_WIDTH = 640;
/** Tempo entre um quadro e o próximo. */
const EVERY_MS = 150;
/**
 * Quadros seguidos com erro do decodificador (3 s) até desistir: um erro solto não para a leitura,
 * mas erro em todo quadro é um decodificador que não funciona neste aparelho.
 */
const MAX_ERRORS = 20;

export type QrReaderProps = {
  /** `environment`: câmera traseira (garçom, caixa); `user`: frontal (tablet). */
  facingMode: "environment" | "user";
  /** Recebe o texto lido, uma vez; a câmera já parou. */
  onRead: (text: string) => void;
  /** Nome do vídeo para o leitor de tela. */
  label: string;
  /** A alternativa do canal quando a câmera não funciona: "Digite o número da comanda." */
  fallback: string;
  /** Mensagem curta, sem o porquê (tablet do cliente). */
  brief?: boolean;
  /** Quem decodifica o quadro; os testes trocam. */
  loadDecoder?: () => Promise<Decoder>;
};

/**
 * Leitor de QR code pela câmera (spec 021, R7): pede a câmera, lê um quadro a cada 150 ms e entrega o
 * primeiro texto lido. Para a câmera ao ler, ao sair da tela e quando a aba some (e liga de novo
 * quando ela volta).
 */
export function QrReader({
  facingMode,
  onRead,
  label,
  fallback,
  brief = false,
  loadDecoder = browserDecoder,
}: QrReaderProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const readRef = useRef(onRead);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    readRef.current = onRead;
  });

  useEffect(() => {
    const canvas = document.createElement("canvas");
    let stream: MediaStream | null = null;
    let decoder: Decoder | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wanted = true; // na tela e sem leitura ainda
    let running = false; // câmera ligada (ou ligando)
    let errors = 0; // quadros seguidos com erro do decodificador

    const stop = () => {
      running = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    /** Fim da leitura (lida, desistência ou saída da tela): para a câmera e solta o worker. */
    const finish = () => {
      wanted = false;
      stop();
      decoder?.close?.();
    };

    const tick = async () => {
      const video = videoRef.current!;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        let text: string | null = null;
        try {
          const scale = Math.min(1, MAX_WIDTH / video.videoWidth);
          canvas.width = Math.round(video.videoWidth * scale);
          canvas.height = Math.round(video.videoHeight * scale);
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          text = await decoder!(ctx.getImageData(0, 0, canvas.width, canvas.height));
          errors = 0;
        } catch {
          // Erro num quadro (validação da 021, achado 10): segue para o próximo.
          errors++;
        }
        if (!running) return;
        if (text) {
          finish();
          readRef.current(text);
          return;
        }
        if (errors >= MAX_ERRORS) {
          finish();
          setFailure("DECODER");
          return;
        }
      }
      timer = setTimeout(tick, EVERY_MS);
    };

    const start = async () => {
      if (!wanted || running) return;
      if (!navigator.mediaDevices?.getUserMedia) return setFailure("INSECURE");
      running = true;
      try {
        const [media, decode] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode } }, audio: false }),
          decoder ?? loadDecoder(),
        ]);
        decoder = decode;
        // Saiu da tela enquanto a câmera ligava: o decodificador que chegou não vai ser usado.
        if (!wanted) decode.close?.();
        // Saiu da tela ou a aba sumiu enquanto a câmera ligava.
        if (!running) return media.getTracks().forEach((t) => t.stop());
        stream = media;
        const video = videoRef.current!;
        video.srcObject = media;
        await video.play().catch(() => undefined);
        void tick();
      } catch (e) {
        running = false;
        setFailure(String((e as { name?: unknown }).name));
      }
    };

    const onVisibility = () => (document.visibilityState === "hidden" ? stop() : void start());
    document.addEventListener("visibilitychange", onVisibility);
    void start();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      finish();
    };
  }, [facingMode, loadDecoder]);

  if (failure) {
    const why = brief ? undefined : WHY[failure];
    const message = why ? `Não foi possível usar a câmera: ${why}.` : "Não foi possível usar a câmera.";
    return (
      <p role="alert" className="text-sm font-medium">
        {`${message} ${fallback}`}
      </p>
    );
  }
  return (
    <video
      ref={videoRef}
      aria-label={label}
      muted
      playsInline
      className="aspect-video w-full max-w-md rounded-lg bg-muted object-cover"
    />
  );
}
