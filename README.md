# Fit Track

Мобільний щоденник харчування й активності на React, TypeScript, Vite та Supabase.

## Запуск

1. Створіть `.env` на основі `.env.example` і вкажіть URL проєкту Supabase та публічний anon key.
2. Для нової бази виконайте `supabase/schema.sql`, `supabase/social_features.sql` та `supabase/food_catalog.sql` у Supabase SQL Editor. Для старої бази додатково застосуйте `supabase/profile_settings.sql` і `supabase/tracking.sql`, якщо їхні зміни ще не встановлені, а також `food_catalog.sql` для каталогу та стандартних пресетів води.
3. Виконайте `npm install`, потім `npm run dev`. Для production-збірки — `npm run build`.

Ключ `service_role` не можна додавати до клієнтського `.env`.

## Деплой на Vercel

1. Імпортуйте Git-репозиторій у Vercel; framework preset — **Vite**, build command — `npm run build`, output directory — `dist`.
2. У **Project Settings → Environment Variables** додайте ті самі публічні Supabase змінні, що й у `.env.example`, для Production (і Preview за потреби).
3. Додайте `GEMINI_API_KEY` у **Environment Variables** для Production/Preview як звичайний **Secret**, без префікса `VITE_`. Не додавайте його до клієнтського `.env` або коду: `/api/ai-food` використовує ключ лише на сервері та вимагає чинну Supabase-сесію.
4. Застосуйте SQL-схему та міграції до Supabase до першого використання застосунку. Vercel автоматично деплоїтиме нові коміти; `vercel.json` налаштовує fallback для SPA-маршрутів, зокрема `/join/:code`.

## Встановлення на телефон

- **iPhone/iPad:** відкрийте задеплоєний сайт у Safari → **Поділитися** → **На початковий екран** → **Додати**.
- **Android:** відкрийте сайт у Chrome → меню **⋮** → **Встановити застосунок** або **Додати на головний екран**.

Застосунок має PWA-manifest та service worker для кешування оболонки. Записи, додані без мережі, зберігаються локально й показують статус очікування синхронізації до відправлення в Supabase.

## Можливості

- Щоденник з власними прийомами їжі, пошуком і сканером Open Food Facts, порціями та snapshot КБЖВ.
- Обране, копіювання прийомів/дня, рецепти з розрахунком на 100 г і план харчування на тиждень.
- Каталог продуктів з власними позиціями й AI-оцінка КБЖВ через захищену Vercel-функцію.
- Тренування з MET, вода з власними швидкими кнопками, вага, заміри, нотатки, теги й нагадування.
- Графіки прогресу, тижневий баланс, рекомендація щодо норми та експорт/імпорт JSON і CSV.
# fit-track
