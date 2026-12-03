// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CardQrCard } from "./card-qr-card";

afterEach(cleanup);

const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 37 37"><path d="M0 0h1"/></svg>';

describe("cartão da comanda para imprimir (spec 021, US2-4)", () => {
  it("o QR code, 'Comanda 045' e o nome do restaurante", () => {
    render(<CardQrCard restaurantName="Cantina da Nona" card={{ number: 45, label: "Comanda 045", svg }} />);
    expect(screen.getByRole("img", { name: "QR code da Comanda 045" }).innerHTML).toContain("<svg");
    expect(screen.getByText("Comanda 045")).toBeTruthy();
    expect(screen.getByText("Cantina da Nona")).toBeTruthy();
  });

  it("'Baixar imagem' baixa o SVG com o número da comanda, e não sai na impressão", () => {
    render(<CardQrCard restaurantName="Cantina da Nona" card={{ number: 45, label: "Comanda 045", svg }} />);
    const link = screen.getByRole("link", { name: "Baixar imagem da Comanda 045" });
    expect(link.getAttribute("download")).toBe("comanda-045.svg");
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("<svg");
    expect(link.closest(".no-print")).toBeTruthy();
  });
});
