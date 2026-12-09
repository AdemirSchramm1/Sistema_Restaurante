import { eq } from "drizzle-orm";
import type { AuthService } from "@/application/ports";
import { err, ok } from "@/domain/shared/result";
import type { Db } from "../db/db";
import { users } from "../db/schema";
import type { Auth } from "./auth";
import { authErrorCode } from "./auth-errors";

export function betterAuthService(auth: Auth, db: Db): AuthService {
  const emailTaken = async (email: string) =>
    (await db.select({ id: users.id }).from(users).where(eq(users.email, email))).length > 0;
  return {
    async createUser({ email, password, name }) {
      const normalized = email.trim().toLowerCase();
      try {
        const r = await auth.api.signUpEmail({ body: { email: normalized, password, name } });
        // Com a confirmação de e-mail ligada (spec 025, R3), e-mail repetido volta como "sucesso" com
        // um usuário inventado, que não existe no banco.
        const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, r.user.id));
        if (!row) return err("EMAIL_IN_USE", "email");
        return ok({ userId: r.user.id });
      } catch (e) {
        const code = authErrorCode(e);
        if (code !== null) {
          if (code.includes("PASSWORD")) return err("WEAK_PASSWORD", "password");
          // Dois cadastros do mesmo e-mail ao mesmo tempo: os dois passam da checagem do Better Auth e
          // o índice único de `users` barra o segundo, que chega como erro genérico (spec 026).
          if (code === "FAILED_TO_CREATE_USER" && (await emailTaken(normalized)))
            return err("EMAIL_IN_USE", "email");
        }
        throw e;
      }
    },
    async deleteUser(userId) {
      await db.delete(users).where(eq(users.id, userId));
    },
    async sendEmailConfirmation(email) {
      await auth.api.sendVerificationEmail({ body: { email: email.trim().toLowerCase() } });
    },
    async markEmailVerified(userId) {
      await db.update(users).set({ emailVerified: true, updatedAt: new Date() }).where(eq(users.id, userId));
    },
  };
}
