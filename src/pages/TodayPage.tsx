import { Droplets, Dumbbell, Flame, Ruler, Scale } from 'lucide-react'
import { useAuth } from '../hooks/useAuth.tsx'
import { useProfile } from '../hooks/useProfile.tsx'
import { useTodaySnapshot } from '../hooks/useTodaySnapshot.ts'
import { HOME_CARDS } from '../lib/labels.ts'
import {
  dailyBudget,
  plannedMacros,
  visibleHomeCards,
} from '../lib/profile.ts'
import type { HomeCardId } from '../types/index.ts'
import { formatUkDate } from '../utils/dates.ts'
import { formatKcal, formatKg, formatNumber } from '../utils/numbers.ts'
import { EmptyState } from '../components/ui/EmptyState.tsx'
import { MacroBars } from '../components/ui/MacroBars.tsx'
import { AntiSlipPanel } from '../components/profile/AntiSlipPanel.tsx'
import { useTracker } from '../hooks/useTracker.tsx'

export function TodayPage() {
  const { user } = useAuth()
  const { profile } = useProfile()
  const snapshot = useTodaySnapshot(user?.id)
  const tracker = useTracker()
  if (!profile) return null

  const budget = dailyBudget(profile, snapshot.today, snapshot.burnedKcal)
  const macros = plannedMacros(profile)
  const remaining = budget == null ? null : Math.round(budget - snapshot.consumedKcal)
  const over = remaining != null && remaining < 0
  const emphasize = over && !profile.pauseMode
  const todayLogs = tracker.logs.filter((log) => log.logDate === snapshot.today)
  const loggedMacros = todayLogs.reduce(
    (sum, log) => ({
      protein: sum.protein + log.proteinG,
      fat: sum.fat + log.fatG,
      carbs: sum.carbs + log.carbsG,
    }),
    { protein: 0, fat: 0, carbs: 0 },
  )

  return (
    <div className="stack">
      <div>
        <p className="text-lg font-semibold">Вітаю{profile.name ? `, ${profile.name}` : ''}</p>
        <p className="hint capitalize">{formatUkDate(snapshot.today)}</p>
      </div>
      {profile.pauseMode ? (
        <p className="banner banner-calm">
          Пауза увімкнена. Норма лишається орієнтиром, перебір не підсвічується, а майбутня серія днів
          не переривається через цей режим.
        </p>
      ) : null}
      <section className="card stack">
        <h2 className="text-lg font-semibold">Денний баланс</h2>
        <div className="stat-grid">
          <div><p className="stat-label">Норма</p><p className="text-lg font-semibold">{budget == null ? '—' : `${formatKcal(budget)} ккал`}</p></div>
          <div><p className="stat-label">З’їдено</p><p className="text-lg font-semibold">{formatKcal(snapshot.consumedKcal)} ккал</p></div>
          <div><p className="stat-label">Залишок</p><p className={emphasize ? 'text-lg font-semibold over' : 'text-lg font-semibold'}>{remaining == null ? '—' : `${remaining < 0 ? '−' : ''}${formatKcal(Math.abs(remaining))} ккал`}</p></div>
        </div>
        {budget != null ? <div className="progress-track"><span className={emphasize ? 'progress-over' : ''} style={{ width: `${Math.min(100, (snapshot.consumedKcal / Math.max(1, budget)) * 100)}%` }} /></div> : null}
        <MacroBars
          protein={loggedMacros.protein}
          fat={loggedMacros.fat}
          carbs={loggedMacros.carbs}
          proteinTarget={macros?.proteinG ?? null}
          fatTarget={macros?.fatG ?? null}
          carbsTarget={macros?.carbsG ?? null}
        />
      </section>
      {over && !profile.pauseMode ? (
        <section className="banner banner-calm stack">
          <strong>Анти-зрив</strong>
          <p>Один ситніший день — це просто один день. Не потрібно компенсувати його різкими обмеженнями; можна спокійно повернутися до звичного ритму.</p>
          <AntiSlipPanel />
        </section>
      ) : null}
      <div className="grid-cards">
        {visibleHomeCards(profile).map((id) => (
          <article key={id} className={id === 'calories' ? 'card span-2' : 'card'}>
            <CardBody
              id={id}
              emphasize={emphasize}
              budget={budget}
              remaining={remaining}
              consumed={snapshot.consumedKcal}
              burned={snapshot.burnedKcal}
              foodCount={snapshot.foodCount}
              waterMl={snapshot.waterMl}
              weightKg={snapshot.weightKg}
              profileWeight={profile.currentWeightKg}
              targetWeight={profile.targetWeightKg}
              measurementCount={snapshot.measurementCount}
              protein={macros?.proteinG ?? null}
              fat={macros?.fatG ?? null}
              carbs={macros?.carbsG ?? null}
              countBurned={profile.countBurnedKcal}
            />
          </article>
        ))}
      </div>
    </div>
  )
}

function CardBody(props: {
  id: HomeCardId
  emphasize: boolean
  budget: number | null
  remaining: number | null
  consumed: number
  burned: number
  foodCount: number
  waterMl: number | null
  weightKg: number | null
  profileWeight: number | null
  targetWeight: number | null
  measurementCount: number
  protein: number | null
  fat: number | null
  carbs: number | null
  countBurned: boolean
}) {
  const title = HOME_CARDS.find((card) => card.id === props.id)?.label

  if (props.id === 'calories') {
    return (
      <div className="stack">
        <h2 className="stat-label">{title}</h2>
        {props.budget == null ? (
          <EmptyState
            icon={<Flame size={22} />}
            title="Норми ще немає"
            text="Заповніть параметри тіла в профілі, і тут з’явиться денна ціль."
          />
        ) : (
          <>
            <p className={props.emphasize ? 'stat over' : 'stat'}>
              {props.remaining == null
                ? '—'
                : props.remaining >= 0
                  ? formatKcal(props.remaining)
                  : `−${formatKcal(Math.abs(props.remaining))}`}
            </p>
            <p className="hint">
              {props.remaining != null && props.remaining < 0 ? 'Перебір від норми' : 'Залишилось від норми'}{' '}
              {formatKcal(props.budget)} ккал. З’їдено {formatKcal(props.consumed)} ккал.
              {props.countBurned ? ` Спалено ${formatKcal(props.burned)} ккал, їх додано до норми.` : ''}
            </p>
            {props.foodCount === 0 ? <p className="hint">Прийомів їжі сьогодні ще немає.</p> : null}
            {props.protein != null ? (
              <p className="hint">
                Орієнтир БЖВ: {formatNumber(props.protein)} / {formatNumber(props.fat ?? 0)} /{' '}
                {formatNumber(props.carbs ?? 0)} г
              </p>
            ) : null}
          </>
        )}
      </div>
    )
  }

  if (props.id === 'water') {
    return (
      <div className="stack">
        <h2 className="stat-label">{title}</h2>
        {props.waterMl == null ? (
          <EmptyState
            icon={<Droplets size={22} />}
            title="Води ще немає"
            text="Коли додасте воду в щоденнику, тут буде сума за сьогодні."
          />
        ) : (
          <>
            <p className="stat">{formatNumber(props.waterMl)}</p>
            <p className="hint">мілілітрів за сьогодні</p>
          </>
        )}
      </div>
    )
  }

  if (props.id === 'weight') {
    const shown = props.weightKg ?? props.profileWeight
    return (
      <div className="stack">
        <h2 className="stat-label">{title}</h2>
        {shown == null ? (
          <EmptyState
            icon={<Scale size={22} />}
            title="Ваги ще немає"
            text="Поточна вага з’явиться після онбордингу або запису в щоденнику."
          />
        ) : (
          <>
            <p className="stat">{formatKg(shown)}</p>
            <p className="hint">
              {props.weightKg == null ? 'Кілограмів у профілі. Сьогоднішнього запису ще немає.' : 'Кілограмів сьогодні.'}
              {props.targetWeight != null ? ` Ціль ${formatKg(props.targetWeight)} кг.` : ''}
            </p>
          </>
        )}
      </div>
    )
  }

  if (props.id === 'workouts') {
    return (
      <div className="stack">
        <h2 className="stat-label">{title}</h2>
        {props.burned <= 0 ? (
          <EmptyState
            icon={<Dumbbell size={22} />}
            title="Тренувань сьогодні немає"
            text="Додане тренування покаже тут тривалість і спалені калорії."
          />
        ) : (
          <>
            <p className="stat">{formatKcal(props.burned)}</p>
            <p className="hint">спалених кілокалорій за сьогодні</p>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="stack">
      <h2 className="stat-label">{title}</h2>
      {props.measurementCount === 0 ? (
        <EmptyState
          icon={<Ruler size={22} />}
          title="Замірів сьогодні немає"
          text="Талія, стегна та інші обхвати з’являться тут після запису."
        />
      ) : (
        <>
          <p className="stat">{props.measurementCount}</p>
          <p className="hint">замірів за сьогодні</p>
        </>
      )}
    </div>
  )
}
