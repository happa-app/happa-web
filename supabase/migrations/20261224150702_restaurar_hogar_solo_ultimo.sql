-- Recuperar un hogar archivado: solo quien lo archivó (auditoría de seguridad, diciembre de 2026).
--
-- Antes, cualquier persona que hubiera sido adulta en el hogar podía recuperarlo y volvía como admin,
-- aunque se hubiera ido meses antes o la hubieran expulsado. Así leía todo lo que pasó después de irse
-- (chat, gastos, horarios) y podía tocar los gastos de los demás que ya se fueron.
--
-- Ahora solo puede quien lo archivó: el último adulto en irse. depart_member le pone left_at = now() y
-- al hogar archived_at = now() en la misma transacción, y now() es la hora de inicio de la transacción,
-- así que las dos fechas son iguales: left_at >= archived_at lo identifica sin columnas nuevas.
-- Ese último adulto era admin al irse (la sucesión pasa el rol antes de que se quede sin adultos),
-- así que volver como admin es lo mismo que tenía.
--
-- Además, al expulsar a alguien (remove_member) cambia el código de invitación, para que no pueda
-- volver a entrar con el que ya tenía.

-- ───────────── Recuperar un hogar archivado ─────────────
create or replace function public.restore_household(p_household uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  perform 1 from public.households where id = p_household and archived_at is not null for update;
  if not found then raise exception 'Household is not archived'; end if;
  if not exists (
    select 1 from public.household_members m
    join public.households h on h.id = m.household_id
    join public.profiles p on p.id = m.user_id
    where m.household_id = p_household and m.user_id = uid
      and m.role in ('admin', 'member') and not p.is_minor
      and m.left_at >= h.archived_at   -- se fue en la misma transacción que archivó el hogar
  ) then
    raise exception 'Only a former adult member can restore this household';
  end if;

  update public.households set archived_at = null where id = p_household;
  update public.household_members set left_at = null, role = 'admin'
  where household_id = p_household and user_id = uid;
end $$;

-- ───────────── Hogares archivados que puedes recuperar ─────────────
-- Solo los que archivaste tú, con la misma regla que restore_household.
create or replace function public.my_archived_households()
returns table (household_id uuid, name text, archived_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select h.id, h.name, h.archived_at
  from public.households h
  join public.household_members m on m.household_id = h.id
  where m.user_id = (select auth.uid()) and h.archived_at is not null and m.role in ('admin', 'member')
    and m.left_at >= h.archived_at;
$$;

-- ───────────── Expulsar a alguien ─────────────
-- Igual que antes y, además, nuevo código de invitación: el anterior (que la persona expulsada ya
-- conoce) deja de valer. Quien ya está dentro no nota nada; solo hay que compartir el código nuevo.
create or replace function public.remove_member(p_household uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if not public.is_household_admin(p_household) then raise exception 'Only an admin can remove members'; end if;
  if p_user = uid then raise exception 'Use leave_household to leave'; end if;
  perform public.depart_member(p_household, p_user, null);
  perform public.regenerate_invite_code(p_household);
end $$;
