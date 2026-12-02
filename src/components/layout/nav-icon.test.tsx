// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { Package } from "lucide-react";
import { NavIcon } from "./nav-icon";

const status = vi.hoisted(() => ({ pending: false }));
vi.mock("@/components/ui/link-status", () => ({ useLinkStatus: () => status }));

afterEach(() => {
  cleanup();
  status.pending = false;
});

/** Spec 020, US3: o ícone do item do menu vira o carregando do clique até a página chegar. */
describe("ícone do item do menu", () => {
  it("parado, mostra o ícone da tela", () => {
    const { container } = render(<NavIcon icon={Package} className="size-4" />);
    expect(container.querySelector("[data-pending]")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("class")).toContain("size-4");
  });

  it("com a navegação no ar, vira o indicador de carregando, escondido do leitor de tela", () => {
    status.pending = true;
    const { container } = render(<NavIcon icon={Package} className="size-4" />);
    const icon = container.querySelector("[data-pending]");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(icon?.getAttribute("class")).toContain("animate-spin");
  });
});
