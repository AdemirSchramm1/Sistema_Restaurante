"use client";

import type { ActionState } from "@/actions/_session";
import { useFormAction } from "@/components/forms/use-form-action";
import { FormError } from "@/components/forms/form-error";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { numberRanges } from "@/domain/ordering/tab-card";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;
type Created = { created: number[]; existing: number[] };

/** "50 comandas criadas." / "10 comandas criadas. Já existiam: 45 a 50." */
function doneText({ created, existing }: Created): string {
  const made =
    created.length === 0
      ? "Nenhuma comanda nova"
      : created.length === 1
        ? "1 comanda criada"
        : `${created.length} comandas criadas`;
  return existing.length ? `${made}. Já existiam: ${numberRanges(existing)}.` : `${made}.`;
}

/** "Criar comandas" de um número a outro (spec 021, US2-1); diz quantas criou e quais já existiam. */
export function CardRangeForm({ action }: { action: Action }) {
  const { state, pending, saved, formProps } = useFormAction(action, { resetOnSuccess: true });
  const done = saved && state?.ok ? (state.data as Created) : null;
  return (
    <form {...formProps} className="flex flex-wrap items-end gap-2" aria-label="Criar comandas">
      <div className="grid gap-1">
        <Label htmlFor="card-from">Da comanda</Label>
        <Input id="card-from" name="from" inputMode="numeric" size="lg" className="w-24" required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor="card-to">até a comanda</Label>
        <Input id="card-to" name="to" inputMode="numeric" size="lg" className="w-24" required />
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        Criar comandas
      </Button>
      {done && (
        <p role="status" className="basis-full text-sm">
          {doneText(done)}
        </p>
      )}
      {state && !state.ok && (
        <div className="basis-full">
          <FormError error={state.error} />
        </div>
      )}
    </form>
  );
}
