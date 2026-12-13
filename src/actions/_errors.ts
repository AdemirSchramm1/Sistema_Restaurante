import type { Deps, ErrorKind, ErrorReporter } from "@/application/ports";
import { errorRestaurant } from "@/application/monitoring/error-scope";
import { cleanReport, describeError } from "@/application/monitoring/report";
import { reportClientError } from "@/application/monitoring/client-error";
import { CLIENT_ERROR_MAX_BYTES } from "@/application/monitoring/client-error-input";
import { scrubText } from "@/domain/monitoring/scrub";
import type { Auth } from "@/infra/auth/auth";
import { MENU_ACCESS_COOKIE } from "./_qr-scan";
import { MENU_TABLET_COOKIE } from "./_tablet";

/**
 * Monitoramento de erros do lado do Next (spec 027): o `onRequestError` de `instrumentation.ts` e a
 * rota `/api/erros`. Nada aqui pode derrubar a tela: toda falha do aviso só vai para o log.
 */

/** Para onde vai o erro e como achar o restaurante (trocados nos testes). */
export type ErrorPorts = {
  reporter: ErrorReporter;
  restaurant: (headers: Headers) => Promise<string | null>;
};

/** Prazo para achar o restaurante do erro: banco fora do ar não segura o aviso (R3). */
export const SCOPE_TIMEOUT_MS = 1500;

/** O valor da promessa, ou `null` se ela falhar ou passar do prazo. */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

/** Cabeçalhos do `onRequestError` (objeto simples) como `Headers`. */
export function headersFrom(record: Record<string, string | string[] | undefined>): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(record)) {
    if (v === undefined) continue;
    for (const one of Array.isArray(v) ? v : [v]) h.append(k, one);
  }
  return h;
}

function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

/**
 * Restaurante do erro pelos cookies (R3): a sessão da equipe (sem renovar a sessão nem gravar cookie)
 * ou o cookie do cardápio (tablet ou celular).
 */
export async function restaurantFromHeaders(deps: Deps & { betterAuth: Auth }, headers: Headers) {
  const session = await deps.betterAuth.api
    .getSession({ headers, query: { disableRefresh: true } })
    .catch(() => null);
  const cookie = headers.get("cookie");
  return errorRestaurant(deps, {
    userId: session?.user.id ?? null,
    menuCookies: {
      qr: cookieValue(cookie, MENU_ACCESS_COOKIE),
      tablet: cookieValue(cookie, MENU_TABLET_COOKIE),
    },
  });
}

const logFailure = (e: unknown) =>
  console.error("[monitoramento] não foi possível avisar o erro:", scrubText(describeError(e).message));

/** `onRequestError` do Next 16: ação, rota, tela renderizada no servidor ou proxy (US1). */
export async function reportRequestError(
  err: unknown,
  request: { path: string; headers: Record<string, string | string[] | undefined> },
  context: { routeType: Exclude<ErrorKind, "browser">; routePath: string },
  ports: ErrorPorts,
): Promise<void> {
  try {
    const restaurantId = await withTimeout(ports.restaurant(headersFrom(request.headers)), SCOPE_TIMEOUT_MS);
    await ports.reporter.report(
      cleanReport({
        kind: context.routeType,
        screen: context.routePath || request.path,
        restaurantId,
        ...describeError(err),
      }),
    );
  } catch (e) {
    logFailure(e);
  }
}

/** `POST /api/erros` (US2): responde sempre 204, até quando descarta, e não revela nada. */
export async function clientErrorResponse(
  deps: Pick<Deps, "attempts">,
  ports: ErrorPorts,
  req: Request,
): Promise<Response> {
  try {
    const headers = req.headers;
    // Nem lê um corpo que já se diz grande demais.
    if (Number(headers.get("content-length") ?? 0) > CLIENT_ERROR_MAX_BYTES) return noContent();
    await reportClientError(
      {
        deps,
        reporter: ports.reporter,
        restaurant: async () => withTimeout(ports.restaurant(headers), SCOPE_TIMEOUT_MS),
      },
      { body: await req.text(), ip: headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null },
    );
  } catch (e) {
    logFailure(e);
  }
  return noContent();
}

const noContent = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
