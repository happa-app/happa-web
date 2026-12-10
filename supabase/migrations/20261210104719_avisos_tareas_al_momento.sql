-- HAPPA · Migración 35: avisos al crear una tarea y al rehacerse los turnos, y guardar los ajustes de una vez
--
-- Reglas:
--   · Tarea nueva: aviso a todo el hogar (adultos y menores que viven en él), menos a quien la crea:
--     «Ana ha creado una tarea nueva: «Bajar la basura»».
--   · Turnos rehechos (una ausencia, alguien que se va del hogar o un adulto que cambia la tarea): en las
--     tareas por turnos, aviso a cada persona a la que le entra un día que antes no tenía, con el primero:
--     «Se han rehecho los turnos de «Fregar los platos»: te toca el jue, 11 dic». Si queda igual, nada.
--     Nunca a quien provocó el cambio (notify ya lo salta).
--   · Los ajustes de avisos (migraciones 14 y 33) se guardan en una sola llamada: todo o nada.

-- ═════════════ 1. Tarea nueva ═════════════
create function public.chores_created_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m uuid;
begin
  for m in
    select hm.user_id from public.household_members hm
    where hm.household_id = new.household_id and hm.role in ('admin', 'member', 'minor') and hm.left_at is null
  loop
    perform public.notify(m, new.household_id, 'chore_created', new.created_by, new.id,
      jsonb_build_object('title', new.title), '/hogar/' || new.household_id || '/tareas',
      'chore-created:' || new.id);
  end loop;
  return null;
end $$;

create trigger chores_created_notify
  after insert on public.chores
  for each row execute function public.chores_created_notify();

-- ═════════════ 2. Turnos rehechos ═════════════
-- Al rehacer, chore_reset_from borra los días que vienen y luego chores_generate los vuelve a crear. Antes
-- de borrar se apunta aquí quién tenía cada día; al crearlos de nuevo (en la misma transacción) se compara.
create table private.chore_redo_log (
  txid        bigint not null,
  chore_id    uuid   not null,
  due_on      date   not null,
  assignee_id uuid
);
create index chore_redo_log_idx on private.chore_redo_log (txid, chore_id);
revoke all on private.chore_redo_log from public, anon, authenticated;
alter table private.chore_redo_log enable row level security;

-- Como en la migración 31, más el apunte de lo que se borra
create or replace function public.chore_reset_from(p_chore uuid, p_from date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.chore_occurrences;
begin
  -- Lo apuntado en transacciones que ya terminaron no sirve
  delete from private.chore_redo_log where txid <> txid_current();
  insert into private.chore_redo_log (txid, chore_id, due_on, assignee_id)
  select txid_current(), chore_id, due_on, assignee_id from public.chore_occurrences
  where chore_id = p_chore and due_by >= p_from and status = 'pending' and not manual;

  for o in
    select * from public.chore_occurrences
    where chore_id = p_chore and due_by >= p_from and status = 'pending' and not manual
    order by due_on desc
  loop
    if o.pointer_before is not null then
      update public.chores set rotation_next = o.pointer_before where id = p_chore;
    end if;
    if o.repaid_user is not null then
      update public.chore_rotation set owed = true where chore_id = p_chore and user_id = o.repaid_user;
    end if;
    if cardinality(o.skipped_users) > 0 then
      update public.chore_rotation set owed = false where chore_id = p_chore and user_id = any (o.skipped_users);
    end if;
    delete from public.chore_occurrences where id = o.id;
  end loop;
  update public.chores set generated_until = least(generated_until, p_from - 1) where id = p_chore;
end $$;

-- Un día creado de nuevo al rehacer los turnos: si es de alguien que no lo tenía, se le avisa. Solo dentro
-- de lo rehecho (los días nuevos del final, que salen al pasar los días, no avisan). Los días se crean en
-- orden, así que el primero que le entra es el que sale en el aviso (los siguientes no repiten: dedupe).
-- Un fallo aquí nunca impide crear los días: se queda en un aviso en el registro.
create function public.chores_redone_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_title text;
begin
  if new.assignee_id is null or new.manual then return null; end if;
  begin
    if not exists (select 1 from private.chore_redo_log l
                   where l.txid = txid_current() and l.chore_id = new.chore_id and l.due_on >= new.due_on) then
      return null;
    end if;
    if exists (select 1 from private.chore_redo_log l
               where l.txid = txid_current() and l.chore_id = new.chore_id and l.due_on = new.due_on
                 and l.assignee_id = new.assignee_id) then
      return null;
    end if;
    select title into v_title from public.chores where id = new.chore_id and assignment = 'rotation';
    if v_title is null then return null; end if;

    -- A la lista de tareas (el día concreto puede desaparecer si los turnos se rehacen otra vez)
    perform public.notify(new.assignee_id, new.household_id, 'chore_turns_redone', (select auth.uid()), new.chore_id,
      jsonb_build_object('title', v_title, 'due_on', new.due_on, 'due_by', new.due_by),
      '/hogar/' || new.household_id || '/tareas',
      'chore-redo:' || new.chore_id || ':' || txid_current());
  exception when others then
    raise warning 'chores_redone_notify: sin aviso para el día %: %', new.id, sqlerrm;
  end;
  return null;
end $$;

create trigger chores_redone_notify
  after insert on public.chore_occurrences
  for each row execute function public.chores_redone_notify();

-- ═════════════ 3. Guardar los ajustes de avisos de una vez ═════════════
create function public.save_notification_settings(
  p_expenses boolean, p_shopping boolean, p_chores boolean, p_chat boolean,
  p_chore_level public.chore_reminder_level
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if p_expenses is null or p_shopping is null or p_chores is null or p_chat is null or p_chore_level is null then
    raise exception 'Invalid preference';
  end if;
  insert into public.notification_preferences (user_id, category, push)
  values (uid, 'expenses', p_expenses), (uid, 'shopping', p_shopping), (uid, 'chores', p_chores), (uid, 'chat', p_chat)
  on conflict (user_id, category) do update set push = excluded.push;
  insert into public.chore_reminder_settings (user_id, level) values (uid, p_chore_level)
  on conflict (user_id) do update set level = excluded.level;
end $$;

-- ═════════════ 4. Permisos ═════════════
revoke execute on function public.chores_created_notify() from public, anon, authenticated;
revoke execute on function public.chores_redone_notify() from public, anon, authenticated;
revoke execute on function public.save_notification_settings(boolean, boolean, boolean, boolean, public.chore_reminder_level) from public, anon;
grant execute on function public.save_notification_settings(boolean, boolean, boolean, boolean, public.chore_reminder_level) to authenticated;
