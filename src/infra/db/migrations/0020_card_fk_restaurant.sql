-- Validação da 021, achado 4: a chave estrangeira não passa pelo RLS, então a de antes aceitava conta,
-- acesso ou pedido de um restaurante com a comanda de outro. Com o restaurante na chave, o banco recusa.
-- O índice único vem antes: é o alvo das chaves novas.
CREATE UNIQUE INDEX "tab_cards_id_restaurant" ON "tab_cards" USING btree ("id","restaurant_id");--> statement-breakpoint
ALTER TABLE "menu_accesses" DROP CONSTRAINT "menu_accesses_card_id_tab_cards_id_fk";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT "orders_card_id_tab_cards_id_fk";--> statement-breakpoint
ALTER TABLE "table_tabs" DROP CONSTRAINT "table_tabs_card_id_tab_cards_id_fk";--> statement-breakpoint
ALTER TABLE "menu_accesses" ADD CONSTRAINT "menu_accesses_card_fk" FOREIGN KEY ("card_id","restaurant_id") REFERENCES "public"."tab_cards"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_card_fk" FOREIGN KEY ("card_id","restaurant_id") REFERENCES "public"."tab_cards"("id","restaurant_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_tabs" ADD CONSTRAINT "table_tabs_card_fk" FOREIGN KEY ("card_id","restaurant_id") REFERENCES "public"."tab_cards"("id","restaurant_id") ON DELETE no action ON UPDATE no action;
