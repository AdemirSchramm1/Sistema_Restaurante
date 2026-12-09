import { describe, expect, it } from "vitest";
import {
  EMAIL_CONFIRMATION_LIMIT,
  EMAIL_CONFIRMATION_LINK_HOURS,
  EMAIL_CONFIRMATION_WINDOW_DAYS,
  canSendEmailConfirmation,
  emailConfirmationWindowStart,
} from "./email-confirmation";

describe("limite de e-mails de confirmação (spec 025, US3)", () => {
  it("são 5 e-mails por endereço a cada 30 dias e o link vale 24 horas", () => {
    expect(EMAIL_CONFIRMATION_LIMIT).toBe(5);
    expect(EMAIL_CONFIRMATION_WINDOW_DAYS).toBe(30);
    expect(EMAIL_CONFIRMATION_LINK_HOURS).toBe(24);
  });

  it("a janela começa 30 dias corridos antes de agora", () => {
    const now = new Date("2026-12-09T03:00:00Z");
    expect(emailConfirmationWindowStart(now).toISOString()).toBe("2026-11-09T03:00:00.000Z");
  });

  it("deixa mandar até o 5º e recusa a partir do 6º", () => {
    expect(canSendEmailConfirmation(0)).toBe(true);
    expect(canSendEmailConfirmation(4)).toBe(true);
    expect(canSendEmailConfirmation(5)).toBe(false);
    expect(canSendEmailConfirmation(6)).toBe(false);
  });
});
