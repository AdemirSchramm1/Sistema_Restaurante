CREATE TYPE "public"."tab_discount_kind" AS ENUM('AMOUNT', 'PERCENT');--> statement-breakpoint
ALTER TYPE "public"."tab_event_kind" ADD VALUE 'COURTESY_GIVEN';--> statement-breakpoint
ALTER TYPE "public"."tab_event_kind" ADD VALUE 'COURTESY_REMOVED';--> statement-breakpoint
ALTER TYPE "public"."tab_event_kind" ADD VALUE 'DISCOUNT_SET';--> statement-breakpoint
ALTER TYPE "public"."tab_event_kind" ADD VALUE 'DISCOUNT_REMOVED';--> statement-breakpoint
CREATE TABLE "tab_courtesies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid,
	"tab_id" uuid NOT NULL,
	"order_line_id" uuid NOT NULL,
	"quantity" smallint NOT NULL,
	"reason" text NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "tab_courtesies_quantity" CHECK (quantity between 1 and 20),
	CONSTRAINT "tab_courtesies_reason" CHECK (char_length(reason) between 1 and 140),
	CONSTRAINT "tab_courtesies_by" CHECK (created_by is not null),
	CONSTRAINT "tab_courtesies_removed" CHECK (num_nonnulls(removed_at, removed_by) in (0, 2))
);
--> statement-breakpoint
ALTER TABLE "tab_events" DROP CONSTRAINT "tab_events_reason";--> statement-breakpoint
ALTER TABLE "table_tabs" DROP CONSTRAINT "table_tabs_total";--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "cashier_discount_limit" numeric(5, 2) DEFAULT '10.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "discount_kind" "tab_discount_kind";--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "discount_value" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "discount_reason" text;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "discount" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD COLUMN "courtesy" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "tab_courtesies" ADD CONSTRAINT "tab_courtesies_tab_id_table_tabs_id_fk" FOREIGN KEY ("tab_id") REFERENCES "public"."table_tabs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tab_courtesies" ADD CONSTRAINT "tab_courtesies_order_line_id_order_lines_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tab_courtesies_tab" ON "tab_courtesies" USING btree ("tab_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tab_courtesies_one_active" ON "tab_courtesies" USING btree ("order_line_id") WHERE removed_at is null;--> statement-breakpoint
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_cashier_discount_limit" CHECK (cashier_discount_limit between 0 and 100);--> statement-breakpoint
ALTER TABLE "tab_events" ADD CONSTRAINT "tab_events_reason" CHECK ((kind::text in ('REOPENED', 'COURTESY_GIVEN', 'DISCOUNT_SET')) = (reason is not null));--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_reductions" CHECK (discount >= 0 and courtesy >= 0);--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_discount" CHECK (num_nonnulls(discount_kind, discount_value, discount_reason) in (0, 3));--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_discount_value" CHECK (discount_value > 0 and (discount_kind <> 'PERCENT' or discount_value <= 100));--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_discount_reason" CHECK (char_length(discount_reason) between 1 and 140);--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_total" CHECK (total = subtotal - courtesy - discount + service_charge);--> statement-breakpoint
-- Cortesia (spec 024): a aplicação dá e marca como tirada; nunca apaga nem muda o que foi dado.
ALTER TABLE tab_courtesies ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY tenant_isolation ON tab_courtesies USING (restaurant_id = app_current_restaurant()) WITH CHECK (restaurant_id = app_current_restaurant());--> statement-breakpoint
GRANT SELECT, INSERT ON tab_courtesies TO app_user;--> statement-breakpoint
GRANT UPDATE (removed_at, removed_by) ON tab_courtesies TO app_user;
