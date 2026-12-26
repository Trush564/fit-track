import { useMemo, useState, type FormEvent } from 'react'
import { Barcode, Copy, Heart, Plus, Search, Settings2, Trash2 } from 'lucide-react'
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
  createFood,
  createMeal,
  deleteFood,
  deleteFoodLog,
  deleteFavorite,
  deleteMeal,
  deleteMeasurement,
  deleteMeasurementType,
  deletePlan,
  deleteTag,
  deleteWaterPreset,
  deleteWorkout,
  deleteWorkoutType,
  insertFoodLog,
  renameBrand,
  reorder,
  replaceRecipeIngredients,
  saveDaily,
  saveMeasurementType,
  saveReminder,
  saveTag,
  saveWaterPreset,
  saveWorkoutType,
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
import { formatShortDate } from '../utils/dates.ts'
import { formatKcal, formatNumber } from '../utils/numbers.ts'
import type { ComposerSeed, CyclePhase, FoodItem, FoodLog, FoodUnit, Intensity } from '../types/tracking.ts'

type Panel = 'food' | 'workout' | 'water' | 'weight' | 'meal' | 'recipe' | 'plan' | 'measurement' | null

export function DiaryPage() {
  const tracker = useTracker()
  const { profile } = useProfile()
  const [panel, setPanel] = useState<Panel>(null)
  const [mealId, setMealId] = useState<string | null>(null)
  const [foodId, setFoodId] = useState<string | null>(null)
  const [editingFoodId, setEditingFoodId] = useState<string | null>(null)
  const [foodSearch, setFoodSearch] = useState('')
  const [foodSeed, setFoodSeed] = useState<ComposerSeed | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [portion, setPortion] = useState('100')
  const [unit, setUnit] = useState('g')
  const [copySource, setCopySource] = useState('')
  const [manualWater, setManualWater] = useState('')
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
  const selectedFood = tracker.foods.find((food) => food.id === foodId)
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
  function closePanel() {
    setPanel(null)
    setFoodId(null)
    setEditingFoodId(null)
    setFoodSeed(null)
    setFoodSearch('')
    setMealId(null)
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
          foodItemId: selectedFood.id,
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
        if (editId) await updateFood(tracker.userId, editId, value)
        else await createFood(tracker.userId, value)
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
    await perform(() => createMeal(tracker.userId, name, tracker.meals.length + 1), 'Прийом їжі створено.')
    setMealName('')
  }

  return (
    <div className="stack">
      {tracker.error ? <p className="banner">{tracker.error}</p> : null}
      <section className="card stack">
        <div className="row-between">
          <div>
            <h2 className="text-lg font-semibold">Щоденник</h2>
            <p className="hint">{formatShortDate(tracker.date)}</p>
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
                <div className="row">
                  <Button variant="ghost" aria-label={`Додати до ${meal.name}`} onClick={() => showPanel('food', meal.id)}><Plus size={17} /> Їжа</Button>
                  <Button variant="ghost" aria-label={`Налаштувати ${meal.name}`} onClick={() => manageMeal(meal.id)}><Settings2 size={17} /></Button>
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
            <Button variant="secondary" onClick={() => void tracker.run(() => updateMeal(tracker.userId, meal.id, { isVisible: true }), 'Секцію відновлено.')}>Показати</Button>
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
        <div className="row-between"><h2 className="text-lg font-semibold">Вода</h2><p>{formatNumber(currentWater)} / {formatNumber(tracker.waterGoalMl)} мл</p></div>
        <div className="progress-track"><span style={{ width: `${Math.min(100, (currentWater / tracker.waterGoalMl) * 100)}%` }} /></div>
        <div className="row">
          {tracker.presets.map((preset) => (
            <div className="row" key={preset.id}>
              <Button variant="secondary" onClick={() => void tracker.run(() => addWater(tracker.userId, tracker.date, preset.amountMl), `Додано ${preset.amountMl} мл води.`)}>{preset.label}</Button>
              <Button variant="ghost" aria-label={`Видалити кнопку ${preset.label}`} onClick={() => void tracker.run(() => deleteWaterPreset(tracker.userId, preset.id))}><Trash2 size={15} /></Button>
            </div>
          ))}
          <Button variant="secondary" onClick={() => showPanel('water')}><Plus size={16} /> Кнопка води</Button>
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
            return <div key={type.id} className="row-between log-row"><span>{type.name}: {value ? `${formatNumber(value.value, 1)} ${type.unit}` : '—'}</span><Button variant="ghost" onClick={() => manageMeasurement(type.id)}>Керувати</Button></div>
          })}
          {tracker.measurementTypes.filter((item) => item.isHidden).map((type) => <Button key={type.id} variant="ghost" onClick={() => void tracker.run(() => updateMeasurementVisibility(tracker.userId, type.id, false))}>Показати замір «{type.name}»</Button>)}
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
                  <p className="hint">{selectedFood.brand ?? 'Власний продукт'} · на 100 г: {selectedFood.kcalPer100g} ккал, Б {selectedFood.proteinPer100g}, Ж {selectedFood.fatPer100g}, В {selectedFood.carbsPer100g}</p>
                  <TextField label="Кількість" inputMode="decimal" value={portion} onChange={(event) => setPortion(event.target.value)} />
                  <label className="label">Одиниця<select className="input" value={unit} onChange={(event) => setUnit(event.target.value)}>{foodUnits(selectedFood).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
                  {(() => { const result = buildPortion(selectedFood, Number(portion.replace(',', '.')), unit); return result ? <p className="hint">Запис: {formatNumber(result.grams)} г · {formatKcal(result.kcal)} ккал</p> : <p className="field-error">Для цієї міри вкажіть вагу продукту.</p> })()}
                  <Button type="submit">Додати в {meals.find((meal) => meal.id === mealId)?.name ?? 'прийом'}</Button>
                </form>
              ) : (
                <div className="stack">
                  <div className="row">
                    <TextField label="Пошук продукту або бренду" value={foodSearch} onChange={(event) => setFoodSearch(event.target.value)} />
                    <Button variant="secondary" onClick={() => setScanOpen(true)}><Barcode size={16} /> Сканувати</Button>
                  </div>
                  <div className="scroll-list">{foods.map((food) => <button key={food.id} className="action" onClick={() => { setFoodId(food.id); setUnit(food.defaultUnit); setPortion(food.defaultUnit === 'g' || food.defaultUnit === 'ml' ? '100' : '1') }}><Search size={16} /><span>{food.name}{food.brand ? ` · ${food.brand}` : ''} <small className="hint">{food.kcalPer100g} ккал / 100 г</small></span></button>)}</div>
                  <Button variant="secondary" onClick={() => setFoodSeed({})}><Plus size={16} /> Створити продукт вручну</Button>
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
    if (activePanel === 'water') return <Modal title="Нова кнопка води" onClose={closePanel}><form className="stack" onSubmit={(event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void perform(() => saveWaterPreset(tracker.userId, { label: String(form.get('label')), amountMl: Number(form.get('amount')), sortOrder: tracker.presets.length + 1 }), 'Кнопку додано.')
    }}><TextField label="Підпис" name="label" placeholder="Моя пляшка" /><TextField label="Об’єм, мл" name="amount" inputMode="numeric" /><Button type="submit">Зберегти</Button></form></Modal>
    if (activePanel === 'weight') return <Modal title="Записати вагу" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveWeight(event)}><TextField label="Вага, кг" name="weight" inputMode="decimal" defaultValue={metric?.weightKg == null ? '' : String(metric.weightKg)} /><Button type="submit">Зберегти</Button></form></Modal>
    if (activePanel === 'meal') return <Modal title="Створити прийом їжі" onClose={closePanel}><form className="stack" onSubmit={(event) => void saveMeal(event)}><TextField label="Назва секції" value={mealName} onChange={(event) => setMealName(event.target.value)} placeholder="Перед тренуванням" /><Button type="submit">Створити</Button></form></Modal>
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
    if (activePanel === 'measurement') return <Modal title="Новий тип заміру" onClose={closePanel}><form className="stack" onSubmit={(event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      void perform(() => saveMeasurementType(tracker.userId, { name: String(form.get('name')), unit: String(form.get('unit')), targetValue: form.get('target') ? Number(form.get('target')) : null, sortOrder: tracker.measurementTypes.length + 1 }), 'Тип заміру створено.')
    }}><TextField label="Назва" name="name" /><label className="label">Одиниця<select className="input" name="unit"><option>см</option><option>мм</option><option>%</option></select></label><TextField label="Ціль (необов’язково)" name="target" inputMode="decimal" /><Button type="submit">Створити</Button></form></Modal>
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

  function manageMeal(id: string) {
    const meal = tracker.meals.find((item) => item.id === id)
    if (!meal) return
    const choice = prompt(`${meal.name}: введіть нову назву, ! щоб приховати, ↑ / ↓ для порядку або delete для видалення.`, meal.name)
    if (choice == null) return
    if (choice === '!') {
      void tracker.run(() => updateMeal(tracker.userId, id, { isVisible: false }), 'Секцію приховано.')
    } else if (choice === '↑' || choice === '↓') {
      const ordered = [...tracker.meals].sort((a, b) => a.sortOrder - b.sortOrder)
      const index = ordered.findIndex((item) => item.id === id)
      const target = choice === '↑' ? index - 1 : index + 1
      if (index >= 0 && target >= 0 && target < ordered.length) [ordered[index], ordered[target]] = [ordered[target], ordered[index]]
      void tracker.run(() => reorder('meal_types', ordered.map((item) => item.id)))
    } else if (choice.trim().toLocaleLowerCase() === 'delete' && !meal.isBuiltin) {
      if (confirm(`Видалити секцію «${meal.name}»?`)) void tracker.run(() => deleteMeal(tracker.userId, id))
    } else if (choice.trim()) {
      void tracker.run(() => updateMeal(tracker.userId, id, { name: choice.trim() }), 'Секцію перейменовано.')
    } else {
      return
    }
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

  function manageMeasurement(id: string) {
    const type = tracker.measurementTypes.find((item) => item.id === id)
    if (!type) return
    const value = prompt(`Записати ${type.name} (${type.unit}) за ${tracker.date} (порожньо — пропустити):`)
    const numericValue = value?.trim() ? Number(value.replace(',', '.')) : null
    if (numericValue != null && Number.isFinite(numericValue) && numericValue > 0) void tracker.run(() => addMeasurement(tracker.userId, { logDate: tracker.date, measurementTypeId: id, value: numericValue }))
    const action = prompt(`${type.name}: edit — змінити назву/ціль, ↑ / ↓ — порядок, hide/show — видимість, delete — тип та історія.`)
    if (action === 'hide') void tracker.run(() => updateMeasurementVisibility(tracker.userId, id, true))
    if (action === 'show') void tracker.run(() => updateMeasurementVisibility(tracker.userId, id, false))
    if (action === 'delete' && confirm('Видалити тип та його історію замірів?')) void tracker.run(() => deleteMeasurementType(tracker.userId, id))
    if (action === 'edit') {
      const name = prompt('Назва:', type.name)
      const unit = prompt('Одиниця (см, мм, %):', type.unit)
      const target = prompt('Ціль (порожньо — без цілі):', type.targetValue == null ? '' : String(type.targetValue))
      if (name?.trim() && unit) void tracker.run(() => saveMeasurementType(tracker.userId, { id, name: name.trim(), unit, targetValue: target?.trim() ? Number(target.replace(',', '.')) : null, sortOrder: type.sortOrder }), 'Тип заміру оновлено.')
    }
    if (action === '↑' || action === '↓') {
      const ordered = [...tracker.measurementTypes].sort((a, b) => a.sortOrder - b.sortOrder)
      const index = ordered.findIndex((item) => item.id === id)
      const target = action === '↑' ? index - 1 : index + 1
      if (target >= 0 && target < ordered.length) [ordered[index], ordered[target]] = [ordered[target], ordered[index]]
      void tracker.run(() => reorder('measurement_types', ordered.map((item) => item.id)))
    }
    const logged = tracker.measurementLogs.find((item) => item.logDate === tracker.date && item.measurementTypeId === id)
    if (logged && action === 'remove-value') void tracker.run(() => deleteMeasurement(tracker.userId, logged.id))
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
    if (!/^\d{2}:\d{2}$/.test(time)) return
    const permission = typeof Notification === 'undefined' ? 'unsupported' : await Notification.requestPermission()
    if (permission !== 'granted') return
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

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
