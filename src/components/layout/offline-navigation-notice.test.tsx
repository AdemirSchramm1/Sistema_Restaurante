// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { OFFLINE_NAVIGATION_EVENT } from "@/components/ui/offline-navigation";
import { OFFLINE_NAVIGATION_TEXT, OfflineNavigationNotice } from "./offline-navigation-notice";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const blockedClick = () => act(() => void window.dispatchEvent(new Event(OFFLINE_NAVIGATION_EVENT)));

/** O clique recusado sem internet (`Link`) precisa de resposta: a tela não mudou e diz por quê. */
describe("aviso de tela não trocada sem internet", () => {
  it("só aparece depois de um clique recusado", () => {
    render(<OfflineNavigationNotice />);
    expect(screen.queryByRole("status")).toBeNull();
    blockedClick();
    expect(screen.getByRole("status").textContent).toBe(OFFLINE_NAVIGATION_TEXT);
    expect(OFFLINE_NAVIGATION_TEXT).toBe(
      "Sem conexão. A tela não foi trocada; tente de novo quando a internet voltar.",
    );
  });

  it("some quando a internet volta", () => {
    render(<OfflineNavigationNotice />);
    blockedClick();
    act(() => void window.dispatchEvent(new Event("online")));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("some sozinho depois de alguns segundos, contados do último clique", () => {
    vi.useFakeTimers();
    render(<OfflineNavigationNotice />);
    blockedClick();
    act(() => void vi.advanceTimersByTime(5_000));
    blockedClick();
    act(() => void vi.advanceTimersByTime(5_000));
    expect(screen.getByRole("status")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(3_000));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
