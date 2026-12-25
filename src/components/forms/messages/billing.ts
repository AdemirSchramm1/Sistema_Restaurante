import type { ErrorCode } from "@/domain/shared/result";

/** Conta da mesa (spec 011): o Dividir por pessoas confere o número no navegador, sem gravar nada. */
export const BILLING_MESSAGES = {
  INVALID_PEOPLE: "Divida por 2 a 20 pessoas.",
} as const satisfies Partial<Record<ErrorCode, string>>;
