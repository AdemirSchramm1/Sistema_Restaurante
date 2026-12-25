"use client";

import type { ActionState } from "@/actions/_session";
import { ActionForm } from "@/components/forms/action-form";
import { Field } from "@/components/forms/form-error";
import { Input } from "@/components/ui/input";
import { d, formatBrDecimal } from "@/domain/shared/decimal";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/**
 * Desconto máximo do caixa (spec 024, US3), só para o gerente, junto da taxa de serviço. Num arquivo
 * só dele: o Caixa mostra este formulário, e o empacotador não corta um arquivo por export; vindo de
 * `discount-forms.tsx`, o desconto e a cortesia da conta aberta iam junto (validação da 021, B8.1).
 */
export function CashierLimitForm({
  limit,
  version,
  action,
}: {
  limit: string;
  version: number;
  action: Action;
}) {
  return (
    <ActionForm
      action={action}
      hidden={{ version }}
      submitLabel="Salvar limite"
      size="lg"
      successMessage="Limite salvo."
      aria-label="Desconto máximo do caixa"
    >
      <Field
        label="Desconto máximo do caixa (%)"
        htmlFor="cashier-discount-limit"
        hint="Cortesias e desconto somados, em % da conta. 0 = o caixa não dá desconto nem cortesia."
      >
        <Input
          size="lg"
          id="cashier-discount-limit"
          name="limit"
          inputMode="decimal"
          className="w-28"
          defaultValue={formatBrDecimal(d(limit), { minPlaces: 0, maxPlaces: 2 })}
        />
      </Field>
    </ActionForm>
  );
}
