import { scrubPath, scrubText } from "@/domain/monitoring/scrub";
import type { ErrorKind, ErrorReport } from "../ports";

/** Mensagem do erro de teste do gerente (spec 027, US5). */
export const TEST_ERROR_MESSAGE = "Erro de teste do monitoramento";

/** Erro lançado de propósito pelo botão do gerente, para conferir o aviso em produção. */
export class MonitoringTestError extends Error {
  constructor() {
    super(TEST_ERROR_MESSAGE);
    this.name = "MonitoringTestError";
  }
}

export type DescribedError = { name: string; message: string; stack: string | null; digest?: string };

/** Nome, mensagem e pilha de qualquer valor lançado. */
export function describeError(e: unknown): DescribedError {
  if (e instanceof Error) {
    const digest = (e as { digest?: unknown }).digest;
    return {
      name: e.name,
      message: e.message,
      stack: e.stack ?? null,
      ...(typeof digest === "string" ? { digest } : {}),
    };
  }
  return { name: "Error", message: String(e), stack: null };
}

/** O erro do botão de teste (o nome some quando o React embrulha o erro; a mensagem fica). */
export const isTestError = (e: { name: string; message: string }) =>
  e.name === "MonitoringTestError" || e.message.startsWith(TEST_ERROR_MESSAGE);

const SAFE_NAME = /^[A-Za-z][\w$.]{0,80}$/;

/** Relatório pronto para sair do servidor: tudo passa pela limpeza do domínio (US3). */
export function cleanReport(input: {
  kind: ErrorKind;
  screen: string;
  restaurantId: string | null;
  name: string;
  message: string;
  stack: string | null;
}): ErrorReport {
  return {
    kind: input.kind,
    screen: scrubPath(input.screen),
    restaurantId: input.restaurantId,
    name: SAFE_NAME.test(input.name) ? input.name : "Error",
    message: scrubText(input.message),
    stack: input.stack === null ? null : scrubText(input.stack),
    test: isTestError(input),
  };
}
