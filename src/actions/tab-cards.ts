"use server";

import { revalidatePath } from "next/cache";
import { serverDeps } from "@/infra/server";
import { setTabMode } from "@/application/ordering/tab-mode";
import { createCards, rotateCardQr, setCardActive } from "@/application/ordering/tab-cards";
import { withContext, type ActionState } from "./_session";

/** Modo de conta e comandas (spec 021). */

const PATH = "/pedidos/comandas";
const meta = (form: FormData) => ({
  id: String(form.get("id") ?? ""),
  version: Number.parseInt(String(form.get("version") ?? "0"), 10),
});
/** Número digitado: só dígitos; o resto vira NaN e o caso de uso recusa a faixa. */
const int = (v: FormDataEntryValue | null) => {
  const text = String(v ?? "").trim();
  return /^\d+$/.test(text) ? Number.parseInt(text, 10) : Number.NaN;
};

export async function setTabModeAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await withContext((ctx) =>
    setTabMode(serverDeps(), ctx, {
      mode: String(form.get("mode") ?? ""),
      version: Number.parseInt(String(form.get("version") ?? "0"), 10),
    }),
  );
  // O modo muda o menu, o Caixa, o Lançar pedido e o cardápio: todas as telas da equipe.
  if (state?.ok) revalidatePath("/", "layout");
  return state;
}

export async function createCardsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await withContext((ctx) =>
    createCards(serverDeps(), ctx, { from: int(form.get("from")), to: int(form.get("to")) }),
  );
  if (state?.ok) revalidatePath(PATH);
  return state;
}

export async function rotateCardQrAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await withContext((ctx) => rotateCardQr(serverDeps(), ctx, meta(form)));
  if (state?.ok) revalidatePath(PATH);
  return state;
}

export async function setCardActiveAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await withContext((ctx) =>
    setCardActive(serverDeps(), ctx, { ...meta(form), active: form.get("active") === "true" }),
  );
  if (state?.ok) revalidatePath(PATH);
  return state;
}
