import type { Result } from "@/domain/shared/result";
import type { FieldChanges } from "@/domain/shared/audit";
import type { Role } from "@/domain/access/permissions";
import type { MenuAccessKind } from "@/domain/ordering/menu-access";
import type { Origin } from "./context";
import type { AccessRepos, Audit } from "./access/ports";
import type { Decimal } from "@/domain/shared/decimal";
import type { UnitCode } from "@/domain/inventory/units";
import type { CatalogRepos } from "./inventory/ports";
import type { SupplierRepos } from "./suppliers/ports";
import type { OrderingRepos } from "./ordering/ports";
import type { BillingRepos } from "./billing/ports";
import type { CashRepos } from "./cash/ports";
import type { MenuRepos, PhotoProcessor, PhotoStorage } from "./menu/ports";
import type { TabMode } from "@/domain/ordering/tab-mode";

export interface Clock {
  now(): Date;
}

export interface IdGenerator {
  next(): string;
}

export type MailMessage = { to: string; subject: string; text: string };
export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Token secreto de link (convite). Só o hash vai para o banco. */
export interface TokenService {
  create(): { token: string; hash: string };
  hash(token: string): string;
}

/** Desenho do QR code da mesa (spec 009). */
export interface QrRenderer {
  svg(url: string): Promise<string>;
}

/** Resultado de uma tentativa contada (spec 023). `retryAfterSeconds` é 0 quando passou. */
export type AttemptVerdict = { allowed: boolean; retryAfterSeconds: number };

/** Contagem de tentativas em janela fixa, compartilhada por todas as instâncias (spec 023). */
export interface AttemptLimiter {
  /** Conta uma tentativa e diz se ela cabe no limite. */
  consume(key: string, rule: { windowSeconds: number; max: number }): Promise<AttemptVerdict>;
  /**
   * Conta uma tentativa em cada chave, numa ida só ao banco (spec 028), e diz se todas cabem. As chaves
   * são diferentes entre si.
   */
  consumeAll(
    entries: readonly { key: string; rule: { windowSeconds: number; max: number } }[],
  ): Promise<AttemptVerdict>;
  /** Devolve uma tentativa contada (sem passar de zero). */
  release(key: string): Promise<void>;
  /** Apaga a contagem da chave. */
  reset(key: string): Promise<void>;
}

/** Criação de login (Better Auth em produção). */
export interface AuthService {
  createUser(input: { email: string; password: string; name: string }): Promise<Result<{ userId: string }>>;
  deleteUser(userId: string): Promise<void>;
  /** Pede o e-mail de confirmação (spec 025). Não faz nada se o e-mail não existe ou já está confirmado. */
  sendEmailConfirmation(email: string): Promise<void>;
  /** Marca o e-mail como confirmado: o convite aceito já provou a caixa (spec 025, US2). */
  markEmailVerified(userId: string): Promise<void>;
}

/** E-mails de confirmação enviados, por endereço (spec 025, US3). Só inserção. */
export interface EmailSendLog {
  /** Grava o envio se o endereço ainda está abaixo do limite na janela, numa trava só. Diz se gravou. */
  tryRecordConfirmation(email: string): Promise<boolean>;
  /** Quantos e-mails de confirmação saíram para o endereço na janela. */
  confirmationsInWindow(email: string): Promise<number>;
}

export type AuditAction = "CREATE" | "UPDATE" | "DEACTIVATE" | "REACTIVATE" | "DENIED";
export type AuditEntry = {
  entity: string;
  entityId: string | null;
  action: AuditAction;
  changes: FieldChanges | Record<string, unknown>;
  userId: string | null;
  origin: Origin;
};

export interface AuditRepo {
  record(entry: AuditEntry): Promise<void>;
  /** Vários registros num `insert` só, na ordem dada (spec 020). */
  recordMany(entries: readonly AuditEntry[]): Promise<void>;
  history(
    entity: string,
    entityId: string,
  ): Promise<(AuditEntry & { occurredAt: Date; userName: string | null })[]>;
  /** Relatório de auditoria (spec 019): dias locais no fuso do restaurante, mais novo primeiro. */
  search(f: AuditSearch): Promise<{ total: number; rows: AuditRow[] }>;
}

export type AuditSearch = {
  fromDay: string;
  toDay: string;
  userId: string | null;
  entities: readonly string[] | null;
  deniedOnly: boolean;
  /** Sem limite: a planilha leva o período inteiro. */
  limit: number | null;
  offset: number;
};

export type AuditRow = AuditEntry & { id: string; occurredAt: Date; userName: string | null };

/** Exceção da operação pequena: acerto aprovado por quem pediu (spec 019, US3). */
export type ExceptionRow = {
  requestId: string;
  decidedAt: Date;
  /** Quem pediu e aprovou (a exceção sempre tem pessoa). */
  decidedByName: string;
  itemId: string;
  itemName: string;
  stockUnit: UnitCode;
  difference: Decimal;
  /** Valor do lançamento do acerto (quantidade × custo médio). */
  value: Decimal;
  reasonId: string;
  notes: string | null;
  /** Saldo do item agora. */
  balance: Decimal;
};

export type WeekReviewRecord = { reviewedByName: string | null; reviewedAt: Date; note: string | null };

export interface ExceptionReviewRepo {
  /** Semanas (segundas) com exceção, antes de `beforeWeek` e sem revisão, da mais antiga. */
  pendingWeeks(beforeWeek: string): Promise<string[]>;
  weekExceptions(weekStart: string): Promise<ExceptionRow[]>;
  review(weekStart: string): Promise<WeekReviewRecord | null>;
  /** Falso se a semana já tinha revisão (índice único). */
  insert(r: { id: string; weekStart: string; note: string | null }, audit: Audit): Promise<boolean>;
}

/** O que o casco de toda tela da equipe lê, numa consulta só (spec 020, FR-003). */
export type ShellRow = {
  name: string;
  timezone: string;
  /** Modo de conta (spec 021), na mesma consulta. */
  tabMode: TabMode;
  /** Só com `stock`. */
  reorderCount: number | null;
  negativeCount: number | null;
  /** Só com `reviews`: semanas com exceção sem revisão, inclusive a atual. */
  unreviewedWeeks: string[] | null;
  /** Só com `cards`: modo Comanda sem nenhuma comanda criada. */
  noCards: boolean | null;
};

export interface ShellRepo {
  read(parts: { stock: boolean; reviews: boolean; cards: boolean }): Promise<ShellRow | null>;
}

/**
 * O que o carimbo de uma tela cobre (spec 020, US4). `lateBefore`: pedido na cozinha enviado antes
 * disto está atrasado; o carimbo muda quando um pedido passa a atrasado.
 */
export type StampParts =
  | { kind: "kitchen"; lateBefore: Date }
  | { kind: "ready" }
  | { kind: "staff" }
  | { kind: "cash" }
  | { kind: "tab"; tabId: string };

export interface ScreenStampRepo {
  /** Texto curto que muda quando muda o que a tela mostra; null quando a conta não existe. */
  read(parts: StampParts): Promise<string | null>;
}

export type Repos = AccessRepos &
  CatalogRepos &
  SupplierRepos &
  OrderingRepos &
  BillingRepos &
  CashRepos &
  MenuRepos & {
    audit: AuditRepo;
    exceptionReviews: ExceptionReviewRepo;
    shell: ShellRepo;
    stamps: ScreenStampRepo;
  };

/** Consultas que atravessam restaurantes antes de saber qual é o do usuário. */
export interface GlobalLookups {
  /** Membro do usuário com os papéis, numa consulta só (spec 012, R4). */
  membershipForUser(
    userId: string,
  ): Promise<{ restaurantId: string; membershipId: string; active: boolean; roles: Role[] } | null>;
  invitationByTokenHash(hash: string): Promise<{ restaurantId: string; invitationId: string } | null>;
  userIdByEmail(email: string): Promise<string | null>;
  /** Mesa pelo token do QR code (spec 009). Devolve só o mínimo. */
  tableByQrToken(token: string): Promise<{ restaurantId: string; tableId: string; active: boolean } | null>;
  /** Acesso ao cardápio pelo hash do cookie (spec 009). */
  menuAccessByTokenHash(
    hash: string,
  ): Promise<{ restaurantId: string; menuAccessId: string; kind: MenuAccessKind } | null>;
  /** Restaurante e mesa pelo link do tablet (spec 016). */
  tableByTabletToken(
    token: string,
  ): Promise<{ restaurantId: string; tableId: string; active: boolean } | null>;
  /** Restaurante e comanda pelo código do QR code da comanda (spec 021). Devolve só o mínimo. */
  tabCardByQrToken(token: string): Promise<{ restaurantId: string; cardId: string; active: boolean } | null>;
}

/** De onde veio o erro (spec 027): o `routeType` do Next ou o navegador. */
export type ErrorKind = "action" | "route" | "render" | "proxy" | "browser";

/** Erro já limpo (spec 027, US3): pode sair do servidor. */
export type ErrorReport = {
  kind: ErrorKind;
  /** Padrão da rota (`/c/[code]`) ou caminho limpo. */
  screen: string;
  restaurantId: string | null;
  name: string;
  message: string;
  stack: string | null;
  /** Erro do botão de teste do gerente. */
  test: boolean;
};

/** Para onde vai o erro: Sentry em produção, arquivo nos testes ponta a ponta, log no resto. */
export interface ErrorReporter {
  report(r: ErrorReport): Promise<void>;
}

export type Deps = {
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  auth: AuthService;
  emailSends: EmailSendLog;
  tokens: TokenService;
  qr: QrRenderer;
  /** Fotos do cardápio (spec 013). */
  photos: { processor: PhotoProcessor; storage: PhotoStorage };
  global: GlobalLookups;
  /** Limites de tentativas das telas públicas (spec 023). */
  attempts: AttemptLimiter;
  appUrl: string;
  /** Roda `fn` numa transação do restaurante. Se `fn` devolver erro, a transação é desfeita. */
  tenant<T>(restaurantId: string, fn: (repos: Repos) => Promise<Result<T>>): Promise<Result<T>>;
};
