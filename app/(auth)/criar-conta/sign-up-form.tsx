"use client";

import { useFormAction } from "@/components/forms/use-form-action";
import { signUpAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FormError, fieldError } from "@/components/forms/form-error";
import { PageHeader } from "@/components/layout/page-header";
import { TextLink } from "@/components/ui/text-link";
import { CheckEmail } from "./check-email";

/** Cadastro do restaurante; depois de criar, "Confira seu e-mail" (spec 025, US1). */
export function SignUpForm() {
  const { state, pending, formProps } = useFormAction(signUpAction);
  const error = state && !state.ok ? state.error : null;
  if (state?.ok) return <CheckEmail email={(state.data as { email: string }).email} />;
  return (
    <>
      <PageHeader
        title="Criar conta do restaurante"
        description="Você entra como gerente e depois convida a equipe."
      />
      <form {...formProps} className="grid gap-4">
        <FormError error={error} />
        <Field
          label="Nome do restaurante"
          htmlFor="restaurantName"
          error={fieldError(error, "restaurantName")}
        >
          <Input id="restaurantName" name="restaurantName" required minLength={2} maxLength={120} />
        </Field>
        <Field label="Seu nome" htmlFor="userName" error={fieldError(error, "userName")}>
          <Input id="userName" name="userName" autoComplete="name" required minLength={2} />
        </Field>
        <Field label="E-mail" htmlFor="email" error={fieldError(error, "email")}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field
          label="Senha"
          htmlFor="password"
          hint="Pelo menos 8 caracteres."
          error={fieldError(error, "password")}
        >
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Criando…" : "Criar conta"}
        </Button>
      </form>
      <p className="text-sm">
        Já tem conta? <TextLink href="/entrar">Entrar</TextLink>
      </p>
    </>
  );
}
