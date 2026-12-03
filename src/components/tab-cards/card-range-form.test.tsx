// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { CardRangeForm } from "./card-range-form";

afterEach(cleanup);

async function create(from: string, to: string) {
  fireEvent.change(screen.getByLabelText("Da comanda"), { target: { value: from } });
  fireEvent.change(screen.getByLabelText("até a comanda"), { target: { value: to } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Criar comandas" }));
  });
}
const answer =
  (state: ActionState, seen: Record<string, FormDataEntryValue>[] = []) =>
  async (_p: ActionState, f: FormData): Promise<ActionState> => {
    seen.push(Object.fromEntries(f));
    return state;
  };
const done = (created: number[], existing: number[]): ActionState => ({
  ok: true,
  data: { created, existing },
  at: 1,
});
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("criar comandas (spec 021, US2-1)", () => {
  it("diz quantas criou e limpa os campos", async () => {
    const seen: Record<string, FormDataEntryValue>[] = [];
    render(<CardRangeForm action={answer(done(range(1, 50), []), seen)} />);
    await create("1", "50");
    expect(seen).toEqual([{ from: "1", to: "50" }]);
    expect(screen.getByRole("status").textContent).toBe("50 comandas criadas.");
    expect((screen.getByLabelText("Da comanda") as HTMLInputElement).value).toBe("");
  });

  it("diz quais já existiam, em faixas", async () => {
    render(<CardRangeForm action={answer(done(range(51, 60), range(45, 50)))} />);
    await create("45", "60");
    expect(screen.getByRole("status").textContent).toBe("10 comandas criadas. Já existiam: 45 a 50.");
  });

  it("uma comanda, no singular; nenhuma nova quando todas já existiam", async () => {
    const { unmount } = render(<CardRangeForm action={answer(done([7], []))} />);
    await create("7", "7");
    expect(screen.getByRole("status").textContent).toBe("1 comanda criada.");
    unmount();
    render(<CardRangeForm action={answer(done([], [50, 51, 52]))} />);
    await create("50", "52");
    expect(screen.getByRole("status").textContent).toBe("Nenhuma comanda nova. Já existiam: 50 a 52.");
  });

  it("mostra a recusa e mantém o que foi digitado", async () => {
    const refused: ActionState = {
      ok: false,
      error: {
        code: "INVALID_CARD_RANGE",
        message: "Use números de 1 a 9999, o primeiro menor que o último, até 500 comandas de uma vez.",
      },
      at: 1,
    };
    render(<CardRangeForm action={answer(refused)} />);
    await create("1", "600");
    expect(await screen.findByText(/até 500 comandas de uma vez/)).toBeTruthy();
    expect((screen.getByLabelText("até a comanda") as HTMLInputElement).value).toBe("600");
  });
});
