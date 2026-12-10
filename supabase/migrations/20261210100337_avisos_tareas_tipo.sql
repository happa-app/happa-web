-- HAPPA · Migración 32: tipo de aviso «lo que te toca hoy» (el resumen de tareas de cada mañana)
--
-- Va sola porque Postgres no deja usar un valor nuevo de un enum en la misma transacción en que se añade:
-- la migración 33 ya lo usa.
alter type public.notification_type add value if not exists 'chore_digest';
