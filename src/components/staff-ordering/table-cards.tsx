import type { StaffCardView } from "@/application/ordering/staff-orders";
import { brl } from "@/components/ordering/format";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/components/ui/link";

/**
 * As comandas que pediram na mesa, com a conta de cada uma (spec 021, US3-7). Desenhado no servidor e
 * entregue pronto aos pedidos da mesa: o JavaScript do Lançar pedido não leva esta parte, que só o
 * modo Comanda mostra (validação da 021, B8.1).
 */
export function TableCards({ cards }: { cards: readonly StaffCardView[] }) {
  return (
    <section className="grid gap-2 rounded-xl border border-border bg-card p-4">
      <h2 className="font-semibold">Comandas nesta mesa</h2>
      <ul aria-label="Comandas nesta mesa" className="grid gap-2">
        {cards.map((c) => (
          <li key={c.tabId} className="flex flex-wrap items-center justify-between gap-2">
            <span>{`${c.label} · ${brl(c.total)}`}</span>
            <Link
              href={`/caixa/${c.tabId}`}
              aria-label={`Ver conta da ${c.label}`}
              className={buttonVariants({ variant: "outline", size: "lg" })}
            >
              Ver conta
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
