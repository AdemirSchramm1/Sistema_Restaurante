import { describe, expect, it } from "vitest";
import type { ErrorCode } from "@/domain/shared/result";
import { ERROR_MESSAGES, messageFor } from "../error-messages";
import { BILLING_MESSAGES } from "./billing";
import { CARD_READING_MESSAGES } from "./card-reading";
import { MENU_ACCESS_MESSAGES } from "./menu-access";
import { PHOTO_MESSAGES, photoMessage } from "./photos";

/**
 * Mensagens por área (validação da 021, B8.1): o navegador leva só as da área da tela; o catálogo
 * do servidor é feito delas mais as que só o servidor diz, então os dois falam sempre igual.
 */
const AREAS: Record<string, Partial<Record<ErrorCode, string>>> = {
  billing: BILLING_MESSAGES,
  "card-reading": CARD_READING_MESSAGES,
  "menu-access": MENU_ACCESS_MESSAGES,
  photos: PHOTO_MESSAGES,
};

describe("mensagens por área", () => {
  it("cada área tem o texto que o servidor diz para o mesmo código", () => {
    for (const [area, messages] of Object.entries(AREAS))
      for (const [code, text] of Object.entries(messages)) {
        expect(ERROR_MESSAGES[code as ErrorCode], `${area} ${code}`).toBe(text);
        expect(messageFor({ code: code as ErrorCode }), `${area} ${code}`).toBe(text);
      }
  });

  it("um código mora numa área só", () => {
    const codes = Object.values(AREAS).flatMap((m) => Object.keys(m));
    expect(codes.length).toBe(new Set(codes).size);
  });

  it("a área leva só o que o navegador mostra", () => {
    expect(Object.keys(CARD_READING_MESSAGES).sort()).toEqual(["INVALID_CARD_NUMBER", "NOT_A_CARD"]);
    expect(Object.keys(BILLING_MESSAGES)).toEqual(["INVALID_PEOPLE"]);
    expect(Object.keys(MENU_ACCESS_MESSAGES).sort()).toEqual([
      "NO_CARDS_CUSTOMER",
      "ORDERING_PAUSED",
      "TABLET_LINK_INVALID",
      "TABLET_RELEASED",
      "TABLE_INACTIVE",
    ]);
  });
});

describe("photoMessage: o que o navegador diz da foto que não serve (specs 013 e 016)", () => {
  it("foto pequena diz o mínimo do logo e da capa; a do prato, o do prato", () => {
    expect(photoMessage({ code: "PHOTO_TOO_SMALL", details: { kind: "LOGO" } })).toBe(
      "O logo precisa ter pelo menos 200 px no lado menor.",
    );
    expect(photoMessage({ code: "PHOTO_TOO_SMALL", details: { kind: "COVER" } })).toBe(
      "A foto de capa precisa ter pelo menos 1200 px de largura.",
    );
    expect(photoMessage({ code: "PHOTO_TOO_SMALL" })).toBe(PHOTO_MESSAGES.PHOTO_TOO_SMALL);
    expect(photoMessage({ code: "PHOTO_TYPE", details: { kind: "LOGO" } })).toBe(PHOTO_MESSAGES.PHOTO_TYPE);
  });

  it("o servidor diz o mesmo do logo e da capa", () => {
    for (const kind of ["LOGO", "COVER"])
      expect(messageFor({ code: "PHOTO_TOO_SMALL", details: { kind } })).toBe(
        photoMessage({ code: "PHOTO_TOO_SMALL", details: { kind } }),
      );
  });

  it("código que não é de foto cai na mensagem geral", () => {
    expect(photoMessage({ code: "FORBIDDEN" })).toBe("Algo deu errado.");
  });
});
