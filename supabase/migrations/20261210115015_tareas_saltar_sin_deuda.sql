-- HAPPA · Migración 37: en las tareas por turnos, quien está fuera se salta sin deuda
--
-- Antes (migraciones 12 y 31), a quien se saltaba por una ausencia le tocaba nada más volver (un turno
-- "debido") y el turno no avanzaba, así que poco después le volvía a tocar el suyo: la misma tarea dos veces
-- en una vuelta, y todas las tareas por turnos el mismo día de la vuelta.
-- Ahora: quien está fuera se salta, no debe nada y, al volver, le toca cuando le llegue por orden. Si no
-- estás, no ensucias; y el día que faltas lo absorben todos (a cada uno le llega su turno un día antes).
--
-- Los días ya creados no se rehacen (rehacerlos avisaría a quien le cambie un día): la regla vale para los
-- días que se creen a partir de ahora.
--
-- chore_rotation.owed deja de usarse. No se borra porque chore_reset_from (migración 35) lo sigue tocando al
-- deshacer días antiguos que recuperaban un turno; ahí ya no influye en nada.

-- Turnos: a quién le toca un día (o un plazo, de p_day a p_until). Misma firma y salidas que en la
-- migración 31, para que chores_generate y chore_reset_from no cambien:
--   pointer_before (el turno antes de elegir, para deshacerlo), skipped (a quién se saltó por estar fuera,
--   solo como registro) y repaid (siempre nulo: ya no se recuperan turnos).
create or replace function public.chore_pick_rotation(
  p_chore uuid, p_household uuid, p_day date, p_until date,
  out assignee uuid, out pointer_before integer, out skipped uuid[], out repaid uuid
)
language plpgsql security definer set search_path = '' as $$
declare
  m record;
begin
  select rotation_next into pointer_before from public.chores where id = p_chore;
  skipped := '{}';

  -- El siguiente en el orden que esté en casa. Quien está fuera se salta y no debe nada.
  for m in
    select r.user_id, r.position
    from public.chore_rotation r
    where r.chore_id = p_chore and public.household_has_resident(p_household, r.user_id)
    order by (r.position < pointer_before), r.position
  loop
    if public.chore_is_absent_during(p_household, m.user_id, p_day, p_until) then
      skipped := skipped || m.user_id;
    else
      assignee := m.user_id;
      update public.chores set rotation_next = m.position + 1 where id = p_chore;
      return;
    end if;
  end loop;

  -- No hay nadie en casa: queda libre
  skipped := '{}';
end $$;

revoke execute on function public.chore_pick_rotation(uuid, uuid, date, date) from public, anon, authenticated;

-- Las deudas que quedaban ya no se cobran
update public.chore_rotation set owed = false where owed;

comment on column public.chore_rotation.owed is
  'Sin uso desde la migración 37 (quien está fuera se salta sin deuda). Se conserva por chore_reset_from.';
