"use server";

import { revalidatePath } from "next/cache";
import { serverDeps } from "@/infra/server";
import { setTabMode } from "@/application/ordering/tab-mode";
import { withContext, type ActionState } from "./_session";

/** Modo de conta e comandas (spec 021). */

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
