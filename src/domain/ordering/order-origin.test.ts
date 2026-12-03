import { describe, expect, it } from "vitest";
import { orderPlace, tabOwnerLabel } from "./order-origin";

describe("de onde veio o pedido, nas telas da equipe (spec 021, FR-006)", () => {
  it("modo mesa: igual às specs 009 a 016", () => {
    expect(orderPlace({ tableName: "12", source: "QR", cardNumber: null })).toBe("Mesa 12");
    expect(orderPlace({ tableName: "12", source: "STAFF", cardNumber: null })).toBe("Mesa 12");
    expect(orderPlace({ tableName: "12", source: "TABLET", cardNumber: null })).toBe("Mesa 12 · tablet");
  });

  it("modo Comanda: a mesa, o canal e a comanda", () => {
    expect(orderPlace({ tableName: "12", source: "STAFF", cardNumber: 45 })).toBe("Mesa 12 · Comanda 045");
    expect(orderPlace({ tableName: "12", source: "TABLET", cardNumber: 45 })).toBe(
      "Mesa 12 · tablet · Comanda 045",
    );
    expect(orderPlace({ tableName: null, source: "QR", cardNumber: 45 })).toBe("Comanda 045 · celular");
  });

  it("a conta é da mesa ou da comanda", () => {
    expect(tabOwnerLabel({ tableName: "12", cardNumber: null })).toBe("Mesa 12");
    expect(tabOwnerLabel({ tableName: null, cardNumber: 45 })).toBe("Comanda 045");
  });
});
