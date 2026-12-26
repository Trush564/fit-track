-- Додаткові безпечні RPC для попереднього перегляду запрошень, ротації коду й виходу.
-- Виконати один раз після schema.sql у Supabase SQL Editor.

-- Apply after schema.sql. Keep the participant dashboard as the only exposed
-- data endpoint; the renamed implementation is callable only by this wrapper.
create or replace function public.group_member_activity_streak(p_user_id uuid, p_today date)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_day date := p_today;
  v_streak integer := 0;
begin
  if not (
    exists (select 1 from public.food_logs where user_id = p_user_id and log_date = v_day)
    or exists (select 1 from public.workouts where user_id = p_user_id and log_date = v_day)
    or exists (
      select 1 from public.daily_metrics
      where user_id = p_user_id and log_date = v_day
        and (coalesce(water_ml, 0) > 0 or weight_kg is not null)
    )
    or exists (select 1 from public.measurement_logs where user_id = p_user_id and log_date = v_day)
  ) then
    v_day := v_day - 1;
  end if;

  loop
    exit when not (
      exists (select 1 from public.food_logs where user_id = p_user_id and log_date = v_day)
      or exists (select 1 from public.workouts where user_id = p_user_id and log_date = v_day)
      or exists (
        select 1 from public.daily_metrics
        where user_id = p_user_id and log_date = v_day
          and (coalesce(water_ml, 0) > 0 or weight_kg is not null)
      )
      or exists (select 1 from public.measurement_logs where user_id = p_user_id and log_date = v_day)
    );
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  end loop;
  return v_streak;
end;
$$;

revoke all on function public.group_member_activity_streak(uuid, date) from public;

alter function public.get_group_dashboard(uuid) rename to get_group_dashboard_base;
revoke all on function public.get_group_dashboard_base(uuid) from public, authenticated;

create function public.get_group_dashboard(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dashboard jsonb;
  v_members jsonb := '[]'::jsonb;
  v_member jsonb;
  v_privacy public.privacy_settings%rowtype;
  v_streak integer;
begin
  v_dashboard := public.get_group_dashboard_base(p_group_id);
  for v_member in select value from jsonb_array_elements(v_dashboard->'members')
  loop
    select * into v_privacy
    from public.privacy_settings
    where user_id = (v_member->>'user_id')::uuid
      and group_id = p_group_id;

    if found and not v_privacy.allow_all_hidden then
      v_streak := public.group_member_activity_streak(
        (v_member->>'user_id')::uuid,
        (v_dashboard->>'date')::date
      );
      if v_streak > 0 then
        v_member := v_member || jsonb_build_object('streak_days', v_streak);
      end if;
    end if;

    v_members := v_members || jsonb_build_array(v_member);
  end loop;

  return jsonb_set(v_dashboard, '{members}', v_members);
end;
$$;

revoke all on function public.get_group_dashboard(uuid) from public;
grant execute on function public.get_group_dashboard(uuid) to authenticated;

create or replace function public.preview_group_invite(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_group public.groups%rowtype;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'Потрібна авторизація' using errcode = '28000';
  end if;
  if p_code is null or p_code !~* '^[A-Z2-9]{8}$' then
    raise exception 'Недійсний код запрошення' using errcode = '22023';
  end if;

  select * into v_group from public.groups
  where invite_code = upper(btrim(p_code));
  if not found then
    raise exception 'Запрошення не знайдено або відкликано' using errcode = '22023';
  end if;

  select count(*) into v_count from public.group_members where group_id = v_group.id;
  return jsonb_build_object(
    'id', v_group.id,
    'name', v_group.name,
    'type', v_group.type,
    'member_count', v_count,
    'can_join', not (v_group.type = 'pair' and v_count >= 2)
  );
end;
$$;

create or replace function public.rotate_group_invite(p_group_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code text;
begin
  if auth.uid() is null or not public.is_group_owner(p_group_id) then
    raise exception 'Лише власник групи може оновити запрошення' using errcode = '42501';
  end if;
  loop
    v_code := public.generate_invite_code();
    exit when not exists (select 1 from public.groups where invite_code = v_code);
  end loop;
  update public.groups set invite_code = v_code where id = p_group_id;
  return v_code;
end;
$$;

create or replace function public.leave_group(p_group_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_next uuid;
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація' using errcode = '28000';
  end if;
  select role into v_role from public.group_members
    where group_id = p_group_id and user_id = v_uid;
  if not found then
    raise exception 'Ви не є учасником цієї групи' using errcode = '42501';
  end if;

  if v_role = 'owner' then
    select user_id into v_next from public.group_members
      where group_id = p_group_id and user_id <> v_uid
      order by joined_at, user_id limit 1;
    if v_next is null then
      delete from public.groups where id = p_group_id;
      return;
    end if;
    update public.group_members set role = 'member'
      where group_id = p_group_id and user_id = v_uid;
    update public.group_members set role = 'owner'
      where group_id = p_group_id and user_id = v_next;
    update public.groups set owner_id = v_next where id = p_group_id;
  end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_uid;
end;
$$;

revoke all on function public.preview_group_invite(text) from public;
grant execute on function public.preview_group_invite(text) to authenticated;
revoke all on function public.rotate_group_invite(uuid) from public;
grant execute on function public.rotate_group_invite(uuid) to authenticated;
revoke all on function public.leave_group(uuid) from public;
grant execute on function public.leave_group(uuid) to authenticated;
