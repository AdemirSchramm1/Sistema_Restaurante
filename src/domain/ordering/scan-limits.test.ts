import { describe, expect, it } from "vitest";
import { SCAN_LIMITS, scanLimitEntries } from "./scan-limits";

describe("limites das leituras de QR code (spec 028, FR-001)", () => {
  it("segue a tabela da spec: o salão cheio de sábado à noite cabe", () => {
    expect(SCAN_LIMITS).toEqual({
      cardScan: { windowSeconds: 60 * 60, max: 10 },
      tableScan: { windowSeconds: 60 * 60, max: 40 },
      tabletLink: { windowSeconds: 60 * 60, max: 10 },
      scanByIp: { windowSeconds: 60, max: 240 },
    });
  });
});

describe("chaves de uma leitura (spec 028, FR-002, FR-003)", () => {
  it("o hash do código e o IP, cada um com a sua regra", () => {
    expect(scanLimitEntries("cardScan", "abc123", "203.0.113.7")).toEqual([
      { key: "cardScan:abc123", rule: SCAN_LIMITS.cardScan },
      { key: "scanByIp:203.0.113.7", rule: SCAN_LIMITS.scanByIp },
    ]);
  });

  it("sem IP (ou só espaços), só o código: ninguém divide um balde 'desconhecido'", () => {
    expect(scanLimitEntries("tableScan", "h", null)).toEqual([
      { key: "tableScan:h", rule: SCAN_LIMITS.tableScan },
    ]);
    expect(scanLimitEntries("tabletLink", "h", "  ")).toEqual([
      { key: "tabletLink:h", rule: SCAN_LIMITS.tabletLink },
    ]);
  });

  it("mesa, comanda e tablet somam no mesmo IP", () => {
    const ip = (l: "cardScan" | "tableScan" | "tabletLink") => scanLimitEntries(l, "h", "1.2.3.4")[1]!.key;
    expect(ip("cardScan")).toBe(ip("tableScan"));
    expect(ip("tabletLink")).toBe(ip("tableScan"));
  });
});
