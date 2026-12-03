CREATE TYPE "public"."tab_mode" AS ENUM('TABLE', 'CARD');--> statement-breakpoint
ALTER TYPE "public"."menu_access_end_reason" ADD VALUE 'MODE_CHANGED';--> statement-breakpoint
ALTER TYPE "public"."menu_access_end_reason" ADD VALUE 'CARD_ROTATED';--> statement-breakpoint
CREATE TABLE "tab_cards" (
	"id" uuid PRIMARY KEY NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"number" integer NOT NULL,
	"qr_token" text NOT NULL,
	"qr_rotated_at" timestamp with time zone NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "tab_cards_number_range" CHECK (number between 1 and 9999)
);
--> statement-breakpoint
ALTER TABLE "menu_accesses" ALTER COLUMN "table_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "table_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "table_tabs" ALTER COLUMN "table_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "tab_mode" "tab_mode" DEFAULT 'TABLE' NOT NULL;--> statement-breakpoint
ALTER TABLE "menu_accesses" ADD COLUMN "card_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "card_id" uuid;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "card_id" uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "tab_cards_number" ON "tab_cards" USING btree ("restaurant_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "tab_cards_qr_token" ON "tab_cards" USING btree ("qr_token");--> statement-breakpoint
ALTER TABLE "menu_accesses" ADD CONSTRAINT "menu_accesses_card_id_tab_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."tab_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_card_id_tab_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."tab_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_card_id_tab_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."tab_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_accesses_card" ON "menu_accesses" USING btree ("restaurant_id","card_id","expires_at") WHERE card_id is not null;--> statement-breakpoint
CREATE INDEX "orders_card_day" ON "orders" USING btree ("restaurant_id","card_id","business_day") WHERE card_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "table_tabs_one_open_card" ON "table_tabs" USING btree ("restaurant_id","card_id") WHERE status = 'OPEN' and card_id is not null;--> statement-breakpoint
CREATE INDEX "table_tabs_card" ON "table_tabs" USING btree ("restaurant_id","card_id","closed_day") WHERE card_id is not null;--> statement-breakpoint
ALTER TABLE "menu_accesses" ADD CONSTRAINT "menu_accesses_owner" CHECK ((kind = 'QR' and num_nonnulls(table_id, card_id) = 1) or (kind = 'TABLET' and table_id is not null and card_id is null));--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_owner_shape" CHECK (table_id is not null or (card_id is not null and source = 'QR'));--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_one_owner" CHECK (num_nonnulls(table_id, card_id) = 1);--> statement-breakpoint
-- Comanda (spec 021): a aplicação cria, troca o QR code e inativa; não apaga. RLS por restaurante.
GRANT SELECT, INSERT, UPDATE ON tab_cards TO app_user;--> statement-breakpoint
ALTER TABLE tab_cards ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON tab_cards
  USING (restaurant_id = app_current_restaurant()) WITH CHECK (restaurant_id = app_current_restaurant());--> statement-breakpoint
-- A comanda não some e não troca de número nem de restaurante; o código, a situação e a versão mudam.
CREATE FUNCTION app_tab_card_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'APPEND_ONLY: % não aceita %', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.id, NEW.restaurant_id, NEW.created_at, NEW.created_by, NEW.number)
     IS DISTINCT FROM
     (OLD.id, OLD.restaurant_id, OLD.created_at, OLD.created_by, OLD.number) THEN
    RAISE EXCEPTION 'APPEND_ONLY: tab_cards só muda o código, a situação e a versão' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER tab_cards_fixed BEFORE UPDATE OR DELETE ON tab_cards
  FOR EACH ROW EXECUTE FUNCTION app_tab_card_fixed();--> statement-breakpoint
-- A conta também não troca de comanda (spec 021).
CREATE OR REPLACE FUNCTION app_tab_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'APPEND_ONLY: % não aceita %', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.id, NEW.restaurant_id, NEW.created_at, NEW.created_by, NEW.table_id, NEW.card_id, NEW.opened_at,
      NEW.service_rate)
     IS DISTINCT FROM
     (OLD.id, OLD.restaurant_id, OLD.created_at, OLD.created_by, OLD.table_id, OLD.card_id, OLD.opened_at,
      OLD.service_rate) THEN
    RAISE EXCEPTION 'APPEND_ONLY: table_tabs só muda a situação, a taxa tirada e o fechamento' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
-- O pedido também não troca de comanda (spec 021).
CREATE OR REPLACE FUNCTION app_order_status_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'APPEND_ONLY: % não aceita %', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.id, NEW.restaurant_id, NEW.created_at, NEW.created_by, NEW.table_id, NEW.card_id, NEW.menu_access_id,
      NEW.client_request_id, NEW.business_day, NEW.number, NEW.total, NEW.submitted_at, NEW.tab_id,
      NEW.source, NEW.placed_by)
     IS DISTINCT FROM
     (OLD.id, OLD.restaurant_id, OLD.created_at, OLD.created_by, OLD.table_id, OLD.card_id, OLD.menu_access_id,
      OLD.client_request_id, OLD.business_day, OLD.number, OLD.total, OLD.submitted_at, OLD.tab_id,
      OLD.source, OLD.placed_by) THEN
    RAISE EXCEPTION 'APPEND_ONLY: orders só muda a situação' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
-- O acesso também não troca de comanda (spec 021).
CREATE OR REPLACE FUNCTION app_menu_access_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'APPEND_ONLY: % não aceita %', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
  END IF;
  IF (NEW.id, NEW.restaurant_id, NEW.created_at, NEW.created_by, NEW.table_id, NEW.card_id, NEW.token_hash,
      NEW.opened_at, NEW.expires_at, NEW.kind, NEW.ip, NEW.user_agent)
     IS DISTINCT FROM
     (OLD.id, OLD.restaurant_id, OLD.created_at, OLD.created_by, OLD.table_id, OLD.card_id, OLD.token_hash,
      OLD.opened_at, OLD.expires_at, OLD.kind, OLD.ip, OLD.user_agent) THEN
    RAISE EXCEPTION 'APPEND_ONLY: menu_accesses só muda o fim e o sinal de vida' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
-- Rota pública da comanda (ADR 0005): só restaurante, comanda e situação, pelo código do QR code.
CREATE FUNCTION app_tab_card_by_qr_token(p_token text)
  RETURNS TABLE (restaurant_id uuid, card_id uuid, active boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.restaurant_id, c.id, c.active FROM tab_cards c WHERE c.qr_token = p_token
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_tab_card_by_qr_token(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_tab_card_by_qr_token(text) TO app_user;
