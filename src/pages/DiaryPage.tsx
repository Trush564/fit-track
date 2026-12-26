import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Barcode, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Heart, History, Pencil, Plus, Search, Settings2, Trash2 } from 'lucide-react'
import { BarcodeScanner } from '../components/diary/BarcodeScanner.tsx'
import { FoodForm } from '../components/diary/FoodForm.tsx'
import { Button } from '../components/ui/Button.tsx'
import { Modal } from '../components/ui/Modal.tsx'
import { TextField } from '../components/ui/TextField.tsx'
import { useProfile } from '../hooks/useProfile.tsx'
import { useTracker } from '../hooks/useTracker.tsx'
import {
  addFavorite,
  addMeasurement,
  addPlan,
  addWater,
  addWorkout,
  applyPlan,
  copyFoodLogs,
  createMeasurementType,
  createFood,
  createMeal,
  deleteFood,
  deleteFoodLog,
  deleteFavorite,
  deleteMeal,
  deleteMeasurementType,
  deletePlan,
  deleteTag,
  deleteWaterPreset,
  deleteWorkout,
  deleteWorkoutType,
  insertFoodLog,
  insertFoodLogs,
  renameBrand,
  reorder,
  replaceRecipeIngredients,
  saveDaily,
  saveCustomCatalogFood,
  saveMeasurementType,
  saveReminder,
  saveTag,
  saveWaterPreset,
  saveWorkoutType,
  searchFoodCatalog,
  updateFood,
  updateMeal,
  updateMeasurementVisibility,
  updateTagVisibility,
} from '../lib/trackingDb.ts'
import {
  buildPortion,
  draftFromFood,
  estimateWorkoutKcal,
  macrosForGrams,
  newId as nutritionId,
  recipePer100g,
  unitLabel,
} from '../lib/nutrition.ts'
import { lookupBarcode } from '../lib/openFoodFacts.ts'
import { getSupabase } from '../lib/supabase.ts'
import { addIsoDays, formatShortDate } from '../utils/dates.ts'
import { formatKcal, formatNumber } from '../utils/numbers.ts'
import type { ComposerSeed, CyclePhase, FoodItem, FoodLog, FoodUnit, Intensity } from '../types/tracking.ts'
import type { CatalogFoodInput } from '../lib/trackingDb.ts'

type Panel = 'food' | 'workout' | 'water' | 'weight' | 'meal' | 'recipe' | 'plan' | 'measurement' | 'measurement-log' | null
type AiFood = { name: string; grams: number; calories: number; protein: number; fat: number; carbs: number }

export function DiaryPage() {
  const tracker = useTracker()
  const trackerRun = tracker.run
  const trackerUserId = tracker.userId
  const { profile } = useProfile()
  const [panel, setPanel] = useState<Panel>(null)
  const [mealId, setMealId] = useState<string | null>(null)
  const [foodId, setFoodId] = useState<string | null>(null)
  const [editingFoodId, setEditingFoodId] = useState<string | null>(null)
  const [foodSearch, setFoodSearch] = useState('')
  const [foodSeed, setFoodSeed] = useState<ComposerSeed | null>(null)
  const [catalogFoods, setCatalogFoods] = useState<CatalogFoodInput[]>([])
  const [foodMode, setFoodMode] = useState<'catalog' | 'ai'>('catalog')
  const [aiDescription, setAiDescription] = useState('')
  const [aiFoods, setAiFoods] = useState<AiFood[]>([])
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [portion, setPortion] = useState('100')
  const [unit, setUnit] = useState('g')
  const [copySource, setCopySource] = useState('')
  const [manualWater, setManualWater] = useState('')
  const [waterAmount, setWaterAmount] = useState('250')
  const [waterPresetForm, setWaterPresetForm] = useState(false)
  const [measurementLogId, setMeasurementLogId] = useState<string | null>(null)
  const [measurementHistoryId, setMeasurementHistoryId] = useState<string | null>(null)
  const [mealName, setMealName] = useState('')
  const [planDate, setPlanDate] = useState(tracker.date)
  const [recipeName, setRecipeName] = useState('')
  const [recipeYield, setRecipeYield] = useState('')
  const [recipeFood, setRecipeFood] = useState('')
  const [recipeGrams, setRecipeGrams] = useState('')
  const [recipeParts, setRecipeParts] = useState<Array<{ food: FoodItem; grams: number }>>([])
  const [pending, setPending] = useState(false)

  const meals = tracker.meals.filter((meal) => meal.isVisible).sort((a, b) => a.sortOrder - b.sortOrder)
  const logs = tracker.logs.filter((log) => log.logDate === tracker.date)
  const workouts = tracker.workouts.filter((workout) => workout.logDate === tracker.date)
  const metric = tracker.metrics.find((item) => item.logDate === tracker.date)
  const foods = tracker.foods.filter((food) =>
    `${food.name} ${food.brand ?? ''}`.toLocaleLowerCase('uk').includes(foodSearch.toLocaleLowerCase('uk')),
  )
  const selectedFood = tracker.foods.find((food) => food.id === foodId) ??
    catalogFoods.map(catalogFoodItem).find((food) => food.id === foodId)
  const totals = logs.reduce(
    (sum, log) => ({
      kcal: sum.kcal + log.kcal,
      protein: sum.protein + log.proteinG,
      fat: sum.fat + log.fatG,
      carbs: sum.carbs + log.carbsG,
    }),
    { kcal: 0, protein: 0, fat: 0, carbs: 0 },
  )
  const currentWater = metric?.waterMl ?? 0
  const activePanel = panel ?? tracker.quick
  const recipeTotals = useMemo(
    () =>
      recipePer100g(
        recipeParts.map(({ food, grams }) => ({
          grams,
          kcalPer100g: food.kcalPer100g,
          proteinPer100g: food.proteinPer100g,
          fatPer100g: food.fatPer100g,
          carbsPer100g: food.carbsPer100g,
        })),
        Number(recipeYield),
      ),
    [recipeParts, recipeYield],
  )
  useEffect(() => {
    if (panel !== 'food' || foodSeed || editingFoodId || foodMode !== 'catalog') return
    let active = true
    const timer = window.setTimeout(() => {
      void searchFoodCatalog(foodSearch).then((result) => {
        if (active) setCatalogFoods(result)
      }).catch((reason: unknown) => {
        if (active) {
          setCatalogFoods([])
          void trackerRun(async () => { throw reason })
        }
      })
    }, 220)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [editingFoodId, foodMode, foodSearch, foodSeed, panel, trackerRun, trackerUserId])

  function closePanel() {
    setPanel(null)
    setFoodId(null)
    setEditingFoodId(null)
    setFoodSeed(null)
    setFoodSearch('')
    setMealId(null)
    setFoodMode('catalog')
    setAiFoods([])
    setAiError('')
    setWaterPresetForm(false)
    setMeasurementLogId(null)
    tracker.closeQuick()
  }

  function showPanel(next: Panel, selectedMeal?: string) {
    setMealId(selectedMeal ?? null)
    setPanel(next)
  }

  async function perform(action: () => Promise<void>, success?: string) {
    const ok = await tracker.run(action, success)
    if (ok) closePanel()
  }

  async function saveFoodLog(event: FormEvent) {
    event.preventDefault()
    const targetMealId = mealId ?? tracker.quickMealId ?? meals[0]?.id
    if (!selectedFood || !targetMealId) {
      await tracker.run(async () => { throw new Error('Спочатку створіть або виберіть прийом їжі.') })
      return
    }
    const amount = Number(portion.replace(',', '.'))
    const value = buildPortion(selectedFood, amount, unit)
    if (!value) {
      await tracker.run(async () => { throw new Error('Вкажіть коректну кількість і одиницю продукту.') })
      return
    }
    await perform(
      () =>
        insertFoodLog(tracker.userId, {
          logDate: tracker.date,
          mealTypeId: targetMealId,
          foodItemId: selectedFood.id.startsWith('catalog:') ? null : selectedFood.id,
          name: selectedFood.name,
          ...value,
        }),
      'Додано до щоденника.',
    )
  }

  async function saveNewFood(value: Parameters<typeof createFood>[1], editId?: string) {
    setPending(true)
    const ok = await tracker.run(
      async () => {
        let foodItemId: string
        if (editId) {
          await updateFood(tracker.userId, editId, value)
          foodItemId = editId
        } else {
          foodItemId = await createFood(tracker.userId, value)
        }
        await saveCustomCatalogFood(tracker.userId, value, foodItemId)
      },
      editId ? 'Продукт оновлено.' : 'Продукт додано.',
    )
    setPending(false)
    if (ok && !editId) {
      setFoodSeed(null)
      setFoodId(null)
    } else if (ok) closePanel()
  }

  async function handleBarcode(code: string) {
    setScanOpen(false)
    const ok = await tracker.run(async () => {
      const hit = await lookupBarcode(code)
      if (!hit) {
        setFoodSeed({ barcode: code, notFound: true })
        setPanel('food')
        return
      }
      setFoodSeed({
        barcode: code,
        name: hit.name,
        brand: hit.brand ?? '',
        kcalPer100g: hit.kcalPer100g ?? undefined,
        proteinPer100g: hit.proteinPer100g ?? undefined,
        fatPer100g: hit.fatPer100g ?? undefined,
        carbsPer100g: hit.carbsPer100g ?? undefined,
        notFound: hit.kcalPer100g == null || hit.proteinPer100g == null || hit.fatPer100g == null || hit.carbsPer100g == null,
      })
      if (hit.name && tracker.foods.some((food) => food.barcode === code)) {
        const found = tracker.foods.find((food) => food.barcode === code)
        if (found) {
          setFoodId(found.id)
          setPanel('food')
          return
        }
      }
      setPanel('food')
    })
    if (!ok) setPanel('food')
  }

  async function addFavoriteLog(favoriteId: string) {
    const favorite = tracker.favorites.find((item) => item.id === favoriteId)
    const food = favorite?.foodItemId ? tracker.foods.find((item) => item.id === favorite.foodItemId) : null
    const targetMeal = favorite?.mealTypeId && meals.some((meal) => meal.id === favorite.mealTypeId)
      ? favorite.mealTypeId
      : meals[0]?.id
    if (!favorite || !targetMeal || !food) return
    const value = macrosForGrams(food, favorite.grams)
    await tracker.run(
      () =>
        insertFoodLog(tracker.userId, {
          logDate: tracker.date,
          mealTypeId: targetMeal,
          foodItemId: food.id,
          name: favorite.name,
          grams: favorite.grams,
          portion: favorite.portion,
          unit: favorite.unit,
          ...value,
        }),
      'Обране додано.',
    )
  }

  async function saveRecipe(event: FormEvent) {
    event.preventDefault()
    if (!recipeTotals || !recipeName.trim()) return
    await perform(async () => {
      const id = await createFood(tracker.userId, {
        name: recipeName.trim(),
        brand: null,
        barcode: null,
        kcalPer100g: recipeTotals.kcalPer100g,
        proteinPer100g: recipeTotals.proteinPer100g,
        fatPer100g: recipeTotals.fatPer100g,
        carbsPer100g: recipeTotals.carbsPer100g,
        isRecipe: true,
        defaultUnit: 'g',
        servingGrams: null,
        measures: [],
      })
      await replaceRecipeIngredients(
        tracker.userId,
        id,
        recipeParts.map(({ food, grams }) => ({ foodItemId: food.id, name: food.name, grams })),
      )
    }, 'Рецепт збережено як продукт.')
  }

  async function saveWorkout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const typeId = String(form.get('type') ?? '')
    const durationMin = Number(form.get('duration'))
    const intensity = String(form.get('intensity')) as Intensity
    const type = tracker.workoutTypes.find((item) => item.id === typeId)
    if (!type || !(durationMin > 0)) {
      await tracker.run(async () => { throw new Error('Оберіть тип тренування і вкажіть тривалість більше нуля.') })
      return
    }
    const estimate = estimateWorkoutKcal({
      met: type.met,
      kcalPerMin: type.kcalPerMin,
      weightKg: metric?.weightKg ?? profile?.currentWeightKg ?? null,
      durationMin,
      intensity,
    })
    const manuallyEntered = String(form.get('kcal') ?? '')
    const kcalBurned = manuallyEntered ? Number(manuallyEntered) : estimate
    if (kcalBurned == null || !Number.isFinite(kcalBurned) || kcalBurned < 0) {
      await tracker.run(async () => { throw new Error('Не вдалося оцінити ккал. Вкажіть їх вручну або додайте MET для типу активності.') })
      return
    }
    await perform(
      () =>
        addWorkout(tracker.userId, {
          logDate: tracker.date,
          workoutTypeId: typeId,
          durationMin,
          intensity,
          kcalBurned,
          note: String(form.get('note') ?? '').trim() || null,
        }),
      'Тренування збережено.',
    )
  }

  async function recognizeFoodWithAi() {
    const description = aiDescription.trim()
    if (!description) {
      setAiError('Опишіть їжу, наприклад: «2 яйця і 150 г гречки».')
      return
    }
    setAiLoading(true)
    setAiError('')
    try {
      const { data: sessionData, error: sessionError } = await getSupabase().auth.getSession()
      if (sessionError) throw new Error(sessionError.message)
      const token = sessionData.session?.access_token
      if (!token) throw new Error('Сесія завершилася. Увійдіть знову.')
      const response = await fetch('/api/ai-food', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ description }),
      })
      let result: AiFood[] | { error?: string }
      try {
        result = await response.json() as AiFood[] | { error?: string }
      } catch {
        throw new Error('Сервер AI повернув некоректну відповідь. Перевірте конфігурацію деплою.')
      }
      if (!response.ok) throw new Error(!Array.isArray(result) ? result.error || 'Не вдалося розпізнати їжу.' : 'Не вдалося розпізнати їжу.')
      if (!Array.isArray(result) || result.length === 0) {
        throw new Error('AI не знайшов продуктів у цьому описі.')
      }
      setAiFoods(result)
    } catch (reason) {
      setAiError(reason instanceof Error ? reason.message : 'Не вдалося розпізнати їжу.')
      setAiFoods([])
    } finally {
      setAiLoading(false)
    }
  }

  async function saveAiFoods() {
    const targetMealId = mealId ?? tracker.quickMealId ?? meals[0]?.id
    if (!targetMealId || aiFoods.length === 0) {
      await tracker.run(async () => { throw new Error('Оберіть прийом їжі та розпізнайте продукти.') })
      return
    }
    if (aiFoods.some((item) =>
      !item.name.trim() || !(item.grams > 0) ||
      ![item.calories, item.protein, item.fat, item.carbs].every((value) => Number.isFinite(value) && value >= 0),
    )) {
      await tracker.run(async () => { throw new Error('Перевірте кількість і КБЖВ розпізнаних продуктів.') })
      return
    }
    await perform(
      () => insertFoodLogs(tracker.userId, aiFoods.map((item) => ({
        logDate: tracker.date,
        mealTypeId: targetMealId,
        foodItemId: null,
        name: item.name.trim(),
        grams: item.grams,
        portion: item.grams,
        unit: 'g',
        kcal: item.calories,
        proteinG: item.protein,
        fatG: item.fat,
        carbsG: item.carbs,
      }))),
      'Розпізнані страви додано до щоденника.',
    )
  }

  async function saveWeight(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const weightKg = Number(String(form.get('weight') ?? '').replace(',', '.'))
    if (!(weightKg > 0) || !Number.isFinite(weightKg)) {
      await tracker.run(async () => { throw new Error('Вкажіть вагу більше нуля.') })
      return
    }
    await perform(() => saveDaily(tracker.userId, tracker.date, { weightKg }), 'Вагу записано.')
  }

  async function saveDayNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const rawWeight = String(form.get('weight') ?? '').trim()
    const rawSleep = String(form.get('sleep') ?? '').trim()
    const rawEnergy = String(form.get('energy') ?? '')
    const rawMood = String(form.get('mood') ?? '')
    const weightKg = rawWeight ? Number(rawWeight.replace(',', '.')) : null
    const sleepHours = rawSleep ? Number(rawSleep.replace(',', '.')) : null
    const energy = rawEnergy ? Number(rawEnergy) : null
    const mood = rawMood ? Number(rawMood) : null
    if ((weightKg != null && (!Number.isFinite(weightKg) || weightKg <= 0)) ||
        (sleepHours != null && (!Number.isFinite(sleepHours) || sleepHours < 0 || sleepHours > 24)) ||
        (energy != null && (!Number.isInteger(energy) || energy < 1 || energy > 5)) ||
        (mood != null && (!Number.isInteger(mood) || mood < 1 || mood > 5))) {
      await tracker.run(async () => { throw new Error('Перевірте вагу, сон, енергію та настрій.') })
      return
    }
    await perform(
      () => saveDaily(tracker.userId, tracker.date, { weightKg, sleepHours, energy, mood, note: String(form.get('note') ?? '').trim() || null }),
      'Нотатки дня збережено.',
    )
  }

  async function saveMeal(event: FormEvent) {
    event.preventDefault()
    const name = mealName.trim()
    if (!name) return
    const ok = await tracker.run(() => createMeal(tracker.userId, name, tracker.meals.length + 1), 'Прийом їжі створено.')
    if (ok) {
      setMealName('')
      closePanel()
    }
  }

  async function saveNewMeasurementType(event: FormEvent<HTMLFormElement>) {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const name = String(form.get('name') ?? '').trim()
      const unit = String(form.get('unit') ?? 'см')
      const targetValue = String(form.get('target') ?? '').trim()
      const rawValue = String(form.get('value') ?? '').trim()
      const target = targetValue ? Number(targetValue.replace(',', '.')) : null
      const value = rawValue ? Number(rawValue.replace(',', '.')) : null
      if (!name || (target != null && (!Number.isFinite(target) || target <= 0)) ||
          (value != null && (!Number.isFinite(value) || value <= 0))) {
        await tracker.run(async () => { throw new Error('Перевірте назву, ціль і значення заміру.') })
        return
      }
      await perform(async () => {
        const id = await createMeasurementType(tracker.userId, {
          name,
          unit,
          targetValue: target,
          sortOrder: tracker.measurementTypes.length + 1,
        })
        if (value != null) {
          await addMeasurement(tracker.userId, { logDate: tracker.date, measurementTypeId: id, value })
        }
      }, value == null ? 'Тип заміру створено.' : 'Замір створено й записано.')
  }

  return (
    <div className="stack">
      {tracker.error ? <p className="banner">{tracker.error}</p> : null}
      <section className="card stack">
        <div className="row-between">
          <div>
            <h2 className="text-lg font-semibold">Щоденник</h2>
            <p className="hint">{diaryDateLabel(tracker.date, tracker.today)}</p>
          </div>
          <div className="row">
            <Button variant="secondary" onClick={() => tracker.setDate(tracker.today)}>Сьогодні</Button>
            <Button variant="ghost" aria-label="Попередній день" onClick={() => tracker.setDate(addDays(tracker.date, -1))}>‹</Button>
            <TextField label="Дата" type="date" value={tracker.date} onChange={(event) => tracker.setDate(event.target.value)} />
            <Button variant="ghost" aria-label="Наступний день" onClick={() => tracker.setDate(addDays(tracker.date, 1))}>›</Button>
          </div>
        </div>
        <div className="stat-grid">
          <div><p className="stat-label">З’їдено</p><p className="text-lg font-semibold">{formatKcal(totals.kcal)} ккал</p></div>
          <div><p className="stat-label">Б / Ж / В</p><p className="text-lg font-semibold">{formatNumber(totals.protein, 1)} / {formatNumber(totals.fat, 1)} / {formatNumber(totals.carbs, 1)} г</p></div>
          <div><p className="stat-label">Вода</p><p className="text-lg font-semibold">{formatNumber(currentWater)} мл</p></div>
          <div><p className="stat-label">Тренування</p><p className="text-lg font-semibold">{formatKcal(workouts.reduce((sum, item) => sum + item.kcalBurned, 0))} ккал</p></div>
        </div>
      </section>

      <section className="card stack">
        <div className="row-between"><h2 className="text-lg font-semibold">Прийоми їжі</h2><Button variant="secondary" onClick={() => showPanel('meal')}><Plus size={16} /> Додати секцію</Button></div>
        {meals.map((meal) => {
          const mealLogs = logs.filter((log) => log.mealTypeId === meal.id)
          return (
            <article key={meal.id} className="meal-card stack">
              <div className="row-between">
                <h3 className="font-semibold">{meal.name}</h3>
                <div className="row meal-actions">
                  <Button variant="ghost" aria-label={`Додати їжу до ${meal.name}`} title="Додати їжу" onClick={() => showPanel('food', meal.id)}><Plus size={17} /></Button>
                  <Button variant="ghost" aria-label={`Перейменувати ${meal.name}`} title="Перейменувати" onClick={() => renameMeal(meal.id)}><Pencil size={15} /></Button>
                  <Button variant="ghost" aria-label={`Приховати ${meal.name}`} title="Приховати" onClick={() => void tracker.run(() => updateMeal(tracker.userId, meal.id, { isVisible: false }), 'Секцію приховано.')}><EyeOff size={16} /></Button>
                  <Button variant="ghost" aria-label={`Перемістити ${meal.name} вгору`} title="Вгору" onClick={() => moveMeal(meal.id, -1)}><ChevronUp size={17} /></Button>
                  <Button variant="ghost" aria-label={`Перемістити ${meal.name} вниз`} title="Вниз" onClick={() => moveMeal(meal.id, 1)}><ChevronDown size={17} /></Button>
                  {!meal.isBuiltin ? <Button variant="ghost" aria-label={`Видалити ${meal.name}`} title="Видалити" onClick={() => deleteMealWithConfirmation(meal.id)}><Trash2 size={15} /></Button> : null}
                </div>
              </div>
              {mealLogs.map((log) => (
                <div key={log.id} className="row-between log-row">
                  <div>
                    <p className="font-medium">{log.name}</p>
                    <p className="hint">{formatNumber(log.portion ?? log.grams, 1)} {log.portion == null ? 'г' : displayUnit(log, tracker.foods)} · {formatKcal(log.kcal)} ккал · Б {formatNumber(log.proteinG, 1)} / Ж {formatNumber(log.fatG, 1)} / В {formatNumber(log.carbsG, 1)} г</p>
                  </div>
                  <div className="row">
                    {log.foodItemId ? <Button variant="ghost" aria-label="Додати в обране" onClick={() => favoriteLog(log)}><Heart size={16} /></Button> : null}
                    <Button variant="ghost" aria-label="Видалити запис їжі" onClick={() => void tracker.run(() => deleteFoodLog(tracker.userId, log.id), 'Запис видалено.')}><Trash2 size={16} /></Button>
                  </div>
                </div>
              ))}
              {mealLogs.length === 0 ? <p className="hint">Поки порожньо.</p> : null}
              <p className="hint">Разом: {formatKcal(mealLogs.reduce((sum, item) => sum + item.kcal, 0))} ккал</p>
            </article>
          )
        })}
        {tracker.meals.filter((meal) => !meal.isVisible).map((meal) => (
          <div className="row-between" key={meal.id}>
            <span className="hint">{meal.name} · приховано</span>
            <Button variant="ghost" aria-label={`Показати ${meal.name}`} title="Показати" onClick={() => void tracker.run(() => updateMeal(tracker.userId, meal.id, { isVisible: true }), 'Секцію відновлено.')}><Eye size={16} /></Button>
          </div>
        ))}
      </section>

      {tracker.favorites.length > 0 ? (
        <section className="card stack">
          <h2 className="text-lg font-semibold">Обране · додати в один клік</h2>
          <div className="row">
            {tracker.favorites.map((favorite) => (
              <span className="row" key={favorite.id}>
                <Button variant="secondary" onClick={() => void addFavoriteLog(favorite.id)}>
                  <Heart size={15} /> {favorite.name} · {formatNumber(favorite.grams)} г
                </Button>
                <Button variant="ghost" aria-label={`Прибрати ${favorite.name} з обраного`} onClick={() => void tracker.run(() => deleteFavorite(tracker.userId, favorite.id))}><Trash2 size={15} /></Button>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card stack">
        <div className="row-between"><h2 className="text-lg font-semibold">Вода</h2><div className="row"><p>{formatNumber(currentWater)} / {formatNumber(tracker.waterGoalMl)} мл</p><Button variant="secondary" onClick={() => showPanel('water')}><Plus size={16} /> Вода</Button></div></div>
        <div className="progress-track"><span style={{ width: `${Math.min(100, (currentWater / tracker.waterGoalMl) * 100)}%` }} /></div>
        <div className="row">
          {tracker.presets.map((preset) => (
            <div className="row" key={preset.id}>
              <Button variant="secondary" onClick={() => void tracker.run(() => addWater(tracker.userId, tracker.date, preset.amountMl), `Додано ${preset.amountMl} мл води.`)}>{preset.label}</Button>
              <Button variant="ghost" aria-label={`Видалити кнопку ${preset.label}`} title="Видалити швидку кнопку" onClick={() => {
                if (confirm(`Видалити пресет води «${preset.label}»? Записану воду це не змінить.`)) {
                  void tracker.run(() => deleteWaterPreset(tracker.userId, preset.id), 'Пресет видалено.')
                }
              }}><Trash2 size={15} /></Button>
            </div>
          ))}
          <Button variant="secondary" onClick={() => { setWaterPresetForm(true); showPanel('water') }}><Plus size={16} /> Свій пресет</Button>
          <Button variant="ghost" onClick={() => {
            const raw = prompt('Скільки мл відняти від денного підсумку?', '250')
            if (raw == null) return
            const amount = Number(raw.replace(',', '.'))
            if (!Number.isFinite(amount) || amount <= 0) {
              void tracker.run(async () => { throw new Error('Вкажіть об’єм більше нуля.') })
              return
            }
            if (confirm(`Відняти ${formatNumber(amount)} мл від записаної води за цей день?`)) {
              void tracker.run(() => addWater(tracker.userId, tracker.date, -amount), `${formatNumber(amount)} мл віднято.`)
            }
          }}>Відняти воду</Button>
          <TextField label="Додати мл" inputMode="numeric" value={manualWater} onChange={(event) => setManualWater(event.target.value)} />
          <Button onClick={() => {
            const amount = Number(manualWater)
            if (amount > 0) void tracker.run(() => addWater(tracker.userId, tracker.date, amount), `Додано ${amount} мл.`).then((ok) => { if (ok) setManualWater('') })
          }}>Додати</Button>
        </div>
      </section>

      <section className="card stack">
        <div className="row-between"><h2 className="text-lg font-semibold">Активність</h2><Button variant="secondary" onClick={() => showPanel('workout')}><Plus size={16} /> Тренування</Button></div>
        {workouts.map((workout) => <div key={workout.id} className="row-between log-row"><span>{tracker.workoutTypes.find((type) => type.id === workout.workoutTypeId)?.name ?? 'Активність'} · {workout.durationMin} хв · {formatKcal(workout.kcalBurned)} ккал {workout.note ? `· ${workout.note}` : ''}</span><Button variant="ghost" aria-label="Видалити тренування" onClick={() => void tracker.run(() => deleteWorkout(tracker.userId, workout.id))}><Trash2 size={16} /></Button></div>)}
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Вага, заміри й нотатки дня</h2>
        <form key={`${tracker.date}-${metric?.weightKg ?? ''}-${metric?.sleepHours ?? ''}-${metric?.energy ?? ''}-${metric?.mood ?? ''}`} className="stack" onSubmit={(event) => void saveDayNotes(event)}>
          <div className="stat-grid">
            <TextField label="Вага, кг" name="weight" inputMode="decimal" defaultValue={metric?.weightKg == null ? '' : String(metric.weightKg)} />
            <TextField label="Сон, год" name="sleep" inputMode="decimal" defaultValue={metric?.sleepHours == null ? '' : String(metric.sleepHours)} />
            <TextField label="Енергія 1–5" name="energy" inputMode="numeric" defaultValue={metric?.energy == null ? '' : String(metric.energy)} />
            <TextField label="Настрій 1–5" name="mood" inputMode="numeric" defaultValue={metric?.mood == null ? '' : String(metric.mood)} />
          </div>
          <label className="label">Нотатка дня<textarea name="note" className="input textarea" defaultValue={metric?.note ?? ''} /></label>
          <div className="row">
            <label className="label">Цикл<select className="input" value={metric?.cyclePhase ?? ''} onChange={(event) => void tracker.run(() => saveDaily(tracker.userId, tracker.date, { cyclePhase: (event.target.value || null) as CyclePhase | null }))}><option value="">Не вказано</option><option value="menstruation">Менструація</option><option value="follicular">Фолікулярна</option><option value="ovulation">Овуляція</option><option value="luteal">Лютеїнова</option></select></label>
            <Button type="submit">Зберегти дані дня</Button>
          </div>
        </form>
        <div className="stack">
          <div className="row-between"><h3 className="font-semibold">Заміри</h3><Button variant="secondary" onClick={() => showPanel('measurement')}><Plus size={16} /> Додати замір</Button></div>
          {tracker.measurementTypes.filter((item) => !item.isHidden).map((type) => {
            const value = tracker.measurementLogs.find((item) => item.logDate === tracker.date && item.measurementTypeId === type.id)
            return <div key={type.id} className="row-between log-row"><span>{type.name}: {value ? `${formatNumber(value.value, 1)} ${type.unit}` : '—'}</span><div className="row meal-actions measure-actions">
              <Button variant="ghost" aria-label={`Додати значення ${type.name}`} title="Записати замір" onClick={() => { setMeasurementLogId(type.id); setPanel('measurement-log') }}><Plus size={16} /></Button>
              <Button variant="ghost" aria-label={`Історія заміру ${type.name}`} title="Історія" onClick={() => setMeasurementHistoryId(type.id)}><History size={16} /></Button>
              <Button variant="ghost" aria-label={`Редагувати замір ${type.name}`} title="Редагувати" onClick={() => editMeasurementType(type.id)}><Pencil size={15} /></Button>
              <Button variant="ghost" aria-label={`Приховати замір ${type.name}`} title="Приховати" onClick={() => void tracker.run(() => updateMeasurementVisibility(tracker.userId, type.id, true), 'Замір приховано.')}><EyeOff size={15} /></Button>
              <Button variant="ghost" aria-label={`Перемістити ${type.name} вгору`} title="Вгору" onClick={() => moveMeasurement(type.id, -1)}><ChevronUp size={16} /></Button>
              <Button variant="ghost" aria-label={`Перемістити ${type.name} вниз`} title="Вниз" onClick={() => moveMeasurement(type.id, 1)}><ChevronDown size={16} /></Button>
              {!type.isBuiltin ? <Button variant="ghost" aria-label={`Видалити замір ${type.name}`} title="Видалити" onClick={() => {
                if (confirm(`Видалити замір «${type.name}» разом з усією його історією?`)) {
                  void tracker.run(() => deleteMeasurementType(tracker.userId, type.id), 'Тип заміру та його історію видалено.')
                }
              }}><Trash2 size={15} /></Button> : null}
            </div></div>
          })}
          {tracker.measurementTypes.filter((item) => item.isHidden).map((type) => <div key={type.id} className="row-between log-row"><span className="hint">{type.name} · приховано</span><Button variant="ghost" aria-label={`Показати замір ${type.name}`} title="Показати" onClick={() => void tracker.run(() => updateMeasurementVisibility(tracker.userId, type.id, false), 'Замір відновлено.')}><Eye size={16} /></Button></div>)}
          {tracker.tags.filter((tag) => tag.isVisible).length ? <div className="row"><strong>Теги:</strong>{tracker.tags.filter((tag) => tag.isVisible).map((tag) => <span key={tag.id} className="row"><Button variant="secondary" onClick={() => void tracker.run(() => saveDaily(tracker.userId, tracker.date, { customValues: { ...(metric?.customValues ?? {}), [tag.id]: tag.kind === 'flag' ? !(metric?.customValues[tag.id] === true) : prompt(`Значення для «${tag.name}»`, String(metric?.customValues[tag.id] ?? '')) ?? '' } }))}>{tag.name}{metric?.customValues[tag.id] ? ' ✓' : ''}</Button><Button variant="ghost" aria-label={`Налаштувати тег ${tag.name}`} onClick={() => manageTag(tag.id)}><Settings2 size={15} /></Button></span>)}</div> : null}
          {tracker.tags.filter((tag) => !tag.isVisible).map((tag) => <Button key={tag.id} variant="ghost" onClick={() => void tracker.run(() => updateTagVisibility(tracker.userId, tag.id, true))}>Показати тег «{tag.name}»</Button>)}
          <div className="row">
            <Button variant="secondary" onClick={() => void createTag()}>Створити тег</Button>
            <Button variant="secondary" onClick={() => void createReminder()}>Нагадування</Button>
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Копіювати, планувати та рецепти</h2>
        <div className="row">
          <TextField label="Копіювати з дати" type="date" value={copySource} onChange={(event) => setCopySource(event.target.value)} />
          <Button variant="secondary" onClick={() => {
            if (!copySource) return
            void tracker.run(async () => { await copyFoodLogs(tracker.userId, copySource, tracker.date) }, 'День скопійовано.')
          }}><Copy size={16} /> Весь день</Button>
          {meals.map((meal) => <Button key={meal.id} variant="secondary" onClick={() => {
            if (!copySource) return
            void tracker.run(async () => { await copyFoodLogs(tracker.userId, copySource, tracker.date, meal.id) }, `${meal.name} скопійовано.`)
          }}>{meal.name}</Button>)}
        </div>
        <div className="row">
          <Button variant="secondary" onClick={() => showPanel('recipe')}>Калькулятор рецептів</Button>
          <Button variant="secondary" onClick={() => { setPlanDate(tracker.date); showPanel('plan') }}>Планувальник дня / тижня</Button>
          <Button variant="secondary" onClick={() => void manageWorkouts()}>Типи тренувань</Button>
          <Button variant="secondary" onClick={() => void manageFood()}>Продукти й бренди</Button>
        </div>
        <div className="stack">
          <div className="row">
            <TextField label="План на дату" type="date" value={planDate} onChange={(event) => setPlanDate(event.target.value)} />
            <Button variant="secondary" onClick={() => void tracker.run(async () => { await applyPlan(tracker.userId, planDate, tracker.plans) }, `План на ${formatShortDate(planDate)} застосовано.`)}>Застосувати день</Button>
          </div>
          {tracker.plans.filter((item) => item.planDate >= planDate && item.planDate <= addDays(planDate, 6)).map((item) => <div key={item.id} className="row-between log-row"><span>{formatShortDate(item.planDate)} · {item.name} · {formatKcal(item.kcal)} ккал</span><Button variant="ghost" aria-label="Видалити з плану" onClick={() => void tracker.run(() => deletePlan(tracker.userId, item.id))}><Trash2 size={15} /></Button></div>)}
        </div>
      </section>

      {activePanel ? renderPanel() : null}
      {measurementHistoryId ? (() => {
        const type = tracker.measurementTypes.find((item) => item.id === measurementHistoryId)
        const history = tracker.measurementLogs
          .filter((item) => item.measurementTypeId === measurementHistoryId)
          .sort((a, b) => b.logDate.localeCompare(a.logDate))
        return type ? <Modal title={`Історія · ${type.name}`} onClose={() => setMeasurementHistoryId(null)}>
          {history.length ? <div className="stack">{history.map((item) => <div key={item.id} className="row-between log-row"><span>{formatShortDate(item.logDate)}</span><strong>{formatNumber(item.value, 1)} {type.unit}</strong></div>)}</div> : <p className="hint">Історія цього заміру поки порожня.</p>}
        </Modal> : null
      })() : null}
      {scanOpen ? <BarcodeScanner onClose={() => setScanOpen(false)} onCode={(code) => void handleBarcode(code)} /> : null}
    </div>
  )

  function renderPanel() {
    if (activePanel === 'food') {
      const editing = editingFoodId ? tracker.foods.find((food) => food.id === editingFoodId) : null
      return (
        <Modal title={editing ? 'Редагувати продукт' : foodSeed ? 'Новий продукт' : selectedFood ? `Додати: ${selectedFood.name}` : 'Додати їжу'} onClose={closePanel}>
          {editing ? <FoodForm key={editing.id} initial={draftFromFood(editing)} submitLabel="Зберегти продукт" pending={pending} onSubmit={(parsed) => void saveNewFood(parsed.value, editing.id)} /> :
            foodSeed ? <div className="stack">{foodSeed.notFound ? <p className="banner banner-calm">У Open Food Facts не знайшлося повної картки. Перевірте дані або введіть продукт вручну.</p> : null}<FoodForm key={foodSeed.barcode ?? foodSeed.name ?? 'seed'} initial={draftFromSeed(foodSeed)} submitLabel="Зберегти продукт" pending={pending} onSubmit={(parsed) => void saveNewFood(parsed.value)} /></div> :
              selectedFood ? (
                <form className="stack" onSubmit={(event) => void saveFoodLog(event)}>
                  <Button variant="ghost" onClick={() => setFoodId(null)}>‹ До списку продуктів</Button>
                  <p className="hint">{selectedFood.brand ?? 'Власний продукт'} · на 100 г: {selectedFood.kcalPer100g} ккал, Б {selectedFood.proteinPer100g}, Ж {selectedFood.fatPer100g}, В {selectedFood.carbsPer100g}</p>
                  <TextField label="Кількість" inputMode="decimal" value={portion} onChange={(event) => setPortion(event.target.value)} />
                  <label className="label">Одиниця<select className="input" value={unit} onChange={(event) => setUnit(event.target.value)}>{foodUnits(selectedFood).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                  {(() => { const result = buildPortion(selectedFood, Number(portion.replace(',', '.')), unit); return result ? <p className="hint">Запис: {formatNumber(result.grams)} г · {formatKcal(result.kcal)} ккал</p> : <p className="field-error">Для цієї міри вкажіть вагу продукту.</p> })()}
                  <Button type="submit">Додати в {meals.find((meal) => meal.id === mealId)?.name ?? 'прийом'}</Button>
                </form>
              ) : (
                <div className="stack">
                  <div className="row">
                    <Button variant={foodMode === 'catalog' ? 'primary' : 'secondary'} onClick={() => setFoodMode('catalog')}>Пошук продуктів</Button>
                    <Button variant={foodMode === 'ai' ? 'primary' : 'secondary'} onClick={() => setFoodMode('ai')}>Додати з AI</Button>
                    {foodMode === 'catalog' ? <Button variant="secondary" onClick={() => setScanOpen(true)}><Barcode size={16} /> Сканувати</Button> : null}
                  </div>
                  {foodMode === 'catalog' ? <>
                    <TextField label="Пошук продукту або бренду" value={foodSearch} onChange={(event) => setFoodSearch(event.target.value)} />
                    <div className="scroll-list">
                      {foods.map((food) => <button key={food.id} type="button" className="action" onClick={() => { setFoodId(food.id); setUnit(food.defaultUnit); setPortion(food.defaultUnit === 'g' || food.defaultUnit === 'ml' ? '100' : '1') }}><Search size={16} /><span>{food.name}{food.brand ? ` · ${food.brand}` : ''} <small className="hint">{food.kcalPer100g} ккал / 100 г</small></span></button>)}
                      {catalogFoods.filter((item) => !tracker.foods.some((food) => food.name.toLocaleLowerCase('uk') === item.name.toLocaleLowerCase('uk'))).map((item) => <button key={`catalog:${item.id}`} type="button" className="action" onClick={() => { setFoodId(`catalog:${item.id}`); setUnit('g'); setPortion(String(item.servingSize || 100)) }}><Search size={16} /><span>{item.name}{item.isCustom ? ' · мій продукт' : ' · каталог'} <small className="hint">{formatNumber(item.calories * 100 / item.servingSize, 1)} ккал / 100 г</small></span></button>)}
                      {foodSearch.trim() && foods.length === 0 && catalogFoods.length === 0 ? <p className="hint">Нічого не знайдено. Додайте власний продукт.</p> : null}
                    </div>
                    <Button variant="secondary" onClick={() => setFoodSeed({})}><Plus size={16} /> Додати свій продукт</Button>
                  </> : <>
                    <label className="label">Опишіть їжу<textarea className="input textarea" value={aiDescription} onChange={(event) => setAiDescription(event.target.value)} placeholder="Наприклад: 2 варені яйця, 150 г гречки, салат з помідорів" maxLength={5000} /></label>
                    <p className="hint">Опис буде надіслано Gemini для приблизної оцінки. Перевірте дані перед збереженням.</p>
                    <Button onClick={() => void recognizeFoodWithAi()} disabled={aiLoading}>{aiLoading ? 'Розпізнаю…' : 'Розпізнати'}</Button>
                    {aiError ? <p className="banner banner-calm" role="alert">{aiError}</p> : null}
                    {aiFoods.length ? <div className="stack">
                      <p className="hint">Перевірте й за потреби змініть оцінки перед збереженням.</p>
                      {aiFoods.map((item, index) => <div className="card stack" key={`${item.name}-${index}`}>
                        <TextField label="Назва" value={item.name} onChange={(event) => setAiFoods(aiFoods.map((food, foodIndex) => foodIndex === index ? { ...food, name: event.target.value } : food))} />
                        <div className="stat-grid">
                          <TextField label="Грами" inputMode="decimal" value={Number.isFinite(item.grams) ? String(item.grams) : ''} onChange={(event) => patchAiFood(index, 'grams', event.target.value)} />
                          <TextField label="Ккал" inputMode="decimal" value={Number.isFinite(item.calories) ? String(item.calories) : ''} onChange={(event) => patchAiFood(index, 'calories', event.target.value)} />
                          <TextField label="Білки, г" inputMode="decimal" value={Number.isFinite(item.protein) ? String(item.protein) : ''} onChange={(event) => patchAiFood(index, 'protein', event.target.value)} />
                          <TextField label="Жири, г" inputMode="decimal" value={Number.isFinite(item.fat) ? String(item.fat) : ''} onChange={(event) => patchAiFood(index, 'fat', event.target.value)} />
                          <TextField label="Вуглеводи, г" inputMode="decimal" value={Number.isFinite(item.carbs) ? String(item.carbs) : ''} onChange={(event) => patchAiFood(index, 'carbs', event.target.value)} />
                        </div>
                      </div>)}
                      <Button onClick={() => void saveAiFoods()}>Додати в {meals.find((meal) => meal.id === (mealId ?? tracker.quickMealId))?.name ?? 'прийом їжі'}</Button>
                    </div> : null}
                  </>}
                </div>
              )}
        </Modal>
      )
    }
    if (activePanel === 'workout') return <Modal title="Додати тренування" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveWorkout(event)}>
      <label className="label">Тип<select name="type" className="input">{tracker.workoutTypes.map((type) => <option key={type.id} value={type.id}>{type.icon} {type.name}</option>)}</select></label>
      <TextField label="Тривалість, хв" name="duration" inputMode="decimal" defaultValue="30" />
      <label className="label">Інтенсивність<select name="intensity" className="input"><option value="low">Легка</option><option value="moderate">Помірна</option><option value="high">Висока</option></select></label>
      <TextField label="Ккал вручну (необов’язково)" name="kcal" inputMode="numeric" hint="Якщо порожньо, ккал буде оцінено через MET і вагу." />
      <TextField label="Нотатка" name="note" />
      <Button type="submit">Зберегти тренування</Button>
    </form></Modal>
    if (activePanel === 'water') return <Modal title="Додати воду" onClose={closePanel}><div className="stack">
      <p className="hint">Оберіть об’єм — лічильник води оновиться одразу.</p>
      <div className="row">{tracker.presets.map((preset) => <Button key={preset.id} variant="secondary" onClick={() => void perform(() => addWater(tracker.userId, tracker.date, preset.amountMl), `Додано ${preset.amountMl} мл води.`)}>{preset.label} · {preset.amountMl} мл</Button>)}</div>
      <div className="row"><TextField label="Інший об’єм, мл" inputMode="numeric" value={waterAmount} onChange={(event) => setWaterAmount(event.target.value)} /><Button onClick={() => {
        const amount = Number(waterAmount)
        if (!Number.isInteger(amount) || amount <= 0 || amount > 5000) {
          void tracker.run(async () => { throw new Error('Вкажіть об’єм води від 1 до 5000 мл.') })
          return
        }
        void perform(() => addWater(tracker.userId, tracker.date, amount), `Додано ${amount} мл води.`)
      }}>Додати</Button></div>
      <Button variant="ghost" onClick={() => setWaterPresetForm((value) => !value)}>{waterPresetForm ? 'Скасувати створення кнопки' : 'Створити власний пресет'}</Button>
      {waterPresetForm ? <form className="stack" onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const label = String(form.get('label') ?? '').trim()
        const amountMl = Number(form.get('amount'))
        if (!label || !Number.isInteger(amountMl) || amountMl <= 0 || amountMl > 5000) {
          void tracker.run(async () => { throw new Error('Вкажіть назву й об’єм пресету від 1 до 5000 мл.') })
          return
        }
        void perform(() => saveWaterPreset(tracker.userId, { label, amountMl, sortOrder: tracker.presets.length + 1 }), 'Пресет води створено.')
      }}><TextField label="Назва" name="label" placeholder="Моя пляшка" /><TextField label="Об’єм, мл" name="amount" inputMode="numeric" /><Button type="submit">Зберегти пресет</Button></form> : null}
    </div></Modal>
    if (activePanel === 'weight') return <Modal title="Записати вагу" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveWeight(event)}><TextField label="Вага, кг" name="weight" inputMode="decimal" defaultValue={metric?.weightKg == null ? '' : String(metric.weightKg)} /><Button type="submit">Зберегти</Button></form></Modal>
    if (activePanel === 'meal') return <Modal title="Створити прийом їжі" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveMeal(event)}><TextField label="Назва секції" value={mealName} onChange={(event) => setMealName(event.target.value)} placeholder="Перед тренуванням" required maxLength={40} /><Button type="submit">Створити</Button></form></Modal>
    if (activePanel === 'recipe') return <Modal title="Калькулятор рецептів" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveRecipe(event)}>
      <TextField label="Назва страви" value={recipeName} onChange={(event) => setRecipeName(event.target.value)} />
      <div className="row"><label className="label">Інгредієнт<select className="input" value={recipeFood} onChange={(event) => setRecipeFood(event.target.value)}><option value="">Оберіть продукт</option>{tracker.foods.map((food) => <option key={food.id} value={food.id}>{food.name}</option>)}</select></label><TextField label="Кількість, г" inputMode="decimal" value={recipeGrams} onChange={(event) => setRecipeGrams(event.target.value)} /><Button variant="secondary" onClick={() => {
        const food = tracker.foods.find((item) => item.id === recipeFood)
        const grams = Number(recipeGrams.replace(',', '.'))
        if (food && grams > 0) { setRecipeParts([...recipeParts, { food, grams }]); setRecipeFood(''); setRecipeGrams('') }
      }}>Додати</Button></div>
      {recipeParts.map((part, index) => <div className="row-between" key={`${part.food.id}-${index}`}><span>{part.food.name} · {part.grams} г</span><Button variant="ghost" onClick={() => setRecipeParts(recipeParts.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={15} /></Button></div>)}
      <TextField label="Вага готової страви, г" inputMode="decimal" value={recipeYield} onChange={(event) => setRecipeYield(event.target.value)} />
      {recipeTotals ? <p className="hint">На 100 г готової страви: {recipeTotals.kcalPer100g} ккал · Б {recipeTotals.proteinPer100g} / Ж {recipeTotals.fatPer100g} / В {recipeTotals.carbsPer100g} г. Загалом {recipeTotals.totalKcal} ккал.</p> : null}
      <Button type="submit" disabled={!recipeTotals || !recipeName.trim()}>Зберегти рецепт</Button>
    </form></Modal>
    if (activePanel === 'plan') return <Modal title="Додати до плану" onClose={closePanel}><div className="stack"><label className="label">Продукт<select className="input" value={foodId ?? ''} onChange={(event) => setFoodId(event.target.value)}><option value="">Оберіть продукт</option>{tracker.foods.map((food) => <option key={food.id} value={food.id}>{food.name}</option>)}</select></label><TextField label="Дата" type="date" value={planDate} onChange={(event) => setPlanDate(event.target.value)} /><TextField label="Кількість, г" inputMode="decimal" value={portion} onChange={(event) => setPortion(event.target.value)} /><label className="label">Прийом<select className="input" value={mealId ?? meals[0]?.id ?? ''} onChange={(event) => setMealId(event.target.value)}>{meals.map((meal) => <option key={meal.id} value={meal.id}>{meal.name}</option>)}</select></label><Button onClick={() => {
      const food = tracker.foods.find((item) => item.id === foodId)
      const grams = Number(portion.replace(',', '.'))
      const targetMealId = mealId ?? meals[0]?.id
      if (!food || !targetMealId || !(grams > 0) || !Number.isFinite(grams)) {
        void tracker.run(async () => { throw new Error('Оберіть продукт, прийом їжі та коректну кількість.') })
        return
      }
      const macros = macrosForGrams(food, grams)
      void perform(() => addPlan(tracker.userId, { planDate, mealTypeId: targetMealId, foodItemId: food.id, name: food.name, grams, portion: grams, unit: 'g', ...macros }), 'Додано до плану.')
    }}>Додати до плану</Button></div></Modal>
    if (activePanel === 'measurement') return <Modal title="Новий тип заміру" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveNewMeasurementType(event)}><TextField label="Назва" name="name" /><label className="label">Одиниця<select className="input" name="unit"><option>см</option><option>мм</option><option>%</option></select></label><TextField label="Ціль (необов’язково)" name="target" inputMode="decimal" /><TextField label={`Поточне значення на ${formatShortDate(tracker.date)} (необов’язково)`} name="value" inputMode="decimal" /><Button type="submit">Створити замір</Button></form></Modal>
    if (activePanel === 'measurement-log') {
      const type = tracker.measurementTypes.find((item) => item.id === measurementLogId)
      return type ? <Modal title={`Записати замір · ${type.name}`} onClose={closePanel}><form className="stack" onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const value = Number(String(form.get('value') ?? '').replace(',', '.'))
        if (!(value > 0) || !Number.isFinite(value)) {
          void tracker.run(async () => { throw new Error('Вкажіть значення заміру більше нуля.') })
          return
        }
        void perform(() => addMeasurement(tracker.userId, { logDate: tracker.date, measurementTypeId: type.id, value }), 'Замір записано.')
      }}><p className="hint">Дата запису: {formatShortDate(tracker.date)}</p><TextField label={`Значення, ${type.unit}`} name="value" inputMode="decimal" defaultValue={String(tracker.measurementLogs.find((item) => item.measurementTypeId === type.id && item.logDate === tracker.date)?.value ?? '')} /><Button type="submit">Зберегти</Button></form></Modal> : null
    }
    return null
  }

  function favoriteLog(log: FoodLog) {
    if (!log.foodItemId) return
    void tracker.run(() => addFavorite(tracker.userId, {
      foodItemId: log.foodItemId,
      mealTypeId: log.mealTypeId,
      name: log.name,
      portion: log.portion ?? log.grams,
      unit: log.portion == null ? 'g' : log.unit,
      grams: log.grams,
    }), 'Додано в обране.')
  }

  function renameMeal(id: string) {
    const meal = tracker.meals.find((item) => item.id === id)
    if (!meal) return
    const name = prompt(`Нова назва секції «${meal.name}»:`, meal.name)?.trim()
    if (name && name !== meal.name) void tracker.run(() => updateMeal(tracker.userId, id, { name }), 'Секцію перейменовано.')
  }

  function moveMeal(id: string, direction: -1 | 1) {
    const ordered = [...tracker.meals].sort((a, b) => a.sortOrder - b.sortOrder)
    const index = ordered.findIndex((item) => item.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= ordered.length) return
    ;[ordered[index], ordered[target]] = [ordered[target], ordered[index]]
    void tracker.run(() => reorder('meal_types', ordered.map((item) => item.id)), 'Порядок секцій оновлено.')
  }

  function deleteMealWithConfirmation(id: string) {
    const meal = tracker.meals.find((item) => item.id === id)
    if (!meal || !confirm(`Видалити секцію «${meal.name}»? Записи їжі буде перенесено в іншу секцію.`)) return
    void tracker.run(() => deleteMeal(tracker.userId, id), 'Секцію видалено.')
  }

  function moveMeasurement(id: string, direction: -1 | 1) {
    const ordered = [...tracker.measurementTypes].sort((a, b) => a.sortOrder - b.sortOrder)
    const index = ordered.findIndex((item) => item.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= ordered.length) return
    ;[ordered[index], ordered[target]] = [ordered[target], ordered[index]]
    void tracker.run(() => reorder('measurement_types', ordered.map((item) => item.id)), 'Порядок замірів оновлено.')
  }

  async function manageFood() {
    const brands = [...new Set(tracker.foods.map((food) => food.brand).filter((brand): brand is string => Boolean(brand)))]
    const selected = prompt(`Введіть точну назву продукту для редагування або «brand:НАЗВА» для перейменування бренду.\nПродукти: ${tracker.foods.map((food) => food.name).join(', ')}\nБренди: ${brands.join(', ')}`)
    if (!selected) return
    if (selected.startsWith('brand:')) {
      const oldBrand = selected.slice(6).trim()
      if (!brands.includes(oldBrand)) return
      const next = prompt(`Нова назва бренду «${oldBrand}» (порожньо — очистити бренд):`)
      if (next != null) await tracker.run(() => renameBrand(tracker.userId, oldBrand, next.trim() || null), 'Бренд оновлено.')
      return
    }
    const food = tracker.foods.find((item) => item.name === selected)
    if (!food) return
    const action = prompt(`«${food.name}»: edit — редагувати, delete — видалити.`)
    if (action === 'edit') {
      setEditingFoodId(food.id)
      setPanel('food')
    } else if (action === 'delete' && confirm(`Видалити продукт «${food.name}»?`)) {
      await tracker.run(() => deleteFood(tracker.userId, food.id), 'Продукт видалено.')
    }
  }

  async function manageWorkouts() {
    const name = prompt(`Назва нового типу або точна назва типу для редагування/видалення:\n${tracker.workoutTypes.map((item) => item.name).join(', ')}`)
    if (!name?.trim()) return
    const existing = tracker.workoutTypes.find((item) => item.name === name.trim())
    let id: string | undefined
    let nextName = name.trim()
    let icon = 'activity'
    if (existing) {
      if (existing.isBuiltin) return
      const action = prompt(`«${existing.name}»: edit — редагувати, delete — видалити.`)
      if (action === 'delete') {
        if (confirm(`Видалити тип «${existing.name}»? Тренування, які використовують його, можуть завадити видаленню.`)) {
          await tracker.run(() => deleteWorkoutType(tracker.userId, existing.id))
        }
        return
      }
      if (action !== 'edit') return
      id = existing.id
      nextName = prompt('Назва:', existing.name)?.trim() ?? ''
      icon = prompt('Іконка (наприклад bike, run, dumbbell):', existing.icon)?.trim() || existing.icon
    } else {
      icon = prompt('Іконка (наприклад bike, run, dumbbell):', 'activity')?.trim() || 'activity'
    }
    if (!nextName) return
    const metInput = prompt('MET (введіть 0, щоб задати ккал/хв):', String(existing?.met ?? 6))
    if (metInput == null) return
    const met = Number(metInput.replace(',', '.'))
    if (!Number.isFinite(met) || met < 0) {
      await tracker.run(async () => { throw new Error('MET має бути числом не менше нуля.') })
      return
    }
    const kcalInput = met > 0 ? null : Number((prompt('Ккал за хвилину:', String(existing?.kcalPerMin ?? 5)) ?? '').replace(',', '.'))
    if (met <= 0 && !(kcalInput && kcalInput > 0)) return
    await tracker.run(() => saveWorkoutType(tracker.userId, { id, name: nextName, icon, met: met > 0 ? met : null, kcalPerMin: met > 0 ? null : kcalInput }), existing ? 'Тип тренування оновлено.' : 'Тип тренування створено.')
  }

  function editMeasurementType(id: string) {
    const type = tracker.measurementTypes.find((item) => item.id === id)
    if (!type) return
    const name = prompt('Назва заміру:', type.name)?.trim()
    if (!name) return
    const unit = prompt('Одиниця (см, мм, %):', type.unit)?.trim()
    if (!unit) return
    const target = prompt('Ціль (порожньо — без цілі):', type.targetValue == null ? '' : String(type.targetValue))
    if (target == null) return
    const targetValue = target.trim() ? Number(target.replace(',', '.')) : null
    if (targetValue != null && (!Number.isFinite(targetValue) || targetValue <= 0)) {
      void tracker.run(async () => { throw new Error('Ціль має бути числом більше нуля.') })
      return
    }
    void tracker.run(() => saveMeasurementType(tracker.userId, {
      id,
      name,
      unit,
      targetValue,
      sortOrder: type.sortOrder,
    }), 'Тип заміру оновлено.')
  }

  function patchAiFood(index: number, key: 'grams' | 'calories' | 'protein' | 'fat' | 'carbs', value: string) {
    const number = value.trim() ? Number(value.replace(',', '.')) : Number.NaN
    setAiFoods((current) => current.map((food, foodIndex) =>
      foodIndex === index ? { ...food, [key]: number } : food,
    ))
  }

  async function createTag() {
    const name = prompt('Назва нового тегу:')
    if (!name?.trim()) return
    const kind = prompt('Тип тегу: flag, number або text:', 'flag')
    if (kind !== 'flag' && kind !== 'number' && kind !== 'text') return
    const unit = kind === 'number' ? prompt('Одиниця (необов’язково):', '')?.trim() || null : null
    await tracker.run(() => saveTag(tracker.userId, { name: name.trim(), kind, unit, sortOrder: tracker.tags.length + 1 }), 'Тег створено.')
  }

  function manageTag(id: string) {
    const tag = tracker.tags.find((item) => item.id === id)
    if (!tag) return
    const action = prompt(`Тег «${tag.name}»: edit — редагувати, hide — приховати, delete — видалити.`)
    if (action === 'hide') void tracker.run(() => updateTagVisibility(tracker.userId, id, false), 'Тег приховано.')
    if (action === 'delete' && confirm(`Видалити тег «${tag.name}»?`)) void tracker.run(() => deleteTag(tracker.userId, id))
    if (action === 'edit') {
      const name = prompt('Назва:', tag.name)
      const kind = prompt('Тип (flag, number, text):', tag.kind)
      const unit = kind === 'number' ? prompt('Одиниця:', tag.unit ?? '')?.trim() || null : null
      if (name?.trim() && (kind === 'flag' || kind === 'number' || kind === 'text')) {
        void tracker.run(() => saveTag(tracker.userId, { id, name: name.trim(), kind, unit, sortOrder: tag.sortOrder }), 'Тег оновлено.')
      }
    }
  }

  async function createReminder() {
    const text = prompt('Текст нагадування:')
    if (!text?.trim()) return
    const time = prompt('Час (ГГ:ХХ):', '09:00') ?? '09:00'
    const [hour, minute] = time.split(':').map(Number)
    if (!/^\d{2}:\d{2}$/.test(time) || hour > 23 || minute > 59) {
      await tracker.run(async () => { throw new Error('Вкажіть час у форматі 24-годинного годинника, наприклад 09:00.') })
      return
    }
    if (typeof Notification === 'undefined') {
      await tracker.run(async () => { throw new Error('Цей браузер не підтримує сповіщення.') })
      return
    }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      await tracker.run(async () => { throw new Error('Дозвольте сповіщення у налаштуваннях браузера, щоб створити нагадування.') })
      return
    }
    await tracker.run(() => saveReminder(tracker.userId, { id: nutritionId(), time, days: [1, 2, 3, 4, 5, 6, 7], text: text.trim(), enabled: true }), 'Нагадування створено.')
  }
}

function draftFromSeed(seed: ComposerSeed) {
  return {
    name: seed.name ?? '',
    brand: seed.brand ?? '',
    barcode: seed.barcode ?? '',
    kcal: seed.kcalPer100g == null ? '' : String(seed.kcalPer100g),
    protein: seed.proteinPer100g == null ? '' : String(seed.proteinPer100g),
    fat: seed.fatPer100g == null ? '' : String(seed.fatPer100g),
    carbs: seed.carbsPer100g == null ? '' : String(seed.carbsPer100g),
    defaultUnit: 'g' as FoodUnit,
    servingGrams: '',
    measures: [],
  }
}

function foodUnits(food: FoodItem): Array<{ value: string; label: string }> {
  return [
    { value: 'g', label: 'г' },
    { value: 'ml', label: 'мл' },
    ...(food.servingGrams ? [{ value: 'piece', label: 'шт' }, { value: 'portion', label: 'порція' }] : []),
    ...food.measures.map((measure) => ({ value: measure.id, label: measure.name })),
  ]
}

function displayUnit(log: FoodLog, foods: FoodItem[]): string {
  const customMeasure = foods.find((food) => food.id === log.foodItemId)?.measures.find((measure) => measure.id === log.unit)
  return customMeasure?.name ?? unitLabel(log.unit)
}

function catalogFoodItem(item: CatalogFoodInput): FoodItem {
  const servingSize = item.servingSize > 0 ? item.servingSize : 100
  const per100 = 100 / servingSize
  return {
    id: `catalog:${item.id}`,
    name: item.name,
    brand: null,
    barcode: null,
    kcalPer100g: item.calories * per100,
    proteinPer100g: item.protein * per100,
    fatPer100g: item.fat * per100,
    carbsPer100g: item.carbs * per100,
    isRecipe: false,
    isTemplate: !item.isCustom,
    defaultUnit: 'g',
    servingGrams: null,
    measures: [],
  }
}

function diaryDateLabel(date: string, today: string): string {
  if (date === today) return 'Сьогодні'
  if (date === addIsoDays(today, -1)) return 'Вчора'
  if (date === addIsoDays(today, 1)) return 'Завтра'
  return formatShortDate(date)
}

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
