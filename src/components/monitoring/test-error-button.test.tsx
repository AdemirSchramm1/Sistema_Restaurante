// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TestErrorButton } from "./test-error-button";

afterEach(cleanup);

/** Botão do erro de teste (spec 027, US5). */
describe("TestErrorButton", () => {
  it("a ação lança o erro de propósito: a tela não quebra e confirma o envio", async () => {
    let calls = 0;
    const action = async () => {
      calls += 1;
      throw new Error("An error occurred in the Server Components render.");
    };
    render(<TestErrorButton action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar erro de teste" }));
    expect(
      await screen.findByText("Erro de teste gerado. O e-mail do Sentry chega em alguns minutos."),
    ).toBeTruthy();
    expect(calls).toBe(1);
    // Pode gerar de novo.
    fireEvent.click(screen.getByRole("button", { name: "Gerar erro de teste" }));
    await screen.findByText("Erro de teste gerado. O e-mail do Sentry chega em alguns minutos.");
    expect(calls).toBe(2);
  });

  it("enquanto espera, o botão fica parado e diz que está gerando", async () => {
    let release!: () => void;
    const action = () =>
      new Promise<never>((_, reject) => {
        release = () => reject(new Error("x"));
      });
    render(<TestErrorButton action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar erro de teste" }));
    const busy = await screen.findByRole("button", { name: "Gerando…" });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    release();
    await screen.findByText("Erro de teste gerado. O e-mail do Sentry chega em alguns minutos.");
  });

  it("ação que volta sem erro (não deveria) também confirma", async () => {
    render(<TestErrorButton action={async () => null} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar erro de teste" }));
    expect(
      await screen.findByText("Erro de teste gerado. O e-mail do Sentry chega em alguns minutos."),
    ).toBeTruthy();
  });

  it("sem permissão: mostra a mensagem de erro da ação", async () => {
    const action = async () => ({
      ok: false as const,
      error: { code: "FORBIDDEN" as const, message: "Você não tem permissão para esta ação." },
      at: 1,
    });
    render(<TestErrorButton action={action} />);
    fireEvent.click(screen.getByRole("button", { name: "Gerar erro de teste" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Você não tem permissão para esta ação.");
  });
});
