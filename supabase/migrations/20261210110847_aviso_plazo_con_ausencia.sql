-- HAPPA · Migración 36: el aviso del primer día de un plazo llega aunque estés fuera
--
-- Antes (migración 33), si te tocaba la tarea de la semana o del mes y el primer día del plazo estabas de
-- ausencia, el aviso se saltaba y no te enterabas hasta el primer recordatorio (el jueves, o el día 15).
-- Ahora ese aviso («Esta semana / Este mes te toca…») llega igual. Lo demás (lo de hoy, los recordatorios
-- y las atrasadas) sigue sin llegar a quien está fuera ese día.
--
-- Es la misma función que en la migración 33; solo cambia la condición de la ausencia.

create or replace function public.chores_morning(p_secret text, p_today date default null) returns integer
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
            -- Fuera ese día: nada, salvo el aviso del primer día de un plazo (si no, no se enteraría hasta
            -- el primer recordatorio)
            and (not public.chore_is_absent(h.id, x.user_id, v_today) or (x.kind = 'due' and x.anytime))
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
