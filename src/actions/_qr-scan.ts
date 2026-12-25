import type { Deps } from "@/application/ports";
import { openCardAccess, openMenuAccess } from "@/application/ordering/menu-access";
import { MENU_ACCESS_MINUTES } from "@/domain/ordering/menu-access";
import { messageFor } from "@/components/forms/error-messages";

/** Cookie do acesso ao cardápio (research R2). Só vale nas páginas do cardápio. */
export const MENU_ACCESS_COOKIE = "menu_access";

export const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Página mínima com a mensagem para o cliente (sem menu, sem nada do restaurante). */
export function messagePage(message: string, status: number, headers: Record<string, string> = {}): Response {
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cardápio</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center"><main><p style="font-size:1.25rem;max-width:28rem">${escape(message)}</p></main></body></html>`;
  return new Response(html, {
    status,
    headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", ...headers },
  });
}

/**
 * Leitura acima do limite (spec 028, US2-2): 429 com `Retry-After` e a mensagem de quanto esperar.
 * `code` é `SCAN_LIMIT` (celular) ou `TABLET_LINK_LIMIT` (tablet).
 */
export function limitPage(code: "SCAN_LIMIT" | "TABLET_LINK_LIMIT", retryAfterSeconds: number): Response {
  return messagePage(messageFor({ code, details: { retryAfterSeconds } }), 429, {
    "Retry-After": String(retryAfterSeconds),
  });
}

/** `GET /m/{token}`: lê o QR code, abre o acesso de 20 minutos e manda para o cardápio. */
export async function qrScanResponse(
  deps: Deps,
  req: {
    token: string;
    cookie: string | null;
    ip: string | null;
    userAgent: string | null;
    /** A página chegou por HTTPS. Sem HTTPS (localhost), um cookie `Secure` é descartado pelo Safari. */
    secure: boolean;
  },
): Promise<Response> {
  const r = await openMenuAccess(deps, {
    qrToken: req.token,
    previousCookie: req.cookie,
    origin: { ip: req.ip, userAgent: req.userAgent },
  });
  if (!r.ok) {
    if (r.error.code === "SCAN_LIMIT")
      return limitPage("SCAN_LIMIT", Number(r.error.details?.retryAfterSeconds));
    if (r.error.code === "NOT_FOUND") return messagePage("QR code inválido. Chame um garçom.", 404);
    return messagePage(messageFor(r.error), 200);
  }
  return toMenu(r.value.cookie, req.secure);
}

/**
 * `GET /c/{código}`, que passa por `/cardapio/comanda/{código}` (spec 021, US6; research R8): lê o QR
 * code da comanda, abre o acesso de 20 minutos e manda para o cardápio dela. Código desconhecido ou
 * trocado: 404, como o QR code da mesa.
 */
export async function cardScanResponse(
  deps: Deps,
  req: { code: string; cookie: string | null; ip: string | null; userAgent: string | null; secure: boolean },
): Promise<Response> {
  const r = await openCardAccess(deps, {
    code: req.code,
    previousCookie: req.cookie,
    origin: { ip: req.ip, userAgent: req.userAgent },
  });
  if (!r.ok) {
    if (r.error.code === "SCAN_LIMIT")
      return limitPage("SCAN_LIMIT", Number(r.error.details?.retryAfterSeconds));
    return messagePage(messageFor(r.error), r.error.code === "CARD_QR_INVALID" ? 404 : 200);
  }
  return toMenu(r.value.cookie, req.secure);
}

/** O cookie do acesso (só vale em `/cardapio`) e o cardápio. */
function toMenu(token: string, secure: boolean): Response {
  const cookie = [
    `${MENU_ACCESS_COOKIE}=${token}`,
    "Path=/cardapio",
    `Max-Age=${MENU_ACCESS_MINUTES * 60}`,
    "HttpOnly",
    ...(secure ? ["Secure"] : []),
    "SameSite=Lax",
  ].join("; ");
  return new Response(null, {
    status: 303,
    headers: { ...NO_STORE, Location: "/cardapio", "Set-Cookie": cookie },
  });
}
