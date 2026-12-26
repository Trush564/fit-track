-- Каталог продуктів і швидкі об'єми води.
-- Виконати один раз після schema.sql у Supabase SQL Editor.

create schema if not exists extensions;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_trgm') then
    execute 'create extension pg_trgm with schema extensions';
  end if;
end;
$$;

create table if not exists public.food_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  calories numeric(8, 2) not null check (calories >= 0),
  protein numeric(8, 2) not null check (protein >= 0),
  fat numeric(8, 2) not null check (fat >= 0),
  carbs numeric(8, 2) not null check (carbs >= 0),
  serving_size numeric(8, 2) not null default 100 check (serving_size > 0),
  is_custom boolean not null default false,
  user_id uuid references public.profiles (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((is_custom and user_id is not null) or (not is_custom and user_id is null))
);

alter table public.food_catalog
  add column if not exists food_item_id uuid references public.food_items (id) on delete cascade;

update public.food_catalog catalog
set food_item_id = item.id
from public.food_items item
where catalog.is_custom
  and catalog.food_item_id is null
  and catalog.user_id = item.user_id
  and lower(catalog.name) = lower(item.name);

do $$
declare
  v_extension_schema text;
begin
  select n.nspname
  into v_extension_schema
  from pg_extension e
  join pg_namespace n on n.oid = e.extnamespace
  where e.extname = 'pg_trgm';

  execute format(
    'create index if not exists food_catalog_name_search_idx on public.food_catalog using gin (name %I.gin_trgm_ops)',
    v_extension_schema
  );
end;
$$;
create index if not exists food_catalog_custom_user_idx
  on public.food_catalog (user_id, lower(name))
  where is_custom;
create unique index if not exists food_catalog_seed_name_idx
  on public.food_catalog (lower(name))
  where not is_custom;
create unique index if not exists food_catalog_user_custom_name_idx
  on public.food_catalog (user_id, lower(name))
  where is_custom;
create unique index if not exists food_catalog_food_item_idx
  on public.food_catalog (food_item_id)
  where food_item_id is not null;

alter table public.food_catalog enable row level security;
alter table public.food_catalog force row level security;

drop policy if exists food_catalog_read on public.food_catalog;
create policy food_catalog_read on public.food_catalog
  for select to authenticated
  using (not is_custom or user_id = auth.uid());

drop policy if exists food_catalog_insert_own on public.food_catalog;
create policy food_catalog_insert_own on public.food_catalog
  for insert to authenticated
  with check (
    is_custom
    and user_id = auth.uid()
    and (
      food_item_id is null
      or exists (
        select 1 from public.food_items item
        where item.id = food_item_id and item.user_id = auth.uid()
      )
    )
  );

drop policy if exists food_catalog_update_own on public.food_catalog;
create policy food_catalog_update_own on public.food_catalog
  for update to authenticated
  using (is_custom and user_id = auth.uid())
  with check (
    is_custom
    and user_id = auth.uid()
    and (
      food_item_id is null
      or exists (
        select 1 from public.food_items item
        where item.id = food_item_id and item.user_id = auth.uid()
      )
    )
  );

drop policy if exists food_catalog_delete_own on public.food_catalog;
create policy food_catalog_delete_own on public.food_catalog
  for delete to authenticated
  using (is_custom and user_id = auth.uid());

grant select, insert, update, delete on public.food_catalog to authenticated;

insert into public.food_catalog (name, calories, protein, fat, carbs, serving_size, is_custom, user_id)
select seed.name, seed.calories, seed.protein, seed.fat, seed.carbs, 100, false, null
from (values
  ('Гречка варена', 110, 3.6, 1.1, 21.3),
  ('Рис білий варений', 130, 2.7, 0.3, 28.2),
  ('Вівсянка варена', 71, 2.5, 1.5, 12.0),
  ('Макарони варені', 158, 5.8, 0.9, 30.9),
  ('Картопля варена', 87, 1.9, 0.1, 20.1),
  ('Куряча грудка готова', 165, 31.0, 3.6, 0),
  ('Індичка готова', 135, 29.0, 1.6, 0),
  ('Яловичина пісна готова', 217, 26.0, 11.8, 0),
  ('Свинина пісна готова', 196, 29.0, 7.0, 0),
  ('Лосось готовий', 206, 22.0, 12.0, 0),
  ('Тунець консервований у власному соку', 116, 25.5, 0.8, 0),
  ('Яйце куряче варене', 155, 12.6, 10.6, 1.1),
  ('Молоко 2.5%', 52, 3.0, 2.5, 4.7),
  ('Йогурт натуральний 2%', 60, 4.3, 2.0, 6.2),
  ('Сир кисломолочний 5%', 121, 17.0, 5.0, 1.8),
  ('Сир твердий', 356, 25.0, 27.0, 2.2),
  ('Помідор', 18, 0.9, 0.2, 3.9),
  ('Огірок', 15, 0.7, 0.1, 3.6),
  ('Броколі', 34, 2.8, 0.4, 6.6),
  ('Морква', 41, 0.9, 0.2, 9.6),
  ('Яблуко', 52, 0.3, 0.2, 13.8),
  ('Банан', 89, 1.1, 0.3, 22.8),
  ('Апельсин', 47, 0.9, 0.1, 11.8),
  ('Мигдаль', 579, 21.2, 49.9, 21.6),
  ('Оливкова олія', 884, 0, 100, 0),
  ('Сік апельсиновий', 45, 0.7, 0.2, 10.4),
  ('Кефір 2.5%', 53, 3.0, 2.5, 4.0)
) as seed(name, calories, protein, fat, carbs)
where not exists (
  select 1 from public.food_catalog current
  where not current.is_custom and lower(current.name) = lower(seed.name)
);

-- Додати потрібні стандартні швидкі об'єми існуючим профілям без дублікатів.
insert into public.water_presets (user_id, label, amount_ml, sort_order)
select p.id, defaults.label, defaults.amount_ml, defaults.sort_order
from public.profiles p
cross join (values
  ('Склянка 250 мл', 250, 1),
  ('Кружка 300 мл', 300, 2),
  ('Пляшка 500 мл', 500, 3)
) as defaults(label, amount_ml, sort_order)
where not exists (
  select 1 from public.water_presets wp
  where wp.user_id = p.id and wp.amount_ml = defaults.amount_ml
);
