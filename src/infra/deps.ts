import { v7 as uuidv7 } from "uuid";
import type { BetterAuthPlugin } from "better-auth";
import type { Clock, Deps, GlobalLookups, Mailer, Repos } from "@/application/ports";
import type { Result } from "@/domain/shared/result";
import type { Role } from "@/domain/access/permissions";
import { withTenantTx, type Db, type Tx } from "./db/db";
import { auditRepository } from "./db/repositories/audit-repository";
import { exceptionReviewRepository } from "./db/repositories/exception-review-repository";
import {
  invitationRepository,
  memberRepository,
  restaurantRepository,
} from "./db/repositories/access-repositories";
import { groupRepository } from "./db/repositories/group-repository";
import { itemRepository } from "./db/repositories/item-repository";
import { recipeRepository } from "./db/repositories/recipe-repository";
import { movementRepository } from "./db/repositories/movement-repository";
import { supplierRepository } from "./db/repositories/supplier-repository";
import { reportRepository } from "./db/repositories/report-repository";
import { shellRepository } from "./db/repositories/shell-repository";
import { screenStampRepository } from "./db/repositories/screen-stamp-repository";
import {
  diningTableRepository,
  menuAccessRepository,
  menuRepository,
  orderChoicesRepository,
  orderingSettingsRepository,
  orderRepository,
} from "./db/repositories/ordering-repository";
import { addonRepository, customizationRepository } from "./db/repositories/addon-repository";
import { tabCardRepository } from "./db/repositories/tab-card-repository";
import { billingSettingsRepository, tabRepository } from "./db/repositories/billing-repository";
import { cashSessionRepository } from "./db/repositories/cash-repository";
import { salesRepository } from "./db/repositories/sales-repository";
import { menuBoardRepository } from "./db/repositories/menu-repository";
import { publicOrderingLookups } from "./db/public-ordering";
import { createAuth, type Auth } from "./auth/auth";
import { betterAuthService } from "./auth/auth-service";
import { pgAttemptLimiter } from "./rate-limit/pg-attempt-limiter";
import { cryptoTokens } from "./tokens";
import { emailSendLog } from "./db/repositories/email-send-log";
import { deliverEmailConfirmation } from "@/application/access/email-confirmation";
import { qrSvg } from "./qr";

class Rollback<T> extends Error {
  constructor(readonly result: Result<T>) {
    super("rollback");
  }
}

export const systemClock: Clock = { now: () => new Date() };
export const uuidIds = { next: () => uuidv7() };

function repos(tx: Tx, restaurantId: string, clock: Clock): Repos {
  return {
    audit: auditRepository(tx, restaurantId, uuidIds, clock),
    exceptionReviews: exceptionReviewRepository(tx, restaurantId),
    shell: shellRepository(tx, restaurantId),
    stamps: screenStampRepository(tx, restaurantId),
    restaurants: restaurantRepository(tx, restaurantId),
    members: memberRepository(tx, restaurantId, uuidIds.next),
    invitations: invitationRepository(tx, restaurantId),
    groups: groupRepository(tx, restaurantId),
    items: itemRepository(tx, restaurantId),
    recipes: recipeRepository(tx, restaurantId),
    movements: movementRepository(tx, restaurantId),
    suppliers: supplierRepository(tx, restaurantId),
    reports: reportRepository(tx, restaurantId),
    tables: diningTableRepository(tx, restaurantId),
    tabCards: tabCardRepository(tx, restaurantId),
    menuAccesses: menuAccessRepository(tx, restaurantId),
    orderingSettings: orderingSettingsRepository(tx, restaurantId),
    orders: orderRepository(tx, restaurantId, uuidIds.next),
    menu: menuRepository(tx),
    addons: addonRepository(tx, restaurantId),
    customization: customizationRepository(tx, restaurantId, uuidIds.next),
    orderChoices: orderChoicesRepository(tx),
    tabs: tabRepository(tx, restaurantId, uuidIds.next),
    billingSettings: billingSettingsRepository(tx, restaurantId),
    cashSessions: cashSessionRepository(tx, restaurantId),
    sales: salesRepository(tx, restaurantId),
    menuBoard: menuBoardRepository(tx, restaurantId),
  };
}

function globalLookups(db: Db): GlobalLookups {
  return {
    async membershipForUser(userId) {
      const r = await db.$client.query<{
        restaurant_id: string;
        membership_id: string;
        active: boolean;
        roles: Role[];
      }>("select * from app_membership_for_user($1)", [userId]);
      const row = r.rows[0];
      return row
        ? {
            restaurantId: row.restaurant_id,
            membershipId: row.membership_id,
            active: row.active,
            roles: row.roles,
          }
        : null;
    },
    async invitationByTokenHash(hash) {
      const r = await db.$client.query<{ restaurant_id: string; invitation_id: string }>(
        "select * from app_invitation_by_token_hash($1)",
        [hash],
      );
      const row = r.rows[0];
      return row ? { restaurantId: row.restaurant_id, invitationId: row.invitation_id } : null;
    },
    async userIdByEmail(email) {
      const r = await db.$client.query<{ id: string }>("select id from users where email = $1", [
        email.trim().toLowerCase(),
      ]);
      return r.rows[0]?.id ?? null;
    },
    ...publicOrderingLookups(db),
  };
}

export type DepsConfig = {
  db: Db;
  mailer: Mailer;
  clock?: Clock;
  appUrl: string;
  authSecret: string;
  authPlugins?: BetterAuthPlugin[];
  /** Tarefas depois da resposta (spec 023): `after()` do Next no servidor. */
  authBackground?: (task: Promise<unknown>) => void;
  photos: Deps["photos"];
};

export function makeDeps(cfg: DepsConfig): Deps & { betterAuth: Auth } {
  const clock = cfg.clock ?? systemClock;
  const attempts = pgAttemptLimiter(cfg.db, clock);
  const emailSends = emailSendLog(cfg.db, clock, uuidIds);
  const betterAuth = createAuth({
    db: cfg.db,
    mailer: cfg.mailer,
    baseURL: cfg.appUrl,
    secret: cfg.authSecret,
    plugins: cfg.authPlugins,
    attempts,
    background: cfg.authBackground,
    sendEmailConfirmation: async (m) => {
      await deliverEmailConfirmation({ emailSends, mailer: cfg.mailer }, m);
    },
  });
  return {
    clock,
    ids: uuidIds,
    mailer: cfg.mailer,
    appUrl: cfg.appUrl,
    auth: betterAuthService(betterAuth, cfg.db),
    emailSends,
    tokens: cryptoTokens,
    qr: { svg: qrSvg },
    photos: cfg.photos,
    global: globalLookups(cfg.db),
    attempts,
    betterAuth,
    async tenant(restaurantId, fn) {
      try {
        return await withTenantTx(cfg.db, restaurantId, async (tx) => {
          const r = await fn(repos(tx, restaurantId, clock));
          if (!r.ok) throw new Rollback(r);
          return r;
        });
      } catch (e) {
        if (e instanceof Rollback) return e.result;
        throw e;
      }
    },
  };
}
