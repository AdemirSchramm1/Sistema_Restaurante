import { describe, it, expect } from "vitest";
import type { TabView } from "@/application/billing/tabs";
import { d } from "@/domain/shared/decimal";
import { tabDetailView } from "./view";

const at = (iso: string) => new Date(iso);

const tab: TabView = {
  id: "t1",
  tableId: "m1",
  tableName: "Mesa 4",
  restaurantName: "Cantina",
  timezone: "America/Sao_Paulo",
  status: "CLOSED",
  openedAt: at("2026-11-11T22:00:00Z"),
  closedAt: at("2026-11-11T23:30:00Z"),
  closedByName: "Ana",
  version: 3,
  orders: [
    {
      id: "o1",
      number: 7,
      status: "DELIVERED",
      cancelReason: null,
      cancelNote: null,
      total: d("56"),
      submittedAt: at("2026-11-11T22:05:00Z"),
      source: "STAFF",
      placedByName: "João",
      lines: [
        {
          quantity: 2,
          productName: "X-Burger",
          unitPrice: d("28"),
          changes: ["SEM cebola"],
          kitchenNote: null,
          recipeId: "x",
          addons: [],
          removals: [],
        },
      ],
    },
  ],
  subtotal: d("56"),
  courtesy: d("0"),
  discount: d("0"),
  courtesies: [],
  discountRule: null,
  serviceRate: d("0.1"),
  serviceWaived: false,
  serviceCharge: d("5.6"),
  total: d("61.6"),
  paid: d("61.6"),
  remaining: d("0"),
  pendingOrders: 0,
  canClose: true,
  blockers: [],
  payments: [
    {
      id: "p1",
      method: "CASH",
      amount: d("61.6"),
      received: d("70"),
      change: d("8.4"),
      at: at("2026-11-11T23:20:00Z"),
      byName: "Ana",
      removedAt: null,
      removedByName: null,
    },
    {
      id: "p2",
      method: "PIX",
      amount: d("10"),
      received: null,
      change: null,
      at: at("2026-11-11T23:10:00Z"),
      byName: null,
      removedAt: at("2026-11-11T23:15:00Z"),
      removedByName: "Bruno",
    },
  ],
  events: [{ kind: "CLOSED", reason: null, details: null, userName: "Ana", at: at("2026-11-11T23:30:00Z") }],
  cashSessionOpen: true,
  serverNow: "2026-11-11T23:31:00.000Z",
};

describe("conta para a tela", () => {
  it("dinheiro em texto com 2 casas, taxa como veio e datas em ISO", () => {
    const v = tabDetailView(tab);
    expect(v).toMatchObject({
      tableName: "Mesa 4",
      openedAt: "2026-11-11T22:00:00.000Z",
      closedAt: "2026-11-11T23:30:00.000Z",
      subtotal: "56.00",
      serviceRate: "0.1",
      serviceCharge: "5.60",
      total: "61.60",
      paid: "61.60",
      remaining: "0.00",
    });
    expect(v.orders[0]).toMatchObject({
      total: "56.00",
      source: "STAFF",
      placedByName: "João",
      lines: [{ unitPrice: "28.00", changes: ["SEM cebola"] }],
    });
    expect(v.payments).toEqual([
      expect.objectContaining({ amount: "61.60", received: "70.00", change: "8.40", removedAt: null }),
      expect.objectContaining({
        amount: "10.00",
        received: null,
        change: null,
        removedAt: "2026-11-11T23:15:00.000Z",
        removedByName: "Bruno",
      }),
    ]);
    expect(v.events[0]!.at).toBe("2026-11-11T23:30:00.000Z");
  });

  it("conta aberta sem taxa: nulos continuam nulos", () => {
    const v = tabDetailView({
      ...tab,
      status: "OPEN",
      closedAt: null,
      closedByName: null,
      serviceRate: null,
    });
    expect(v.closedAt).toBeNull();
    expect(v.serviceRate).toBeNull();
  });
});

describe("conta da comanda para a tela (spec 021, FR-006)", () => {
  it("cada pedido diz de onde veio: a mesa e a comanda, ou o celular; na conta da mesa, nada", () => {
    const [o] = tab.orders;
    const v = tabDetailView({
      ...tab,
      tableId: null,
      tableName: null,
      cardNumber: 45,
      orders: [
        { ...o!, id: "a", source: "STAFF", tableName: "12" },
        { ...o!, id: "b", source: "TABLET", tableName: "3" },
        { ...o!, id: "c", source: "QR", tableName: null },
      ],
    });
    expect(v.cardNumber).toBe(45);
    expect(v.orders.map((x) => x.place)).toEqual([
      "Mesa 12 · Comanda 045",
      "Mesa 3 · tablet · Comanda 045",
      "Comanda 045 · celular",
    ]);
    expect(tabDetailView(tab).orders[0]).not.toHaveProperty("place");
  });
});

describe("cortesia e desconto para a tela (spec 024)", () => {
  it("sem cortesia nem desconto, os campos não vêm", () => {
    const v = tabDetailView(tab);
    expect(v).not.toHaveProperty("courtesy");
    expect(v).not.toHaveProperty("discount");
    expect(v).not.toHaveProperty("courtesies");
    expect(v).not.toHaveProperty("discountRule");
  });

  it("com cortesia e desconto: valores em texto, cortesias sem quem deu", () => {
    const v = tabDetailView({
      ...tab,
      courtesy: d("28"),
      discount: d("2.8"),
      courtesies: [
        {
          id: "c1",
          orderId: "o1",
          line: 0,
          quantity: 1,
          amount: d("28"),
          reason: "Demora",
          byName: "Ana",
          at: at("2026-11-11T23:00:00Z"),
        },
      ],
      discountRule: { kind: "PERCENT", value: d("10"), reason: "Casa" },
    });
    expect(v.courtesy).toBe("28.00");
    expect(v.discount).toBe("2.80");
    expect(v.courtesies).toEqual([
      { id: "c1", orderId: "o1", line: 0, quantity: 1, amount: "28.00", reason: "Demora" },
    ]);
    expect(v.discountRule).toEqual({ kind: "PERCENT", value: "10", reason: "Casa" });
  });
});
