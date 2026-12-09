-- Spec 025 (ADR 0008): o dono confirma o e-mail no cadastro.
--
-- Registro dos e-mails de confirmação enviados, por endereço, para o limite de 5 em 30 dias. Só
-- inserção (a aplicação não edita nem apaga). Global: o e-mail sai antes de a pessoa entrar.
CREATE TYPE "public"."email_send_kind" AS ENUM('CONFIRMATION');--> statement-breakpoint
CREATE TABLE "email_sends" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"kind" "email_send_kind" NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "email_sends_email_kind_sent_at" ON "email_sends" USING btree ("email","kind","sent_at");--> statement-breakpoint
GRANT SELECT, INSERT ON email_sends TO app_user;--> statement-breakpoint
-- O login passa a exigir e-mail confirmado. Quem já existe (convidados aceitos e donos de antes da
-- 025) fica confirmado, senão ninguém antigo entraria. Aplicar antes de publicar o código novo.
UPDATE "users" SET "email_verified" = true WHERE NOT "email_verified";
