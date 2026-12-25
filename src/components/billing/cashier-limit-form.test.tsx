// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ActionState } from "@/actions/_session";
import { CashierLimitForm } from "./cashier-limit-form";

afterEach(cleanup);

function spy(result: ActionState = { ok: true, data: null, at: 1 }) {
  const calls: Record<string, string>[] = [];
  const action = async (_prev: ActionState, form: FormData): Promise<ActionState> => {
    calls.push(Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])));
    return result;
  };
  return { calls, action };
}

const click = async (name: string) => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
};

describe("limite do caixa (spec 024, US3)", () => {
  it("mostra o limite atual e envia o novo", async () => {
    const s = spy();
    render(<CashierLimitForm limit="10.00" version={3} action={s.action} />);
    const input = screen.getByLabelText("Desconto máximo do caixa (%)") as HTMLInputElement;
    expect(input.value).toBe("10");
    expect(
      screen.getByText(
        "Cortesias e desconto somados, em % da conta. 0 = o caixa não dá desconto nem cortesia.",
      ),
    ).toBeTruthy();
    fireEvent.change(input, { target: { value: "12,5" } });
    await click("Salvar limite");
    expect(s.calls).toEqual([{ version: "3", limit: "12,5" }]);
  });
});
