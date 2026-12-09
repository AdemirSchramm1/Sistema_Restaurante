"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { APIError } from "better-auth/api";
import { serverDeps } from "@/infra/server";
import { signUpRestaurant } from "@/application/access/sign-up-restaurant";
import { resendEmailConfirmation } from "@/application/access/email-confirmation";
import { requestOrigin, toState, type ActionState } from "./_session";
import { err, ok } from "@/domain/shared/result";

const text = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Cria a conta e não entra: a tela mostra "Confira seu e-mail" com o endereço (spec 025, US1). */
export async function signUpAction(
  _prev: ActionState,
  form: FormData,
): Promise<ActionState<{ email: string }>> {
  const deps = serverDeps();
  const r = await signUpRestaurant(
    deps,
    {
      restaurantName: text(form, "restaurantName"),
      userName: text(form, "userName"),
      email: text(form, "email"),
      password: text(form, "password"),
    },
    await requestOrigin(),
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
  try {
    await serverDeps().betterAuth.api.signInEmail({
      body: { email: text(form, "email").trim().toLowerCase(), password: text(form, "password") },
      headers: await headers(),
    });
  } catch (e) {
    if (e instanceof APIError) {
      // Senha certa, e-mail sem confirmar: o Better Auth já mandou um link novo, dentro do limite
      // (spec 025, US1). Senha errada não chega aqui: não diz se o e-mail existe.
      if ((e.body as { code?: string } | undefined)?.code === "EMAIL_NOT_VERIFIED")
        return toState(err("EMAIL_NOT_VERIFIED"));
      return {
        ok: false,
        error: { code: "VALIDATION", message: "E-mail ou senha incorretos." },
        at: Date.now(),
      };
    }
    throw e;
  }
  // A primeira tela depende do papel (garçom não vê o estoque).
  redirect("/");
}

export async function signOutAction() {
  await serverDeps().betterAuth.api.signOut({ headers: await headers() });
  redirect("/entrar");
}

export async function requestPasswordResetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  await serverDeps().betterAuth.api.requestPasswordReset({
    body: { email: text(form, "email").trim().toLowerCase(), redirectTo: "/redefinir-senha" },
  });
  // Sempre a mesma resposta, exista o e-mail ou não.
  return { ok: true, data: null, at: Date.now() };
}

export async function resetPasswordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const password = text(form, "password");
  if (password.length < 8) return toState(err("WEAK_PASSWORD", "password"));
  try {
    await serverDeps().betterAuth.api.resetPassword({
      body: { newPassword: password, token: text(form, "token") },
    });
  } catch (e) {
    if (e instanceof APIError)
      return {
        ok: false,
        error: { code: "INVITATION_INVALID", message: "Link inválido ou expirado. Peça um novo." },
        at: Date.now(),
      };
    throw e;
  }
  redirect("/entrar?senha-redefinida=1");
}
