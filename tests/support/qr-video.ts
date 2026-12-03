import QRCode from "qrcode";

type VideoSize = { width?: number; height?: number; frames?: number };

/** O QR code de `text` em cinza (0 preto, 255 branco) no meio de um fundo branco, linha a linha. */
function qrLuma(text: string, width: number, height: number): Buffer {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  const modules = size + 8; // 4 módulos de margem branca de cada lado
  const scale = Math.floor((Math.min(width, height) * 0.8) / modules);
  const left = Math.floor((width - size * scale) / 2);
  const top = Math.floor((height - size * scale) / 2);

  const luma = Buffer.alloc(width * height, 255);
  for (let row = 0; row < size; row++)
    for (let col = 0; col < size; col++)
      if (data[row * size + col])
        for (let y = 0; y < scale; y++)
          luma.fill(
            0,
            (top + row * scale + y) * width + left + col * scale,
            (top + row * scale + y) * width + left + (col + 1) * scale,
          );
  return luma;
}

/**
 * Vídeo Y4M (YUV 4:2:0) com o QR code de um texto no meio de um fundo branco, para a câmera falsa do
 * Chromium (`--use-file-for-fake-video-capture`, spec 021). Sem ffmpeg: o Y4M é um cabeçalho de
 * texto e, para cada quadro, a linha `FRAME` e os planos Y, U e V em bytes. U e V ficam em 128
 * (sem cor); o QR code fica só no plano Y, preto (0) no branco (255).
 */
export function qrVideo(text: string, { width = 640, height = 480, frames = 2 }: VideoSize = {}): Buffer {
  const luma = qrLuma(text, width, height);
  const chroma = Buffer.alloc((width / 2) * (height / 2) * 2, 128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), luma, chroma]);
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F15:1 Ip A1:1 C420jpeg\n`);
  return Buffer.concat([header, ...Array.from({ length: frames }, () => frame)]);
}

/** Um quadro da câmera em RGBA (o que o canvas devolve), com o QR code de `text`. */
export function qrFrame(text: string, { width = 320, height = 240 }: VideoSize = {}) {
  const luma = qrLuma(text, width, height);
  const data = new Uint8ClampedArray(width * height * 4);
  luma.forEach((y, i) => data.set([y, y, y, 255], i * 4));
  return { data, width, height };
}
