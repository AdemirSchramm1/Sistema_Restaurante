// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { ModeSwitch } from "./mode-switch";

afterEach(cleanup);

const answer =
  (state: ActionState, seen: Record<string, FormDataEntryValue>[] = []) =>
  async (_p: ActionState, f: FormData): Promise<ActionState> => {
    seen.push(Object.fromEntries(f));
    return state;
  };

describe("modo de conta (spec 021, US1)", () => {
  it("mostra o modo de agora e o que cada um faz", () => {
    render(<ModeSwitch mode="TABLE" version={3} action={answer(null)} />);
    const region = screen.getByRole("region", { name: "Modo de conta" });
    expect(region.textContent).toContain("Conta por mesa");
    expect(screen.getByText("Modo de agora: Conta por mesa")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trocar para Comanda" })).toBeTruthy();
  });

  it("pede confirmação dizendo o que muda; Cancelar volta sem trocar", async () => {
    const seen: Record<string, FormDataEntryValue>[] = [];
    render(
      <ModeSwitch mode="TABLE" version={3} action={answer({ ok: true, data: undefined, at: 1 }, seen)} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Trocar para Comanda" }));
    expect(screen.getByText(/Use o QR code da sua comanda para pedir/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText(/Use o QR code da sua comanda para pedir/)).toBeNull();
    expect(seen).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Trocar para Comanda" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sim, trocar para Comanda" }));
    });
    expect(seen).toEqual([{ mode: "CARD", version: "3" }]);
  });

  it("no modo Comanda, a volta para a conta por mesa avisa o QR code da comanda", () => {
    render(<ModeSwitch mode="CARD" version={4} action={answer(null)} />);
    expect(screen.getByText("Modo de agora: Comanda")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Trocar para Conta por mesa" }));
    expect(screen.getByText(/O restaurante não usa comandas agora/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sim, trocar para Conta por mesa" })).toBeTruthy();
  });

  it("mostra a recusa com as contas abertas e continua no modo de agora", async () => {
    const refused: ActionState = {
      ok: false,
      error: {
        code: "OPEN_TABS_EXIST",
        message: "Feche todas as contas antes de trocar o modo. Há 2 contas abertas.",
        details: { open: 2 },
      },
      at: 1,
    };
    render(<ModeSwitch mode="TABLE" version={3} action={answer(refused)} />);
    fireEvent.click(screen.getByRole("button", { name: "Trocar para Comanda" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sim, trocar para Comanda" }));
    });
    expect(
      await screen.findByText("Feche todas as contas antes de trocar o modo. Há 2 contas abertas."),
    ).toBeTruthy();
    expect(screen.getByText("Modo de agora: Conta por mesa")).toBeTruthy();
  });
});
