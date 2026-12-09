"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { serverDeps } from "@/infra/server";
import { authErrorCode } from "@/infra/auth/auth-errors";
import { signUpRestaurant } from "@/application/access/sign-up-restaurant";
import { resendEmailConfirmation } from "@/application/access/email-confirmation";
import { guardByIp, guardPasswordResetRequest, guardSignIn } from "@/application/access/attempt-guard";
import { requestOrigin, toState, type ActionState } from "./_session";
import { err, ok } from "@/domain/shared/result";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Cria a conta e não entra: a tela mostra "Confira seu e-mail" com o endereço (spec 025, US1). */
export async function signUpAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState<{ email: string }>> {
  const deps = serverDeps();
  const origin = await requestOrigin();
  // Erro de digitação devolve a vez; e-mail já cadastrado conta (spec 023, US3).
  const r = await guardByIp(
    deps,
    "signUpByIp",
    origin.ip ?? null,
    () =>
      signUpRestaurant(
        deps,
        {
          restaurantName: text(form, "restaurantName"),
          userName: text(form, "userName"),
          email: text(form, "email"),
          password: text(form, "password"),
        },
        origin,
      ),
    { refundWhen: ["VALIDATION", "WEAK_PASSWORD"] },
  );
  if (!r.ok) return toState(r);
  return toState(ok({ email: text(form, "email").trim().toLowerCase() }));
}

/** Botão **Reenviar e-mail** (rota pública, spec 025, US3). */
export async function resendEmailConfirmationAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return toState(await resendEmailConfirmation(serverDeps(), text(form, "email")));
}

export async function signInAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const deps = serverDeps();
  const h = await headers();
  const email = text(form, "email").trim().toLowerCase();
  // Senha errada e e-mail sem conta: mesma mensagem e mesmo limite (spec 023, US1).
  let notVerified = false;
  const r = await guardSignIn(deps, { email, ip: (await requestOrigin()).ip ?? null }, async () => {
    try {
      await deps.betterAuth.api.signInEmail({
        body: { email, password: text(form, "password") },
        headers: h,
      });
      return true;
    } catch (e) {
      const code = authErrorCode(e);
      // Senha certa, e-mail sem confirmar (spec 025, US1): não conta como senha errada, e o Better
      // Auth já mandou um link novo, dentro do limite de 5 em 30 dias.
      if (code === "EMAIL_NOT_VERIFIED") {
        notVerified = true;
        return true;
      }
      if (code !== null) return false;
      throw e;
    }
  });
  if (!r.ok) return toState(r);
  if (notVerified) return toState(err("EMAIL_NOT_VERIFIED"));
  // A primeira tela depende do papel (garçom não vê o estoque).
  redirect("/");
}

export async function signOutAction() {
  await serverDeps().betterAuth.api.signOut({ headers: await headers() });
  redirect("/entrar");
}

export async function requestPasswordResetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const deps = serverDeps();
  const email = text(form, "email").trim().toLowerCase();
  // Sempre a mesma resposta, exista o e-mail ou não; no máximo 3 e-mails por hora para o mesmo
  // endereço (spec 023, US2). O envio sai depois da resposta (`backgroundTasks` em auth.ts).
  const r = await guardPasswordResetRequest(
    deps,
    { email, ip: (await requestOrigin()).ip ?? null },
    async () => {
      await deps.betterAuth.api.requestPasswordReset({ body: { email, redirectTo: "/redefinir-senha" } });
    },
  );
  return toState(r);
}

export async function resetPasswordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const password = text(form, "password");
  if (password.length < 8) return toState(err("WEAK_PASSWORD", "password"));
  const deps = serverDeps();
  // `false`: link inválido ou vencido. Redefinir encerra as outras sessões (auth.ts, spec 023).
  const r = await guardByIp(deps, "resetByIp", (await requestOrigin()).ip ?? null, async () => {
    try {
      await deps.betterAuth.api.resetPassword({
        body: { newPassword: password, token: text(form, "token") },
      });
      return ok(true);
    } catch (e) {
      if (authErrorCode(e) !== null) return ok(false);
      throw e;
    }
  });
  if (!r.ok) return toState(r);
  if (!r.value)
    return {
      ok: false,
      error: { code: "INVITATION_INVALID", message: "Link inválido ou expirado. Peça um novo." },
      at: Date.now(),
    };
  redirect("/entrar?senha-redefinida=1");
}
