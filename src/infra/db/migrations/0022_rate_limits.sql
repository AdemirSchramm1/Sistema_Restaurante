-- Spec 023: contagem de tentativas das telas públicas e da rota /api/auth (força bruta). Global, sem
-- RLS, como users e sessions. Só cria tabela: pode rodar antes do deploy sem quebrar a versão anterior.
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "rate_limits_window_started_at" ON "rate_limits" USING btree ("window_started_at");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limits TO app_user;
