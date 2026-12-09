import type { Result } from "@/domain/shared/result";
import type { Decimal } from "@/domain/shared/decimal";
import type { PaymentMethod } from "@/domain/billing/payment";
import type { TabOrder, TabPayment } from "@/domain/billing/tab";
import type { TabDiscount } from "@/domain/billing/discount";
import type { TabMode } from "@/domain/ordering/tab-mode";
import type { Audit } from "../access/ports";

/** Repositórios da conta da mesa (spec 011, data-model.md). */

export type TabStatus = "OPEN" | "CLOSED";
export type TabEventKind =
  | "OPENED"
  | "PAYMENT_ADDED"
  | "PAYMENT_REMOVED"
  | "SERVICE_WAIVED"
  | "SERVICE_RESTORED"
  | "CLOSED"
  | "REOPENED"
  | "COURTESY_GIVEN"
  | "COURTESY_REMOVED"
  | "DISCOUNT_SET"
  | "DISCOUNT_REMOVED";

/** Valores gravados no fechamento (retrato para a consulta); desconto e cortesias desde a spec 024. */
export type ClosedTotals = {
  subtotal: Decimal;
  courtesy: Decimal;
  discount: Decimal;
  serviceCharge: Decimal;
  total: Decimal;
};

/** Desconto ativo da conta, com o motivo (spec 024). */
export type TabDiscountRule = TabDiscount & { reason: string };

/** Cortesia ativa de uma linha (spec 024): a linha é o pedido e a posição dela no pedido. */
export type CourtesyRecord = {
  id: string;
  orderId: string;
  line: number;
  quantity: number;
  /** Preço unitário da linha × quantidade. */
  amount: Decimal;
  reason: string;
  byName: string | null;
  at: Date;
};

/** A linha do pedido na conta, para dar cortesia: id, quantidade, preço, produto e situação do pedido. */
export type CourtesyLine = {
  id: string;
  quantity: number;
  unitPrice: Decimal;
  productName: string;
  orderStatus: TabOrder["status"];
};

/** Dono da conta (spec 021): a mesa ("Conta por mesa") ou a comanda ("Comanda"), nunca os dois. */
export type TabOwner = {
  tableId: string | null;
  tableName: string | null;
  cardId: string | null;
  cardNumber: number | null;
};

export type TabRecord = TabOwner & {
  id: string;
  status: TabStatus;
  openedAt: Date;
  serviceRate: Decimal | null;
  serviceWaived: boolean;
  discount: TabDiscountRule | null;
  closedAt: Date | null;
  closedByName: string | null;
  closedDay: string | null;
  closedTotals: ClosedTotals | null;
  version: number;
};

export type TabPaymentRecord = {
  id: string;
  method: PaymentMethod;
  amount: Decimal;
  received: Decimal | null;
  change: Decimal | null;
  at: Date;
  byName: string | null;
  removedAt: Date | null;
  removedByName: string | null;
};

export type TabEventRecord = {
  kind: TabEventKind;
  reason: string | null;
  details: Record<string, unknown> | null;
  userName: string | null;
  at: Date;
};

/** Pedido da conta aberta: situação, total e a mesa onde foi feito (nula no celular, spec 021). */
export type OpenTabOrder = TabOrder & { tableId: string | null; tableName: string | null };

/** Conta aberta com o que o domínio precisa para o total. */
export type OpenTabRow = TabOwner & {
  id: string;
  openedAt: Date;
  serviceRate: Decimal | null;
  serviceWaived: boolean;
  version: number;
  orders: OpenTabOrder[];
  payments: TabPayment[];
  /** Cortesias ativas de pedidos não cancelados, somadas (spec 024). */
  courtesy: Decimal;
  discount: TabDiscount | null;
};

export type ClosedTabRow = TabOwner & {
  id: string;
  openedAt: Date;
  closedAt: Date;
  closedDay: string;
  closedByName: string | null;
  subtotal: Decimal;
  courtesy: Decimal;
  discount: Decimal;
  serviceCharge: Decimal;
  total: Decimal;
};

/** Dias locais do fechamento, de/até, e mesa ou número da comanda opcionais. */
export type TabFilter = { fromDay: string; toDay: string; tableId?: string; cardNumber?: number };

export type NewPayment = {
  id: string;
  tabId: string;
  method: PaymentMethod;
  amount: Decimal;
  received: Decimal | null;
  change: Decimal | null;
  clientRequestId: string;
  /** Turno do caixa em que o pagamento entrou (spec 014). */
  cashSessionId: string;
};

export type NewTabEvent = {
  id: string;
  tabId: string;
  kind: TabEventKind;
  reason?: string | null;
  details?: Record<string, unknown> | null;
  userId: string | null;
  at: Date;
};

export interface TabRepo {
  /**
   * Conta aberta da mesa, travada até o fim da transação; abre uma (com a taxa dada) se não houver.
   * Dois envios ao mesmo tempo abrem uma conta só. Conta que já existia ganha +1 na versão.
   */
  openForOrder(
    tableId: string,
    at: Date,
    serviceRate: Decimal | null,
  ): Promise<{ id: string; opened: boolean }>;
  /** O mesmo, para a conta da comanda (spec 021): uma aberta por comanda (`table_tabs_one_open_card`). */
  openForCardOrder(
    cardId: string,
    at: Date,
    serviceRate: Decimal | null,
  ): Promise<{ id: string; opened: boolean }>;
  get(id: string): Promise<TabRecord | null>;
  /** Conta travada até o fim da transação (SELECT … FOR UPDATE). */
  lock(id: string): Promise<TabRecord | null>;
  /** +1 na versão: algo da conta mudou (pagamento, pedido cancelado). */
  touch(id: string, audit: Audit): Promise<void>;
  listOpen(): Promise<OpenTabRow[]>;
  /** A conta aberta de uma mesa, com pedidos e pagamentos, numa consulta só (spec 020, FR-004). */
  openForTable(tableId: string): Promise<OpenTabRow | null>;
  /**
   * As contas abertas desta mesa, numa consulta e sem precisar saber o modo: a da mesa ("Conta por
   * mesa") ou as das comandas com pedido não cancelado feito nela, por número ("Comanda", spec 021).
   */
  openAtTable(tableId: string): Promise<OpenTabRow[]>;
  payments(tabId: string): Promise<TabPaymentRecord[]>;
  events(tabId: string): Promise<TabEventRecord[]>;
  paymentByClientRequest(tabId: string, clientRequestId: string): Promise<TabPaymentRecord | null>;
  getPayment(tabId: string, paymentId: string): Promise<TabPaymentRecord | null>;
  insertPayment(p: NewPayment, audit: Audit): Promise<void>;
  /** Na conta já travada e com o pagamento ainda não tirado. A remoção guarda o turno do caixa. */
  removePayment(paymentId: string, id: string, cashSessionId: string, audit: Audit): Promise<void>;
  addEvent(e: NewTabEvent): Promise<void>;
  /** Na conta já travada; +1 na versão. */
  setServiceWaived(id: string, waived: boolean, audit: Audit): Promise<void>;
  /** Cortesias ativas da conta, na ordem dos pedidos e das linhas (spec 024). */
  courtesies(tabId: string): Promise<CourtesyRecord[]>;
  /** A linha `line` (posição) do pedido `orderId`, se o pedido é desta conta. */
  courtesyLine(tabId: string, orderId: string, line: number): Promise<CourtesyLine | null>;
  /**
   * Na conta já travada, depois de conferir que a linha não tem cortesia; o banco garante uma ativa
   * por linha (`tab_courtesies_one_active`).
   */
  insertCourtesy(
    c: { id: string; tabId: string; orderLineId: string; quantity: number; reason: string },
    audit: Audit,
  ): Promise<void>;
  /** Marca como tirada a cortesia ativa desta conta; falso se não há. */
  removeCourtesy(tabId: string, id: string, audit: Audit): Promise<boolean>;
  /** Na conta já travada; +1 na versão. Nulo tira o desconto. */
  setDiscount(id: string, discount: TabDiscountRule | null, audit: Audit): Promise<void>;
  /** `cashSessionId`: turno do caixa aberto na hora de fechar; nulo se não há (conta de R$ 0,00). */
  close(
    id: string,
    snapshot: ClosedTotals & { closedDay: string; cashSessionId: string | null },
    audit: Audit,
  ): Promise<void>;
  /** Quantas contas estão abertas (a troca do modo de conta pede nenhuma, spec 021). */
  countOpen(): Promise<number>;
  /** Contas abertas das mesas e das comandas, numa consulta (aviso do fechamento do caixa, specs 014 e 021). */
  countOpenByOwner(): Promise<{ tables: number; cards: number }>;
  /** `TABLE_HAS_OPEN_TAB` se a mesa já tem outra conta aberta; `CARD_HAS_OPEN_TAB`, a comanda (spec 021). */
  reopen(id: string, audit: Audit): Promise<Result<void>>;
  listClosed(filter: TabFilter): Promise<ClosedTabRow[]>;
  /** Pagamentos não tirados das contas fechadas no período, por forma. */
  paidByMethod(filter: TabFilter): Promise<{ method: PaymentMethod; amount: Decimal }[]>;
}

export type BillingSettings = {
  serviceChargeRate: Decimal | null;
  /** Desconto + cortesia que o caixa dá sem o gerente, em % do subtotal (spec 024). */
  cashierDiscountLimit: Decimal;
  version: number;
};

export interface BillingSettingsRepo {
  get(): Promise<BillingSettings>;
  /**
   * Taxa e modo de conta para gravar um pedido, com a linha do restaurante travada (`for key share`):
   * a troca do modo espera o pedido terminar, e o pedido espera a troca (spec 021, research R4).
   */
  forOrder(): Promise<{ serviceChargeRate: Decimal | null; tabMode: TabMode }>;
  setServiceChargeRate(rate: Decimal | null, version: number, audit: Audit): Promise<Result<void>>;
  setCashierDiscountLimit(limit: Decimal, version: number, audit: Audit): Promise<Result<void>>;
}

export type BillingRepos = { tabs: TabRepo; billingSettings: BillingSettingsRepo };
