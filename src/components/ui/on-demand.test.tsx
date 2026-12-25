// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { Suspense, startTransition, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { onDemand } from "./on-demand";

afterEach(cleanup);

function Hello({ name }: { name: string }) {
  return <p>{`Olá, ${name}`}</p>;
}

describe("onDemand: o componente chega só quando a tela mostra (validação da 021, B8.1)", () => {
  it("nada baixa antes de a tela mostrar; aberto numa transição, aparece com as props", async () => {
    const load = vi.fn(async () => Hello);
    const Lazy = onDemand(load);
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => startTransition(() => setOpen(true))}>
            Abrir
          </button>
          {open && <Lazy name="Ana" />}
        </>
      );
    }
    render(<Screen />);
    expect(load).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Abrir" })));
    expect(await screen.findByText("Olá, Ana")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("já baixado (preload), aparece no mesmo toque: sem fallback nem espera, mesmo fora de transição", async () => {
    const load = vi.fn(async () => Hello);
    const Lazy = onDemand(load);
    await act(() => Lazy.preload());
    function Screen() {
      const [open, setOpen] = useState(false);
      return (
        <Suspense fallback={<p>Abrindo…</p>}>
          <button type="button" onClick={() => setOpen(true)}>
            Abrir
          </button>
          {open && <Lazy name="Caio" />}
        </Suspense>
      );
    }
    render(<Screen />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(screen.getByText("Olá, Caio")).toBeTruthy();
    expect(screen.queryByText("Abrindo…")).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("preload adianta o download; sem rede, o erro não escapa e a tela tenta de novo ao mostrar", async () => {
    const load = vi
      .fn<() => Promise<typeof Hello>>()
      .mockRejectedValueOnce(new Error("sem rede"))
      .mockResolvedValue(Hello);
    const Lazy = onDemand(load);
    Lazy.preload();
    expect(load).toHaveBeenCalledTimes(1);
    render(
      <Suspense fallback="Abrindo…">
        <Lazy name="Bia" />
      </Suspense>,
    );
    expect(await screen.findByText("Olá, Bia")).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
