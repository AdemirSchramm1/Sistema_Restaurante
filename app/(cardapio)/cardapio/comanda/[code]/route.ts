import type { NextRequest } from "next/server";
import { serverDeps } from "@/infra/server";
import { MENU_ACCESS_COOKIE, cardScanResponse } from "@/actions/_qr-scan";
import { clientIp } from "@/actions/_client-ip";

export const dynamic = "force-dynamic";

/** Leitura do QR code da comanda (spec 021, US6): abre o acesso de 20 minutos e manda para o cardápio. */
export async function GET(req: NextRequest, ctx: RouteContext<"/cardapio/comanda/[code]">) {
  const { code } = await ctx.params;
  return cardScanResponse(serverDeps(), {
    code,
    cookie: req.cookies.get(MENU_ACCESS_COOKIE)?.value ?? null,
    ip: clientIp(req.headers),
    userAgent: req.headers.get("user-agent"),
    secure: req.nextUrl.protocol === "https:",
  });
}
