// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Brand, BrandLogo, BrandMark, PRODUCT_NAME } from "./brand";

afterEach(cleanup);

describe("marca OrderMenu (spec 021, US1)", () => {
  it("o produto se chama OrderMenu", () => {
    expect(PRODUCT_NAME).toBe("OrderMenu");
  });

  it("o símbolo é o cloche em SVG, decorativo e só na cor de quem o usa", () => {
    const { container } = render(<BrandMark />);
    const svg = container.querySelector("svg")!;
    expect(svg).toBeTruthy();
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("viewBox")).toBe("0 0 64 64");
    const fills = [...svg.querySelectorAll("[fill]")].map((e) => e.getAttribute("fill"));
    const colors = new Set(["currentColor", "white", "black", "none"]); // branco e preto só na máscara
    expect(fills.filter((f) => !colors.has(f!))).toEqual([]);
    expect(svg.querySelector("[fill='currentColor']")).toBeTruthy();
  });

  it("dois símbolos na mesma tela não dividem a máscara", () => {
    const { container } = render(
      <>
        <BrandMark />
        <BrandMark />
      </>,
    );
    const ids = [...container.querySelectorAll("mask")].map((m) => m.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
  });

  it("a logo tem o nome OrderMenu, com Menu na cor da marca e o título em Space Grotesk", () => {
    render(<BrandLogo />);
    const logo = screen.getByRole("img", { name: "OrderMenu" });
    expect(logo.querySelector("svg")).toBeTruthy();
    expect(screen.getByText("Menu").className).toContain("text-primary");
    expect(screen.getByText("Menu").parentElement!.className).toContain("font-display");
  });

  it("com o nome do restaurante, mostra a logo e o restaurante embaixo", () => {
    render(<Brand restaurant="Cantina da Ana" />);
    expect(screen.getByRole("img", { name: "OrderMenu" })).toBeTruthy();
    expect(screen.getByText("Cantina da Ana")).toBeTruthy();
  });
});
