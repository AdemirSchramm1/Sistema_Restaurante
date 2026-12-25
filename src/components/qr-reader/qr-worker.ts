/**
 * O Web Worker que roda o jsQR fora da thread principal (validação da 021, B3.2). Ele e o jsQR só
 * são baixados quando a câmera abre num navegador sem BarcodeDetector (Safari e iPad):
 * `decode-frame.ts` cria o worker com `new Worker(new URL(...))`, que o empacotador separa num
 * arquivo próprio.
 */
import jsQR from "jsqr";
import { answer, type QrRequest } from "./qr-answer";

addEventListener("message", (event: MessageEvent<QrRequest>) => {
  postMessage(answer(jsQR, event.data));
});
