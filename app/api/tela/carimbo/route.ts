import type { NextRequest } from "next/server";
import { currentContext } from "@/actions/_session";
import { serverDeps } from "@/infra/server";
import { isStampedScreen, screenStamp } from "@/application/screen-stamp";

export const dynamic = "force-dynamic";

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * "Mudou algo?" da atualização automática (spec 020, US4): `?tela=cozinha` (ou `conta&id=…`)
 * devolve o carimbo da tela. Sem sessão, sem permissão ou conta que não existe: a tela se atualiza
 * inteira, e a página mostra o que for (entrar de novo, sem acesso, conta não encontrada).
 */
export async function GET(req: NextRequest) {
  const tela = req.nextUrl.searchParams.get("tela") ?? "";
  if (!isStampedScreen(tela)) return json({ error: "NOT_FOUND" }, 404);
  const ctx = await currentContext();
  if (!ctx) return json({ error: "UNAUTHENTICATED" }, 401);
  const r = await screenStamp(serverDeps(), ctx, tela, req.nextUrl.searchParams.get("id") ?? undefined);
  if (!r.ok) return json({ error: r.error.code }, r.error.code === "FORBIDDEN" ? 403 : 404);
  return json({ stamp: r.value });
}
