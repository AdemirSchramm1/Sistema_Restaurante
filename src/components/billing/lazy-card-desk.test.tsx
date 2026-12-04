// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LazyCardDesk } from "./lazy-card-desk";

/**
 * O Caixa da comanda num arquivo à parte (validação da 021, achado 6): no modo Conta por mesa o
 * navegador não baixa o código dele; no modo Comanda ele chega igual ao de antes.
 */
vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({ LazyQrReader: () => null }));
afterEach(cleanup);

describe("Caixa da comanda em arquivo à parte (validação da 021, achado 6)", () => {
  it("chega com o campo Ler comanda", async () => {
    render(<LazyCardDesk tabs={[]} serverNow="2026-12-04T20:00:00.000Z" open={vi.fn()} />);
    expect(await screen.findByLabelText("Ler comanda")).toBeTruthy();
  });
});
