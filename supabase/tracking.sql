-- Щоденник, рецепти, план і нагадування для вже розгорнутої бази.
-- Якщо schema.sql ще не виконували, достатньо оновленого schema.sql.
-- Виконати один раз в Supabase → SQL Editor.

alter table public.food_items
  add column if not exists barcode text;

update public.meal_types
set name = 'Перекуси'
where is_builtin and name = 'Перекус';

create unique index if not exists food_items_user_barcode_idx
  on public.food_items (user_id, barcode)
  where barcode is not null and btrim(barcode) <> '';

create table if not exists public.favorites (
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

create table if not exists public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  recipe_id uuid not null references public.food_items (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  grams numeric(8, 2) not null check (grams > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.meal_plans (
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

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  time_of_day text not null check (time_of_day ~ '^\d{2}:\d{2}$'),
  days jsonb not null default '[1,2,3,4,5,6,7]'::jsonb check (jsonb_typeof(days) = 'array'),
  body text not null check (char_length(btrim(body)) between 1 and 160),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists favorites_user_idx on public.favorites (user_id, created_at desc);
create index if not exists recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);
create index if not exists meal_plans_user_date_idx on public.meal_plans (user_id, plan_date);
create index if not exists reminders_user_idx on public.reminders (user_id);

insert into public.measurement_types (user_id, name, unit, sort_order, is_hidden, is_builtin)
select p.id, 'Стегно', 'см', 6, false, true
from public.profiles p
where not exists (
  select 1
  from public.measurement_types mt
  where mt.user_id = p.id
    and mt.name = 'Стегно'
);

alter table public.favorites enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.meal_plans enable row level security;
alter table public.reminders enable row level security;

alter table public.favorites force row level security;
alter table public.recipe_ingredients force row level security;
alter table public.meal_plans force row level security;
alter table public.reminders force row level security;

do $$
begin
  create policy favorites_own on public.favorites
    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy recipe_ingredients_own on public.recipe_ingredients
    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy meal_plans_own on public.meal_plans
    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy reminders_own on public.reminders
    for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
exception when duplicate_object then null;
end $$;

grant select, insert, update, delete on
  public.favorites,
  public.recipe_ingredients,
  public.meal_plans,
  public.reminders
to authenticated;
