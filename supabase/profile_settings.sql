-- Додаткові колонки профілю для каркаса інтерфейсу.
-- Потрібен, якщо supabase/schema.sql уже виконано зі старою таблицею profiles.
-- Якщо схему ще не запускали, достатньо оновленого schema.sql — цей файл тоді не потрібен.
-- Виконати один раз в Supabase → SQL Editor.

alter table public.profiles
  add column if not exists bmr integer,
  add column if not exists tdee integer,
  add column if not exists count_burned_kcal boolean not null default false,
  add column if not exists macro_input text not null default 'grams',
  add column if not exists home_hidden_cards jsonb not null default '[]'::jsonb,
  add column if not exists anti_slip_kcal integer,
  add column if not exists anti_slip_from date,
  add column if not exists anti_slip_until date;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_bmr_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_bmr_check check (bmr is null or bmr > 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_tdee_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_tdee_check check (tdee is null or tdee > 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_macro_input_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_macro_input_check
      check (macro_input in ('grams', 'percent'));
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_home_hidden_cards_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_home_hidden_cards_check
      check (jsonb_typeof(home_hidden_cards) = 'array');
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_anti_slip_window'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_anti_slip_window check (
        anti_slip_kcal is null
        or (
          anti_slip_kcal > 0
          and anti_slip_from is not null
          and anti_slip_until is not null
          and anti_slip_from <= anti_slip_until
        )
      );
  end if;
end;
$$;
