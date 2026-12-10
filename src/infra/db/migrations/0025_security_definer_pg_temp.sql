-- Validação B1.3 (ADR 0004): funções SECURITY DEFINER terminam o search_path em pg_temp.
--
-- Sem pg_temp na lista, o Postgres procura primeiro no esquema temporário da sessão: quem conecta
-- como a aplicação criava uma tabela temporária com o nome da tabela lida (tab_cards, por exemplo)
-- e a função, rodando como dono, devolvia a linha forjada. Com pg_temp no fim, os nomes curtos
-- acham sempre a tabela de public. Só muda a configuração; o corpo das funções fica igual.
ALTER FUNCTION app_membership_for_user(uuid) SET search_path = public, pg_temp;--> statement-breakpoint
ALTER FUNCTION app_invitation_by_token_hash(text) SET search_path = public, pg_temp;--> statement-breakpoint
ALTER FUNCTION app_table_by_qr_token(text) SET search_path = public, pg_temp;--> statement-breakpoint
ALTER FUNCTION app_table_by_tablet_token(text) SET search_path = public, pg_temp;--> statement-breakpoint
ALTER FUNCTION app_menu_access_by_token_hash(text) SET search_path = public, pg_temp;--> statement-breakpoint
ALTER FUNCTION app_tab_card_by_qr_token(text) SET search_path = public, pg_temp;
