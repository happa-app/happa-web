-- HAPPA · Migración 33: avisos de tareas por la mañana
--
-- Reglas:
--   · Cada mañana (cron de Vercel → /api/cron/tareas) llega un solo aviso por persona y hogar con lo que le
--     toca, en la campana y en el móvil:
--       aviso:         tareas de un día concreto que tocan hoy; las de «cualquier día» (migración 31), el
--                      primer día del plazo (el lunes, el día 1 o el primer día de la tarea);
--       recordatorio:  si sigue sin hacer, las semanales el jueves y el domingo, y las mensuales el día 15,
--                      tres días antes del final y el último día;
--       atrasada:      una sola vez, el día después de la fecha límite.
--   · Solo lo pendiente y con persona asignada (lo hecho o esperando el visto bueno no sale; las libres
--     tampoco). Nada a quien está de ausencia ese día ni a quien ya no vive en el hogar.
--   · Cada persona elige cuántos quiere (chore_reminder_settings): todos, solo el aviso, o ninguno. El
--     push sigue respetando el interruptor de «Tareas» de la migración 14.
--   · Ejecutarlo dos veces el mismo día no repite nada (dedupe_key por hogar y día).

-- ═════════════ 1. Cuántos avisos de tareas quieres ═════════════
-- all: aviso, recordatorios y atrasadas · due: solo el aviso · none: ninguno
create type public.chore_reminder_level as enum ('all', 'due', 'none');

-- Sin fila = 'all'
create table public.chore_reminder_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  level   public.chore_reminder_level not null default 'all'
);

-- Solo lectura de la tuya; se cambia con set_chore_reminder_level
revoke all on public.chore_reminder_settings from anon, authenticated;
grant select on public.chore_reminder_settings to authenticated;
alter table public.chore_reminder_settings enable row level security;
create policy "chore_reminder_settings_select_own" on public.chore_reminder_settings for select to authenticated
  using (user_id = (select auth.uid()));

create function public.set_chore_reminder_level(p_level public.chore_reminder_level) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if p_level is null then raise exception 'Invalid preference'; end if;
  insert into public.chore_reminder_settings (user_id, level) values (uid, p_level)
  on conflict (user_id) do update set level = excluded.level;
end $$;

-- ═════════════ 2. ¿Qué toca esta mañana con este día de tarea? ═════════════
-- 'due' (aviso), 'remind' (recordatorio), 'overdue' (atrasada de ayer) o null (nada).
create function public.chore_morning_kind(
  p_frequency public.chore_frequency, p_anytime boolean, p_due_on date, p_due_by date, p_today date
) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_today = p_due_on then 'due'
    when p_today = p_due_by + 1 then 'overdue'
    -- Los recordatorios, solo en las de «cualquier día» y dentro del plazo
    when not p_anytime or p_today < p_due_on or p_today > p_due_by then null
    when p_frequency = 'weekly' and extract(isodow from p_today) in (4, 7) then 'remind'
    when p_frequency = 'monthly'
      and (extract(day from p_today) = 15 or p_today = p_due_by - 3 or p_today = p_due_by) then 'remind'
  end;
$$;

-- ═════════════ 3. Los avisos de la mañana ═════════════
-- La llama el servidor de la app (cron) con la clave pública y el secreto del envío, como push_claim.
-- p_today solo sirve para probar; sin él, «hoy» es el de la zona horaria de cada hogar.
-- Devuelve cuántos avisos ha creado.
create function public.chores_morning(p_secret text, p_today date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  h       record;
  p       record;
  v_today date;
  v_made  integer := 0;
begin
  if not public.push_secret_ok(p_secret) then raise exception 'Not allowed'; end if;

  for h in
    select hh.id, hh.timezone from public.households hh
    where hh.archived_at is null
      and exists (select 1 from public.chores c where c.household_id = hh.id and c.active)
  loop
    -- Cada hogar por separado: si uno falla, se deshace solo lo suyo y los demás reciben su aviso
    begin
      -- Los días de las tareas se crean al abrir la app: si nadie la ha abierto, se crean aquí
      perform public.chores_generate(h.id);
      v_today := coalesce(p_today, (now() at time zone h.timezone)::date);

      for p in
        with candidates as (
          select o.assignee_id as user_id, c.title, o.due_on, c.frequency, c.anytime,
                 public.chore_morning_kind(c.frequency, c.anytime, o.due_on, o.due_by, v_today) as kind
          from public.chore_occurrences o
          join public.chores c on c.id = o.chore_id
          where o.household_id = h.id and o.status = 'pending' and o.assignee_id is not null
            and o.due_on <= v_today and o.due_by >= v_today - 1
        ),
        wanted as (
          select x.user_id, x.title, x.due_on,
                 -- En qué frase del aviso va (los nombres los usa src/features/notifications/text.ts)
                 case
                   when x.kind = 'due' and x.anytime and x.frequency = 'weekly' then 'week'
                   when x.kind = 'due' and x.anytime and x.frequency = 'monthly' then 'month'
                   when x.kind = 'due' then 'today'
                   when x.kind = 'remind' and x.frequency = 'weekly' then 'remind_week'
                   when x.kind = 'remind' then 'remind_month'
                   else 'overdue'
                 end as grp
          from candidates x
          left join public.chore_reminder_settings s on s.user_id = x.user_id
          where x.kind is not null
            and coalesce(s.level, 'all') <> 'none'
            and (coalesce(s.level, 'all') = 'all' or x.kind = 'due')
            and public.household_has_resident(h.id, x.user_id)
            and not public.chore_is_absent(h.id, x.user_id, v_today)
        )
        select g.user_id, jsonb_object_agg(g.grp, g.titles) as data
        from (
          select w.user_id, w.grp, jsonb_agg(w.title order by w.due_on, w.title) as titles
          from wanted w group by w.user_id, w.grp
        ) g
        group by g.user_id
      loop
        if public.notify(
          p.user_id, h.id, 'chore_digest', null, h.id, p.data, '/hogar/' || h.id || '/tareas',
          'chores-morning:' || h.id || ':' || v_today, true
        ) is not null then
          v_made := v_made + 1;
        end if;
      end loop;
    exception when others then
      raise warning 'chores_morning: hogar % sin avisos: %', h.id, sqlerrm;
    end;
  end loop;

  return v_made;
end $$;

-- ═════════════ 4. Permisos ═════════════
revoke execute on function public.set_chore_reminder_level(public.chore_reminder_level) from public, anon;
grant execute on function public.set_chore_reminder_level(public.chore_reminder_level) to authenticated;
revoke execute on function public.chore_morning_kind(public.chore_frequency, boolean, date, date, date) from public, anon, authenticated;
-- El servidor de la app llama con la clave pública (anon) y el secreto
revoke execute on function public.chores_morning(text, date) from public;
grant execute on function public.chores_morning(text, date) to anon, authenticated;
