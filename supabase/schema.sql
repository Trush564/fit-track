-- Fit Track: початкова схема.
-- Виконати один раз в Supabase → SQL Editor від ролі власника бази.
-- У фронтенд іде лише anon key. service_role у клієнт не додавати.
--
-- Приватність групи: true у прапорці означає «можна показати».
-- Немає рядка privacy_settings або allow_all_hidden = true — показники не повертаються.
-- calories_percent_only і workout_fact_only суворіші за повні calories / workouts:
-- абсолютні ккал тоді не потрапляють і в weekly_balance.
-- День у get_group_dashboard рахується в часовому поясі Europe/Kyiv.
-- КБЖВ у food_logs — знімок на момент запису. Його заповнює клієнт, тригер його не переписує.

begin;

-- ---------------------------------------------------------------------------
-- Допоміжні функції
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i integer;
begin
  for i in 1..8 loop
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  end loop;
  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Профіль
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '',
  sex text check (sex in ('female', 'male')),
  age integer check (age is null or (age between 13 and 120)),
  height_cm numeric(5, 1) check (height_cm is null or height_cm > 0),
  current_weight_kg numeric(5, 2) check (current_weight_kg is null or current_weight_kg > 0),
  target_weight_kg numeric(5, 2) check (target_weight_kg is null or target_weight_kg > 0),
  activity_level text not null default 'sedentary'
    check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  scenario text not null default 'maintain'
    check (scenario in ('cut', 'maintain', 'recomp', 'bulk')),
  manual_kcal integer check (manual_kcal is null or manual_kcal > 0),
  manual_protein_g numeric(6, 1) check (manual_protein_g is null or manual_protein_g >= 0),
  manual_fat_g numeric(6, 1) check (manual_fat_g is null or manual_fat_g >= 0),
  manual_carbs_g numeric(6, 1) check (manual_carbs_g is null or manual_carbs_g >= 0),
  bmr integer check (bmr is null or bmr > 0),
  tdee integer check (tdee is null or tdee > 0),
  count_burned_kcal boolean not null default false,
  macro_input text not null default 'grams' check (macro_input in ('grams', 'percent')),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  compact_mode boolean not null default false,
  home_card_order jsonb not null default '["calories","water","weight","workouts","measurements"]'::jsonb
    check (jsonb_typeof(home_card_order) = 'array'),
  home_hidden_cards jsonb not null default '[]'::jsonb
    check (jsonb_typeof(home_hidden_cards) = 'array'),
  pause_mode boolean not null default false,
  anti_slip_kcal integer,
  anti_slip_from date,
  anti_slip_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_anti_slip_window check (
    anti_slip_kcal is null
    or (
      anti_slip_kcal > 0
      and anti_slip_from is not null
      and anti_slip_until is not null
      and anti_slip_from <= anti_slip_until
    )
  )
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Харчування
-- ---------------------------------------------------------------------------

create table public.meal_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.food_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  brand text,
  barcode text,
  kcal_per_100g numeric(7, 2) not null check (kcal_per_100g >= 0),
  protein_per_100g numeric(6, 2) not null check (protein_per_100g >= 0),
  fat_per_100g numeric(6, 2) not null check (fat_per_100g >= 0),
  carbs_per_100g numeric(6, 2) not null check (carbs_per_100g >= 0),
  is_recipe boolean not null default false,
  is_template boolean not null default false,
  default_unit text not null default 'g' check (default_unit in ('g', 'ml', 'piece', 'portion')),
  serving_grams numeric(8, 2) check (serving_grams is null or serving_grams > 0),
  measures jsonb not null default '[]'::jsonb check (jsonb_typeof(measures) = 'array'),
  created_at timestamptz not null default now()
);

create table public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  meal_type_id uuid not null references public.meal_types (id) on delete restrict,
  food_item_id uuid references public.food_items (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  grams numeric(8, 2) not null check (grams >= 0),
  portion numeric(8, 2) check (portion is null or portion >= 0),
  unit text not null default 'g',
  kcal numeric(8, 2) not null check (kcal >= 0),
  protein_g numeric(8, 2) not null check (protein_g >= 0),
  fat_g numeric(8, 2) not null check (fat_g >= 0),
  carbs_g numeric(8, 2) not null check (carbs_g >= 0),
  created_at timestamptz not null default now()
);

create or replace function public.enforce_food_log_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.meal_types mt
    where mt.id = new.meal_type_id
      and mt.user_id = new.user_id
  ) then
    raise exception 'Прийом їжі не належить користувачу' using errcode = '42501';
  end if;

  if new.food_item_id is not null and not exists (
    select 1
    from public.food_items fi
    where fi.id = new.food_item_id
      and fi.user_id = new.user_id
  ) then
    raise exception 'Продукт не належить користувачу' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger food_logs_enforce_owner
  before insert or update on public.food_logs
  for each row execute function public.enforce_food_log_owner();

-- ---------------------------------------------------------------------------
-- Тренування
-- ---------------------------------------------------------------------------

create table public.workout_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  icon text not null default 'activity',
  met numeric(4, 2) check (met is null or met > 0),
  kcal_per_min numeric(6, 2) check (kcal_per_min is null or kcal_per_min > 0),
  is_builtin boolean not null default false,
  created_at timestamptz not null default now(),
  check (met is not null or kcal_per_min is not null)
);

create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  workout_type_id uuid not null references public.workout_types (id) on delete restrict,
  duration_min numeric(6, 1) not null check (duration_min > 0),
  intensity text not null default 'moderate'
    check (intensity in ('low', 'moderate', 'high')),
  kcal_burned numeric(8, 2) not null check (kcal_burned >= 0),
  note text,
  created_at timestamptz not null default now()
);

create or replace function public.enforce_workout_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.workout_types wt
    where wt.id = new.workout_type_id
      and wt.user_id = new.user_id
  ) then
    raise exception 'Тип тренування не належить користувачу' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger workouts_enforce_owner
  before insert or update on public.workouts
  for each row execute function public.enforce_workout_owner();

-- ---------------------------------------------------------------------------
-- Заміри
-- ---------------------------------------------------------------------------

create table public.measurement_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  unit text not null check (char_length(btrim(unit)) between 1 and 16),
  target_value numeric(7, 2),
  sort_order integer not null default 0,
  is_hidden boolean not null default false,
  is_builtin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.measurement_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  measurement_type_id uuid not null references public.measurement_types (id) on delete restrict,
  value numeric(7, 2) not null,
  created_at timestamptz not null default now()
);

create or replace function public.enforce_measurement_owner()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.measurement_types mt
    where mt.id = new.measurement_type_id
      and mt.user_id = new.user_id
  ) then
    raise exception 'Тип заміру не належить користувачу' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger measurement_logs_enforce_owner
  before insert or update on public.measurement_logs
  for each row execute function public.enforce_measurement_owner();

-- ---------------------------------------------------------------------------
-- Вода, день, власні показники
-- ---------------------------------------------------------------------------

create table public.water_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 40),
  amount_ml integer not null check (amount_ml > 0 and amount_ml <= 5000),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.daily_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  log_date date not null,
  weight_kg numeric(5, 2) check (weight_kg is null or weight_kg > 0),
  water_ml integer not null default 0 check (water_ml >= 0),
  sleep_hours numeric(4, 1) check (sleep_hours is null or (sleep_hours >= 0 and sleep_hours <= 24)),
  energy smallint check (energy is null or energy between 1 and 5),
  mood smallint check (mood is null or mood between 1 and 5),
  cycle_phase text check (
    cycle_phase is null
    or cycle_phase in ('menstruation', 'follicular', 'ovulation', 'luteal')
  ),
  note text,
  -- Значення власних тегів за день. Ключ — custom_tags.id.
  custom_values jsonb not null default '{}'::jsonb check (jsonb_typeof(custom_values) = 'object'),
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create table public.custom_tags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  kind text not null check (kind in ('flag', 'number', 'text')),
  unit text,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- ---------------------------------------------------------------------------
-- Обране, рецепти, план, нагадування
-- ---------------------------------------------------------------------------

create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete cascade,
  meal_type_id uuid references public.meal_types (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  portion numeric(8, 2) not null check (portion > 0),
  unit text not null default 'g',
  grams numeric(8, 2) not null check (grams > 0),
  created_at timestamptz not null default now()
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.food_items (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  grams numeric(8, 2) not null check (grams > 0),
  created_at timestamptz not null default now()
);

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_date date not null,
  meal_type_id uuid not null references public.meal_types (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  grams numeric(8, 2) not null check (grams >= 0),
  portion numeric(8, 2) check (portion is null or portion >= 0),
  unit text not null default 'g',
  kcal numeric(8, 2) not null check (kcal >= 0),
  protein_g numeric(8, 2) not null check (protein_g >= 0),
  fat_g numeric(8, 2) not null check (fat_g >= 0),
  carbs_g numeric(8, 2) not null check (carbs_g >= 0),
  created_at timestamptz not null default now()
);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  time_of_day text not null check (time_of_day ~ '^\d{2}:\d{2}$'),
  days jsonb not null default '[1,2,3,4,5,6,7]'::jsonb check (jsonb_typeof(days) = 'array'),
  body text not null check (char_length(btrim(body)) between 1 and 160),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Групи
-- ---------------------------------------------------------------------------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('pair', 'team')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  invite_code text not null unique default public.generate_invite_code()
    check (invite_code ~ '^[A-Z2-9]{8}$'),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members gm
    where gm.group_id = p_group_id
      and gm.user_id = auth.uid()
  );
$$;

create or replace function public.is_group_owner(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.groups g
    where g.id = p_group_id
      and g.owner_id = auth.uid()
  );
$$;

create unique index group_members_one_owner_idx
  on public.group_members (group_id)
  where role = 'owner';

create or replace function public.enforce_pair_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type text;
  v_count integer;
begin
  select g.type into v_type from public.groups g where g.id = new.group_id;
  if v_type = 'pair' then
    select count(*) into v_count
    from public.group_members gm
    where gm.group_id = new.group_id;
    if v_count >= 2 then
      raise exception 'У парі вже двоє учасників' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger group_members_pair_limit
  before insert on public.group_members
  for each row execute function public.enforce_pair_limit();

create table public.privacy_settings (
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  exact_weight boolean not null default false,
  relative_weight_delta boolean not null default false,
  measurements boolean not null default false,
  calories boolean not null default false,
  calories_percent_only boolean not null default false,
  macros boolean not null default false,
  workouts boolean not null default false,
  workout_fact_only boolean not null default false,
  water boolean not null default false,
  weekly_balance boolean not null default false,
  allow_all_hidden boolean not null default false,
  -- Ключ: measurement_types.id::text. false ховає цей замір, навіть якщо measurements = true.
  measurement_visibility jsonb not null default '{}'::jsonb
    check (jsonb_typeof(measurement_visibility) = 'object'),
  primary key (user_id, group_id)
);

create or replace function public.handle_new_group()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.group_members (group_id, user_id, role)
  values (new.id, new.owner_id, 'owner');

  insert into public.privacy_settings (user_id, group_id)
  values (new.owner_id, new.id);

  return new;
end;
$$;

create trigger groups_add_owner
  after insert on public.groups
  for each row execute function public.handle_new_group();

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text,
  goal_type text not null check (char_length(btrim(goal_type)) between 1 and 40),
  goal_value numeric(10, 2) not null check (goal_value > 0),
  unit text,
  start_date date not null,
  end_date date not null,
  progress_value numeric(10, 2) not null default 0 check (progress_value >= 0),
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  from_user_id uuid not null references public.profiles (id) on delete cascade,
  to_user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('fire', 'muscle', 'clap')),
  target_date date not null default ((timezone('Europe/Kyiv', now()))::date),
  created_at timestamptz not null default now(),
  check (from_user_id <> to_user_id),
  unique (group_id, from_user_id, to_user_id, kind, target_date)
);

-- ---------------------------------------------------------------------------
-- Індекси
-- ---------------------------------------------------------------------------

create index meal_types_user_sort_idx on public.meal_types (user_id, sort_order);
create index food_items_user_name_idx on public.food_items (user_id, name);
create unique index food_items_user_barcode_idx
  on public.food_items (user_id, barcode)
  where barcode is not null and btrim(barcode) <> '';
create index food_logs_user_date_idx on public.food_logs (user_id, log_date);
create index food_logs_meal_type_idx on public.food_logs (meal_type_id);
create index food_logs_food_item_idx on public.food_logs (food_item_id);
create index workout_types_user_idx on public.workout_types (user_id);
create index workouts_user_date_idx on public.workouts (user_id, log_date);
create index workouts_type_idx on public.workouts (workout_type_id);
create index measurement_types_user_sort_idx on public.measurement_types (user_id, sort_order);
create index measurement_logs_type_date_idx
  on public.measurement_logs (measurement_type_id, log_date desc);
create index measurement_logs_user_date_idx on public.measurement_logs (user_id, log_date);
create index water_presets_user_sort_idx on public.water_presets (user_id, sort_order);
create index custom_tags_user_sort_idx on public.custom_tags (user_id, sort_order);
create index favorites_user_idx on public.favorites (user_id, created_at desc);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);
create index meal_plans_user_date_idx on public.meal_plans (user_id, plan_date);
create index reminders_user_idx on public.reminders (user_id);
create index groups_owner_idx on public.groups (owner_id);
create index group_members_user_idx on public.group_members (user_id);
create index privacy_settings_group_idx on public.privacy_settings (group_id);
create index challenges_user_idx on public.challenges (user_id);
create index challenges_group_idx on public.challenges (group_id);
create index reactions_group_to_idx on public.reactions (group_id, to_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Новий користувач: профіль і базові довідники
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''));

  insert into public.meal_types (user_id, name, sort_order, is_visible, is_builtin)
  values
    (new.id, 'Сніданок', 1, true, true),
    (new.id, 'Обід', 2, true, true),
    (new.id, 'Вечеря', 3, true, true),
    (new.id, 'Перекуси', 4, true, true);

  insert into public.workout_types (user_id, name, icon, met, is_builtin)
  values
    (new.id, 'Ходьба', 'footprints', 3.5, true),
    (new.id, 'Біг', 'run', 8.0, true),
    (new.id, 'Силове', 'dumbbell', 5.0, true),
    (new.id, 'Йога', 'flower-2', 2.5, true),
    (new.id, 'Велосипед', 'bike', 7.5, true),
    (new.id, 'Плавання', 'waves', 6.0, true);

  insert into public.measurement_types (user_id, name, unit, sort_order, is_hidden, is_builtin)
  values
    (new.id, 'Талія', 'см', 1, false, true),
    (new.id, 'Стегна', 'см', 2, false, true),
    (new.id, 'Груди', 'см', 3, false, true),
    (new.id, 'Шия', 'см', 4, false, true),
    (new.id, 'Рука', 'см', 5, false, true),
    (new.id, 'Стегно', 'см', 6, false, true);

  insert into public.water_presets (user_id, label, amount_ml, sort_order)
  values
    (new.id, 'Склянка 250 мл', 250, 1),
    (new.id, 'Кружка 300 мл', 300, 2),
    (new.id, 'Пляшка 500 мл', 500, 3);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Вступ у групу за кодом. Прямий insert у group_members закритий RLS.
-- ---------------------------------------------------------------------------

create or replace function public.join_group_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group public.groups%rowtype;
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація' using errcode = '28000';
  end if;

  if p_code is null or char_length(btrim(p_code)) < 6 then
    raise exception 'Недійсний код запрошення' using errcode = '22023';
  end if;

  select * into v_group
  from public.groups
  where invite_code = upper(btrim(p_code));

  if not found then
    raise exception 'Недійсний код запрошення' using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.group_members gm
    where gm.group_id = v_group.id
      and gm.user_id = v_uid
  ) then
    return v_group.id;
  end if;

  if v_group.type = 'pair' and (
    select count(*) from public.group_members gm where gm.group_id = v_group.id
  ) >= 2 then
    raise exception 'У парі вже двоє учасників' using errcode = '23514';
  end if;

  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_uid, 'member');

  insert into public.privacy_settings (user_id, group_id)
  values (v_uid, v_group.id)
  on conflict (user_id, group_id) do nothing;

  return v_group.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Дашборд групи: приховані поля не потрапляють у JSON узагалі.
-- ---------------------------------------------------------------------------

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

create or replace function public.get_group_dashboard(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := (timezone('Europe/Kyiv', now()))::date;
  v_group public.groups%rowtype;
  r record;
  priv public.privacy_settings%rowtype;
  payload jsonb;
  members jsonb := '[]'::jsonb;
  v_weight numeric;
  v_weight_date date;
  v_prev numeric;
  v_kcal numeric;
  v_protein numeric;
  v_fat numeric;
  v_carbs numeric;
  v_target integer;
  v_water integer;
  v_intake numeric;
  v_burned numeric;
  v_measurements jsonb;
  v_workouts jsonb;
  v_week jsonb;
  v_reactions jsonb;
  v_streak integer;
begin
  if v_uid is null then
    raise exception 'Потрібна авторизація' using errcode = '28000';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'Немає доступу до цієї групи' using errcode = '42501';
  end if;

  select * into v_group from public.groups where id = p_group_id;
  if not found then
    raise exception 'Немає доступу до цієї групи' using errcode = '42501';
  end if;

  for r in
    select gm.user_id, gm.role, p.name, p.pause_mode, p.manual_kcal
    from public.group_members gm
    join public.profiles p on p.id = gm.user_id
    where gm.group_id = p_group_id
    order by case when gm.role = 'owner' then 0 else 1 end, p.name
  loop
    select coalesce(
      jsonb_build_object(
        'fire', count(*) filter (where reactions.kind = 'fire'),
        'muscle', count(*) filter (where reactions.kind = 'muscle'),
        'clap', count(*) filter (where reactions.kind = 'clap')
      ),
      jsonb_build_object('fire', 0, 'muscle', 0, 'clap', 0)
    )
    into v_reactions
    from public.reactions
    where group_id = p_group_id
      and to_user_id = r.user_id
      and target_date = v_today;

    payload := jsonb_build_object(
      'user_id', r.user_id,
      'name', r.name,
      'role', r.role,
      'paused', r.pause_mode,
      'reactions_today', v_reactions
    );

    select * into priv
    from public.privacy_settings
    where user_id = r.user_id
      and group_id = p_group_id;

    if not found or priv.allow_all_hidden then
      members := members || jsonb_build_array(payload);
      continue;
    end if;

    v_streak := public.group_member_activity_streak(r.user_id, v_today);
    if v_streak > 0 then
      payload := payload || jsonb_build_object('streak_days', v_streak);
    end if;

    if priv.exact_weight or priv.relative_weight_delta then
      select dm.weight_kg, dm.log_date
      into v_weight, v_weight_date
      from public.daily_metrics dm
      where dm.user_id = r.user_id
        and dm.weight_kg is not null
      order by dm.log_date desc
      limit 1;

      if found and priv.exact_weight then
        payload := payload || jsonb_build_object(
          'weight_kg', v_weight,
          'weight_date', v_weight_date
        );
      end if;

      if found and priv.relative_weight_delta then
        select dm.weight_kg
        into v_prev
        from public.daily_metrics dm
        where dm.user_id = r.user_id
          and dm.weight_kg is not null
          and dm.log_date <= v_weight_date - 7
        order by dm.log_date desc
        limit 1;

        if found then
          payload := payload || jsonb_build_object('weight_delta_kg', v_weight - v_prev);
        end if;
      end if;
    end if;

    if priv.measurements then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'measurement_type_id', mt.id,
            'name', mt.name,
            'unit', mt.unit,
            'value', latest.value,
            'log_date', latest.log_date
          )
          order by mt.sort_order, mt.name
        ),
        '[]'::jsonb
      )
      into v_measurements
      from public.measurement_types mt
      join lateral (
        select ml.value, ml.log_date
        from public.measurement_logs ml
        where ml.measurement_type_id = mt.id
          and ml.user_id = r.user_id
        order by ml.log_date desc, ml.created_at desc
        limit 1
      ) latest on true
      where mt.user_id = r.user_id
        and mt.is_hidden = false
        and coalesce(priv.measurement_visibility -> mt.id::text, 'true'::jsonb) <> 'false'::jsonb;

      payload := payload || jsonb_build_object('measurements', v_measurements);
    end if;

    if priv.calories or priv.calories_percent_only or priv.macros then
      select
        coalesce(sum(fl.kcal), 0),
        coalesce(sum(fl.protein_g), 0),
        coalesce(sum(fl.fat_g), 0),
        coalesce(sum(fl.carbs_g), 0)
      into v_kcal, v_protein, v_fat, v_carbs
      from public.food_logs fl
      where fl.user_id = r.user_id
        and fl.log_date = v_today;

      v_target := r.manual_kcal;

      if priv.calories_percent_only then
        if v_target is not null and v_target > 0 then
          payload := payload || jsonb_build_object(
            'calories_percent', round(100.0 * v_kcal / v_target, 1)
          );
        end if;
      elsif priv.calories then
        payload := payload || jsonb_build_object('calories', v_kcal);
      end if;

      if priv.macros then
        payload := payload || jsonb_build_object(
          'protein_g', v_protein,
          'fat_g', v_fat,
          'carbs_g', v_carbs
        );
      end if;
    end if;

    if priv.workout_fact_only then
      payload := payload || jsonb_build_object(
        'workout_done',
        exists (
          select 1
          from public.workouts w
          where w.user_id = r.user_id
            and w.log_date = v_today
        )
      );
    elsif priv.workouts then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'name', wt.name,
            'duration_min', w.duration_min,
            'intensity', w.intensity,
            'kcal_burned', w.kcal_burned
          )
          order by w.created_at
        ),
        '[]'::jsonb
      )
      into v_workouts
      from public.workouts w
      join public.workout_types wt on wt.id = w.workout_type_id
      where w.user_id = r.user_id
        and w.log_date = v_today;

      payload := payload || jsonb_build_object('workouts', v_workouts);
    end if;

    if priv.water then
      select dm.water_ml
      into v_water
      from public.daily_metrics dm
      where dm.user_id = r.user_id
        and dm.log_date = v_today;

      if not found then
        v_water := 0;
      end if;

      payload := payload || jsonb_build_object('water_ml', v_water);
    end if;

    if priv.weekly_balance then
      select coalesce(sum(fl.kcal), 0)
      into v_intake
      from public.food_logs fl
      where fl.user_id = r.user_id
        and fl.log_date between v_today - 6 and v_today;

      select coalesce(sum(w.kcal_burned), 0)
      into v_burned
      from public.workouts w
      where w.user_id = r.user_id
        and w.log_date between v_today - 6 and v_today;

      v_week := '{}'::jsonb;
      v_target := r.manual_kcal;

      if priv.calories and not priv.calories_percent_only then
        v_week := v_week || jsonb_build_object('intake_kcal', v_intake);
      elsif priv.calories_percent_only and v_target is not null and v_target > 0 then
        v_week := v_week || jsonb_build_object(
          'intake_percent', round(100.0 * v_intake / (v_target * 7), 1)
        );
      end if;

      if priv.workouts and not priv.workout_fact_only then
        v_week := v_week || jsonb_build_object('burned_kcal', v_burned);
      end if;

      if v_week ? 'intake_kcal' and v_week ? 'burned_kcal' then
        v_week := v_week || jsonb_build_object('net_kcal', v_intake - v_burned);
      end if;

      if v_week <> '{}'::jsonb then
        payload := payload || jsonb_build_object('weekly_balance', v_week);
      end if;
    end if;

    members := members || jsonb_build_array(payload);
  end loop;

  return jsonb_build_object(
    'group_id', v_group.id,
    'name', v_group.name,
    'type', v_group.type,
    'date', v_today,
    'members', members,
    'challenges', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'title', c.title,
          'goal_type', c.goal_type,
          'goal_value', c.goal_value,
          'unit', c.unit,
          'start_date', c.start_date,
          'end_date', c.end_date,
          'progress_value', c.progress_value
        )
        order by c.start_date, c.title
      )
      from public.challenges c
      where c.group_id = p_group_id
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.meal_types enable row level security;
alter table public.food_items enable row level security;
alter table public.food_logs enable row level security;
alter table public.workout_types enable row level security;
alter table public.workouts enable row level security;
alter table public.measurement_types enable row level security;
alter table public.measurement_logs enable row level security;
alter table public.water_presets enable row level security;
alter table public.daily_metrics enable row level security;
alter table public.custom_tags enable row level security;
alter table public.favorites enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.meal_plans enable row level security;
alter table public.reminders enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.privacy_settings enable row level security;
alter table public.challenges enable row level security;
alter table public.reactions enable row level security;

alter table public.profiles force row level security;
alter table public.meal_types force row level security;
alter table public.food_items force row level security;
alter table public.food_logs force row level security;
alter table public.workout_types force row level security;
alter table public.workouts force row level security;
alter table public.measurement_types force row level security;
alter table public.measurement_logs force row level security;
alter table public.water_presets force row level security;
alter table public.daily_metrics force row level security;
alter table public.custom_tags force row level security;
alter table public.favorites force row level security;
alter table public.recipe_ingredients force row level security;
alter table public.meal_plans force row level security;
alter table public.reminders force row level security;
alter table public.groups force row level security;
alter table public.group_members force row level security;
alter table public.privacy_settings force row level security;
alter table public.challenges force row level security;
alter table public.reactions force row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_delete_own on public.profiles
  for delete to authenticated using (id = auth.uid());

create policy meal_types_own on public.meal_types
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy food_items_own on public.food_items
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy food_logs_own on public.food_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy workout_types_own on public.workout_types
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy workouts_own on public.workouts
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy measurement_types_own on public.measurement_types
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy measurement_logs_own on public.measurement_logs
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy water_presets_own on public.water_presets
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy daily_metrics_own on public.daily_metrics
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy custom_tags_own on public.custom_tags
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy favorites_own on public.favorites
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy recipe_ingredients_own on public.recipe_ingredients
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy meal_plans_own on public.meal_plans
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reminders_own on public.reminders
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy groups_select_member on public.groups
  for select to authenticated using (public.is_group_member(id) or owner_id = auth.uid());
create policy groups_insert_own on public.groups
  for insert to authenticated with check (owner_id = auth.uid());
create policy groups_update_owner on public.groups
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy groups_delete_owner on public.groups
  for delete to authenticated using (owner_id = auth.uid());

create policy group_members_select on public.group_members
  for select to authenticated using (public.is_group_member(group_id));
create policy group_members_delete on public.group_members
  for delete to authenticated using (
    role = 'member'
    and (user_id = auth.uid() or public.is_group_owner(group_id))
  );

create policy privacy_select_own on public.privacy_settings
  for select to authenticated using (user_id = auth.uid());
create policy privacy_insert_own on public.privacy_settings
  for insert to authenticated with check (
    user_id = auth.uid() and public.is_group_member(group_id)
  );
create policy privacy_update_own on public.privacy_settings
  for update to authenticated using (user_id = auth.uid()) with check (
    user_id = auth.uid() and public.is_group_member(group_id)
  );
create policy privacy_delete_own on public.privacy_settings
  for delete to authenticated using (user_id = auth.uid());

create policy challenges_select on public.challenges
  for select to authenticated using (
    (group_id is null and user_id = auth.uid())
    or (group_id is not null and public.is_group_member(group_id))
  );
create policy challenges_insert on public.challenges
  for insert to authenticated with check (
    user_id = auth.uid()
    and (group_id is null or public.is_group_member(group_id))
  );
create policy challenges_update on public.challenges
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (group_id is null or public.is_group_member(group_id))
  );
create policy challenges_delete on public.challenges
  for delete to authenticated using (user_id = auth.uid());

create policy reactions_select on public.reactions
  for select to authenticated using (public.is_group_member(group_id));
create policy reactions_insert on public.reactions
  for insert to authenticated with check (
    from_user_id = auth.uid()
    and public.is_group_member(group_id)
    and exists (
      select 1
      from public.group_members gm
      where gm.group_id = reactions.group_id
        and gm.user_id = reactions.to_user_id
    )
  );
create policy reactions_delete on public.reactions
  for delete to authenticated using (from_user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Права на функції. Тригери лишаються у власника бази і з клієнта не викликаються.
-- ---------------------------------------------------------------------------

revoke all on function public.set_updated_at() from public;
revoke all on function public.enforce_food_log_owner() from public;
revoke all on function public.enforce_workout_owner() from public;
revoke all on function public.enforce_measurement_owner() from public;
revoke all on function public.enforce_pair_limit() from public;
revoke all on function public.handle_new_group() from public;
revoke all on function public.handle_new_user() from public;

revoke all on function public.generate_invite_code() from public;
grant execute on function public.generate_invite_code() to authenticated;

revoke all on function public.is_group_member(uuid) from public;
grant execute on function public.is_group_member(uuid) to authenticated;

revoke all on function public.is_group_owner(uuid) from public;
grant execute on function public.is_group_owner(uuid) to authenticated;

revoke all on function public.join_group_by_code(text) from public;
grant execute on function public.join_group_by_code(text) to authenticated;

revoke all on function public.get_group_dashboard(uuid) from public;
grant execute on function public.get_group_dashboard(uuid) to authenticated;

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
  end if;
end
$$;

commit;
