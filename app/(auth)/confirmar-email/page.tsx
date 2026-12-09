import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "@/actions/_session";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: "Confirmar e-mail" };

/**
 * Para onde o link de confirmação leva (spec 025, R5). Confirmou e entrou: vai para a primeira tela.
 * Link vencido ou adulterado volta com `?error=`. Link de e-mail já confirmado chega sem sessão.
 */
export default async function Page({ searchParams }: PageProps<"/confirmar-email">) {
  const sp = await searchParams;
  if (!sp.error && (await currentUser())) redirect("/");
  return (
    <>
      <PageHeader title="Confirmar e-mail" />
      {sp.error ? (
        <Alert>
          Link inválido ou vencido. Para receber outro, entre com seu e-mail e senha: mandamos um link novo.
        </Alert>
      ) : (
        <Alert tone="success">E-mail confirmado. Entre com seu e-mail e senha.</Alert>
      )}
      <TextLink href="/entrar" className="text-sm">
        Ir para entrar
      </TextLink>
    </>
  );
}
