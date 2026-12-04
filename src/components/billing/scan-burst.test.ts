import { describe, it, expect } from "vitest";
import { SCAN_GAP_MS, burstCode, nextBurst, type Burst } from "./scan-burst";

/**
 * O leitor USB do Caixa digita como teclado, muito mais rápido que uma pessoa, e termina com Enter
 * (spec 021, US4-1). Uma rajada de teclas com o endereço do cartão é uma leitura, esteja o foco onde
 * estiver.
 */

const code = "Ab3_-".repeat(8) + "xyz";
const url = `https://app.exemplo.com.br/c/${code}`;

/** Digita o texto com `gap` ms entre as teclas, a partir de `at`. */
function type(text: string, gap: number, at = 1000, start: Burst | null = null) {
  let b = start;
  let t = at;
  for (const ch of text) {
    t += gap;
    b = nextBurst(b, ch, t);
  }
  return { burst: b, at: t };
}

describe("rajada do leitor USB (spec 021, US4-1)", () => {
  it("o endereço do cartão digitado em rajada e o Enter são a leitura do código", () => {
    const { burst, at } = type(url, 8);
    expect(burstCode(burst, at + 8)).toBe(code);
  });

  it("o leitor em inglês num computador ABNT2 (a barra vira ponto e vírgula) também é leitura", () => {
    const { burst, at } = type(`https:;;app.exemplo.com.br;c;${code}`, 8);
    expect(burstCode(burst, at + 8)).toBe(code);
  });

  it("uma pessoa digitando o mesmo endereço devagar não é leitura", () => {
    const { burst, at } = type(url, 120);
    expect(burstCode(burst, at + 120)).toBeNull();
  });

  it("o que foi digitado antes de uma pausa não entra na rajada", () => {
    const before = type("12,50", 150);
    const { burst, at } = type(url, 8, before.at + 400, before.burst);
    expect(burst?.started).toBe(before.at + 400 + 8);
    expect(burstCode(burst, at + 8)).toBe(code);
  });

  it("Enter muito depois da última tecla, rajada curta ou que não é comanda: não é leitura", () => {
    const fast = type(url, 8);
    expect(burstCode(fast.burst, fast.at + SCAN_GAP_MS + 1)).toBeNull();
    const short = type("12345", 5);
    expect(burstCode(short.burst, short.at + 5)).toBeNull();
    const table = type("https://app.exemplo.com.br/m/abcdefghijklmnopqrstuvwxyz", 5);
    expect(burstCode(table.burst, table.at + 5)).toBeNull();
    expect(burstCode(null, 10)).toBeNull();
  });
});
