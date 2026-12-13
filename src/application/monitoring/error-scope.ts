import type { Deps } from "../ports";
import { pickMenuCookie, type MenuCookies } from "../ordering/menu-access";

/**
 * Restaurante do erro (spec 027, R3): pelo usuário da equipe ou pelo cookie do cardápio (tablet ou
 * celular). Só roda quando há erro. Sem nada que identifique, `null` ("desconhecido").
 */
export async function errorRestaurant(
  deps: Pick<Deps, "global" | "tokens">,
  input: { userId: string | null; menuCookies: MenuCookies },
): Promise<string | null> {
  if (input.userId) {
    const m = await deps.global.membershipForUser(input.userId);
    if (m) return m.restaurantId;
  }
  const cookie = pickMenuCookie(input.menuCookies);
  if (!cookie) return null;
  return (await deps.global.menuAccessByTokenHash(deps.tokens.hash(cookie)))?.restaurantId ?? null;
}
