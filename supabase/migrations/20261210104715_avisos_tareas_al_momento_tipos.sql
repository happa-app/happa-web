-- HAPPA · Migración 34: tipos de aviso «tarea nueva» y «se han rehecho los turnos»
--
-- Van solos porque Postgres no deja usar un valor nuevo de un enum en la misma transacción en que se añade:
-- la migración 35 ya los usa.
alter type public.notification_type add value if not exists 'chore_created';
alter type public.notification_type add value if not exists 'chore_turns_redone';
