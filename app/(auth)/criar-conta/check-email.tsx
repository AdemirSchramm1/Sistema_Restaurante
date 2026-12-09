"use client";

import { useFormAction } from "@/components/forms/use-form-action";
import { resendEmailConfirmationAction } from "@/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/forms/form-error";
import { PageHeader } from "@/components/layout/page-header";

/** Depois do cadastro: o dono confirma o e-mail antes de entrar (spec 025, US1 e US3). */
export function CheckEmail({ email }: { email: string }) {
  const { state, pending, saved, formProps } = useFormAction(resendEmailConfirmationAction);
  return (
    <>
      <PageHeader
        title="Confira seu e-mail"
        description="Mandamos um link para confirmar o e-mail da conta. Abra o link para entrar."
      />
      <p className="text-sm">
        Enviado para <strong className="break-all">{email}</strong>. O link vale por 24 horas. Se não chegou,
        olhe a caixa de spam.
      </p>
      {saved && <Alert tone="success">Enviamos um novo link para {email}.</Alert>}
      <form {...formProps} className="grid gap-2">
        <FormError error={state && !state.ok ? state.error : null} />
        <input type="hidden" name="email" value={email} />
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Enviando…" : "Reenviar e-mail"}
        </Button>
      </form>
    </>
  );
}
