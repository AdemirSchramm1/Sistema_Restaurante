"use client";

import { useState } from "react";
import type { ActionState } from "@/actions/_session";
import { ActionForm } from "@/components/forms/action-form";
import { Field } from "@/components/forms/form-error";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { brl } from "@/components/ordering/format";
import { REOPEN_REASON_MAX } from "@/domain/billing/tab";
import { serviceCharge } from "@/domain/billing/service-charge";
import {
  checkDiscount,
  checkDiscountFits,
  discountAmount,
  type DiscountKind,
} from "@/domain/billing/discount";
import { d, formatBrDecimal, parseBrDecimal } from "@/domain/shared/decimal";
import { percent } from "./format";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

/** Confirmação de "tirar" que some quando a conta muda (outra versão), como tirar a taxa. */
function useConfirm(version: number) {
  const [confirmingVersion, setConfirmingVersion] = useState<number | null>(null);
  return {
    confirming: confirmingVersion === version,
    ask: () => setConfirmingVersion(version),
    cancel: () => setConfirmingVersion(null),
  };
}

function ReasonField({ id, label, defaultValue }: { id: string; label: string; defaultValue?: string }) {
  return (
    <Field label={label} htmlFor={id}>
      <Textarea
        id={id}
        name="reason"
        required
        maxLength={REOPEN_REASON_MAX}
        rows={2}
        defaultValue={defaultValue}
      />
    </Field>
  );
}

/**
 * Cortesia de uma linha da conta (spec 024, US1): "Cortesia · 1 de 2 · −R$ 34,00 · motivo". Sem
 * ações (conta fechada, ou quem não dá cortesia), só mostra.
 */
export function CourtesyControl({
  tabId,
  version,
  orderId,
  line,
  productName,
  lineQuantity,
  courtesy,
  give,
  remove,
}: {
  tabId: string;
  version: number;
  orderId: string;
  line: number;
  productName: string;
  lineQuantity: number;
  courtesy?: { id: string; quantity: number; amount: string; reason: string };
  give?: Action;
  remove?: Action;
}) {
  // Aberto só na versão em que abriu: deu certo, a conta muda de versão e o formulário fecha.
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const open = openVersion === version;
  const setOpen = (o: boolean) => setOpenVersion(o ? version : null);
  const confirm = useConfirm(version);
  const hidden = { tabId, version };

  if (courtesy) {
    const amount = brl(d(courtesy.amount));
    return (
      <div className="grid gap-1">
        <p className="text-sm font-medium">
          {`Cortesia · ${courtesy.quantity} de ${lineQuantity} · −${amount} · ${courtesy.reason}`}
        </p>
        {remove &&
          (confirm.confirming ? (
            <ActionForm
              action={remove}
              hidden={{ ...hidden, courtesyId: courtesy.id }}
              submitLabel="Sim, tirar a cortesia"
              variant="destructive"
              size="lg"
              className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3"
              aria-label={`Tirar cortesia: ${productName}`}
            >
              <p className="basis-full text-sm">{`Tirar a cortesia de ${amount}?`}</p>
              <Button type="button" size="lg" variant="ghost" onClick={confirm.cancel}>
                Voltar
              </Button>
            </ActionForm>
          ) : (
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="justify-self-start"
              aria-label={`Tirar cortesia: ${productName}`}
              onClick={confirm.ask}
            >
              Tirar cortesia
            </Button>
          ))}
      </div>
    );
  }
  if (!give) return null;
  if (!open)
    return (
      <Button
        type="button"
        size="lg"
        variant="outline"
        className="justify-self-start"
        aria-label={`Cortesia: ${productName}`}
        onClick={() => setOpen(true)}
      >
        Cortesia
      </Button>
    );
  const prefix = `courtesy-${orderId}-${line}`;
  return (
    <ActionForm
      action={give}
      hidden={{ ...hidden, orderId, line }}
      submitLabel="Dar cortesia"
      size="lg"
      className="grid gap-2 rounded-md border border-border p-3"
      aria-label={`Cortesia: ${productName}`}
    >
      {lineQuantity > 1 ? (
        <Field label="Quantidade" htmlFor={`${prefix}-qty`} hint={`De 1 a ${lineQuantity}.`}>
          <Input
            size="lg"
            id={`${prefix}-qty`}
            name="quantity"
            type="number"
            inputMode="numeric"
            min={1}
            max={lineQuantity}
            defaultValue={lineQuantity}
            className="w-28"
          />
        </Field>
      ) : (
        <input type="hidden" name="quantity" value={1} />
      )}
      <ReasonField id={`${prefix}-reason`} label="Motivo da cortesia" />
      <Button type="button" size="lg" variant="ghost" onClick={() => setOpen(false)}>
        Voltar
      </Button>
    </ActionForm>
  );
}

type DiscountTab = {
  id: string;
  version: number;
  subtotal: string;
  courtesy?: string;
  paid: string;
  serviceRate: string | null;
  serviceWaived: boolean;
  discount?: string;
  discountRule?: { kind: DiscountKind; value: string; reason: string };
};

/**
 * Novo total com o desconto digitado (US2-1): desconto sobre o subtotal menos as cortesias, taxa
 * sobre o que sobra. Nulo enquanto o valor não vale.
 */
export function discountPreview(tab: DiscountTab, kind: DiscountKind, raw: string): string | null {
  const parsed = parseBrDecimal(raw.replace(/^R\$\s*/, "").replace("%", ""));
  if (!parsed.ok) return null;
  const discount = checkDiscount({ kind, value: parsed.value });
  if (!discount.ok) return null;
  const base = d(tab.subtotal).minus(d(tab.courtesy ?? "0"));
  if (!checkDiscountFits(base, discount.value).ok) return null;
  const charged = base.minus(discountAmount(base, discount.value));
  const rate = tab.serviceRate === null ? null : d(tab.serviceRate);
  return charged.plus(serviceCharge(charged, rate, tab.serviceWaived)).toFixed(2);
}

const valueText = (kind: DiscountKind, value: string) =>
  formatBrDecimal(d(value), { minPlaces: kind === "AMOUNT" ? 2 : 0, maxPlaces: 2 });

function DiscountForm({ tab, set, onBack }: { tab: DiscountTab; set: Action; onBack: () => void }) {
  const rule = tab.discountRule;
  const [kind, setKind] = useState<DiscountKind>(rule?.kind ?? "AMOUNT");
  const [value, setValue] = useState(rule ? valueText(rule.kind, rule.value) : "");
  const preview = discountPreview(tab, kind, value);
  return (
    <ActionForm
      action={set}
      hidden={{ tabId: tab.id, version: tab.version }}
      submitLabel="Confirmar desconto"
      size="lg"
      className="grid gap-3"
      aria-label="Desconto da conta"
    >
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-sm font-medium">Tipo</legend>
        {(
          [
            ["AMOUNT", "Em R$"],
            ["PERCENT", "Em %"],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="inline-flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name="kind"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="size-5 accent-primary"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <Field label="Desconto" htmlFor="discount-value">
        <Input
          size="lg"
          id="discount-value"
          name="value"
          inputMode="decimal"
          className="w-36"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>
      {preview && <p className="font-medium">{`Novo total: ${brl(d(preview))}`}</p>}
      <ReasonField id="discount-reason" label="Motivo do desconto" defaultValue={rule?.reason} />
      <Button type="button" size="lg" variant="ghost" onClick={onBack}>
        Voltar
      </Button>
    </ActionForm>
  );
}

/** Desconto da conta (spec 024, US2): dar, trocar e tirar, com motivo e prévia do total. */
export function DiscountPanel({ tab, set, remove }: { tab: DiscountTab; set: Action; remove: Action }) {
  const [openVersion, setOpenVersion] = useState<number | null>(null);
  const open = openVersion === tab.version;
  const setOpen = (o: boolean) => setOpenVersion(o ? tab.version : null);
  const confirm = useConfirm(tab.version);
  const rule = tab.discountRule;
  if (open) return <DiscountForm tab={tab} set={set} onBack={() => setOpen(false)} />;
  if (!rule)
    return (
      <Button
        type="button"
        size="lg"
        variant="outline"
        className="justify-self-start"
        onClick={() => setOpen(true)}
      >
        Dar desconto
      </Button>
    );
  const amount = brl(d(tab.discount ?? "0"));
  const text =
    rule.kind === "PERCENT"
      ? `Desconto de ${percent(rule.value)} (${amount}) · ${rule.reason}`
      : `Desconto de ${amount} · ${rule.reason}`;
  return (
    <div className="grid gap-2">
      <p className="font-medium">{text}</p>
      {confirm.confirming ? (
        <ActionForm
          action={remove}
          hidden={{ tabId: tab.id, version: tab.version }}
          submitLabel="Sim, tirar o desconto"
          variant="destructive"
          size="lg"
          className="flex flex-wrap items-center gap-2 rounded-md border border-border p-3"
          aria-label="Tirar desconto"
        >
          <p className="basis-full text-sm">{`Tirar o desconto de ${amount} desta conta?`}</p>
          <Button type="button" size="lg" variant="ghost" onClick={confirm.cancel}>
            Voltar
          </Button>
        </ActionForm>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="lg" variant="outline" onClick={() => setOpen(true)}>
            Trocar desconto
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={confirm.ask}>
            Tirar desconto
          </Button>
        </div>
      )}
    </div>
  );
}

/** Desconto máximo do caixa (spec 024, US3), só para o gerente, junto da taxa de serviço. */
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
