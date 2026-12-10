-- Preparação extra (como postgres, banco do restaurante de exemplo).
-- 1) Turno aberto (o seed de 14 dias termina sem turno aberto; o a32-hist.sql precisa de um):
insert into cash_sessions (id,restaurant_id,created_at,created_by,updated_at,updated_by,version,status,business_day,opened_at,opened_by,opening_float,previous_kept,opening_note,client_request_id)
select gen_random_uuid(), restaurant_id, now(), created_by, now(), created_by, 1, 'OPEN', (now() at time zone 'America/Sao_Paulo')::date, now(), created_by, 200, 200, null, gen_random_uuid()
  from cash_sessions order by opened_at desc limit 1;
-- 2) Para 500 mil: a32-hist-500k.sql (dias 61 a 237) e 223 turnos fechados com 4 reforços cada
--    (gatilhos desligados só nesta carga, porque o reforço exige turno aberto):
begin;
set local session_replication_role = replica;
create temp table cs as select gen_random_uuid() nid, d from generate_series(15,237) d;
insert into cash_sessions select cs.nid, s.restaurant_id, s.created_at - d*interval '1 day', s.created_by, s.updated_at - d*interval '1 day', s.updated_by, s.version, s.status, s.business_day - d, s.opened_at - d*interval '1 day', s.opened_by, s.opening_float, s.previous_kept, s.opening_note, gen_random_uuid(), s.closed_at - d*interval '1 day', s.closed_by, s.expected, s.counted, s.difference, s.kept, s.service_charge, s.closing_count_id, s.close_note
  from cs, (select * from cash_sessions where status='CLOSED' order by opened_at desc limit 1) s;
insert into cash_entries (id, restaurant_id, created_at, created_by, cash_session_id, kind, amount, reason, note, client_request_id)
  select gen_random_uuid(), (select id from restaurants limit 1), now() - d*interval '1 day', (select created_by from cash_sessions limit 1), nid, 'SUPPLY', 50, null, null, gen_random_uuid() from cs, generate_series(1,4);
commit;
analyze;
-- 3) "Antes" = cópia do banco sem a 0021: create database X template Y; drop index orders_active;
--    alter database X reset jit; analyze.
-- 4) Item 4, papel que não é dono do banco:
--    create role mig_nao_dono login; create database jitprova; (tabela dona = mig_nao_dono)
--    como mig_nao_dono: DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET jit = off', current_database()); END $$;
--    => ERROR: must be owner of database jitprova
