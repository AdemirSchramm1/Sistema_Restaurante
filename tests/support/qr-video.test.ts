import { describe, expect, it } from "vitest";
import jsQR from "jsqr";
import { qrVideo } from "./qr-video";

/** Primeiro quadro do vídeo em RGBA, a partir do plano Y (cinza). */
function firstFrame(video: Buffer) {
  const header = video.subarray(0, video.indexOf(0x0a)).toString("ascii");
  const width = Number(/ W(\d+)/.exec(header)?.[1]);
  const height = Number(/ H(\d+)/.exec(header)?.[1]);
  const start = video.indexOf("FRAME\n") + "FRAME\n".length;
  const luma = video.subarray(start, start + width * height);
  const rgba = new Uint8ClampedArray(width * height * 4);
  luma.forEach((y, i) => rgba.set([y, y, y, 255], i * 4));
  return { header, width, height, rgba };
}

describe("vídeo da câmera falsa com um QR code (spec 021)", () => {
  it("tem o cabeçalho Y4M 4:2:0 e quadros do tamanho certo", () => {
    const video = qrVideo("https://localhost:3000/c/abc", { width: 320, height: 240, frames: 3 });
    const { header, width, height } = firstFrame(video);

    expect(header).toBe("YUV4MPEG2 W320 H240 F15:1 Ip A1:1 C420jpeg");
    const frame = "FRAME\n".length + width * height * 1.5;
    expect(video.length).toBe(header.length + 1 + 3 * frame);
  });

  it("o primeiro quadro tem o QR code do texto", () => {
    const text = `https://localhost:3000/c/${"Ab3_-".repeat(8)}xyz`;
    const { width, height, rgba } = firstFrame(qrVideo(text));

    expect(jsQR(rgba, width, height)?.data).toBe(text);
  });
});
