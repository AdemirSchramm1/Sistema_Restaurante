// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { LazyCardDesk } from "./lazy-card-desk";
import { NoOpenTabs } from "./open-tabs";

/**
 * Validação da 021 (B8.1): o Ler comanda do Caixa chega por `import()`, só quando a página do modo
 * Comanda o desenha; a lista das mesas abre sem ele.
 */
vi.mock("@/components/qr-reader/lazy-qr-reader", () => ({ LazyQrReader: () => null }));
afterEach(cleanup);

describe("Caixa no modo Comanda, por import()", () => {
  it("o campo Ler comanda e as comandas abertas chegam com as props da página", async () => {
    render(<LazyCardDesk tabs={[]} empty={<NoOpenTabs cards />} open={vi.fn()} />);
    expect(await screen.findByLabelText("Ler comanda")).toBeTruthy();
    expect(screen.getByText("Nenhuma comanda com conta aberta.")).toBeTruthy();
  });
});
