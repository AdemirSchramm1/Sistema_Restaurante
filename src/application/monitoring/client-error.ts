import { ATTEMPT_LIMITS, attemptKey } from "@/domain/access/attempt-limits";
import type { Deps, ErrorReporter } from "../ports";
import { readClientError } from "./client-error-input";
import { cleanReport } from "./report";

/**
 * Aviso de erro do navegador (spec 027, US2, R5): lê, conta no limite por IP, descobre o restaurante
 * e repassa limpo. Corpo fora do formato nem conta: é descartado antes de tocar no banco.
 */
export async function reportClientError(
  ports: {
    deps: Pick<Deps, "attempts">;
    reporter: ErrorReporter;
    restaurant: () => Promise<string | null>;
  },
  input: { body: string; ip: string | null },
): Promise<"SENT" | "DROPPED"> {
  const e = readClientError(input.body);
  if (!e) return "DROPPED";
  const limit = await ports.deps.attempts.consume(
    attemptKey("clientErrorByIp", input.ip),
    ATTEMPT_LIMITS.clientErrorByIp,
  );
  if (!limit.allowed) return "DROPPED";
  const restaurantId = await ports.restaurant().catch(() => null);
  await ports.reporter.report(
    cleanReport({
      kind: "browser",
      screen: e.path,
      restaurantId,
      name: e.name,
      message: e.message,
      stack: e.stack,
    }),
  );
  return "SENT";
}
