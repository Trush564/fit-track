import { useMemo, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useProfile } from '../hooks/useProfile.tsx'
import { useTracker } from '../hooks/useTracker.tsx'
import { buildWeek, stallSuggestion } from '../lib/analytics.ts'
import { baseCalorieTarget } from '../lib/profile.ts'
import { addIsoDays, formatShortDate } from '../utils/dates.ts'
import { formatKcal, formatNumber } from '../utils/numbers.ts'
import { Segmented } from '../components/ui/Segmented.tsx'

const PERIODS = [
  { value: '7', label: 'Тиждень' },
  { value: '30', label: 'Місяць' },
  { value: '90', label: '3 місяці' },
  { value: '365', label: 'Рік' },
  { value: 'all', label: 'Увесь час' },
]

export function ProgressPage() {
  const { profile } = useProfile()
  const tracker = useTracker()
  const [period, setPeriod] = useState('30')
  const [measurementId, setMeasurementId] = useState('')
  const today = tracker.today
  const weights = tracker.metrics
    .filter((metric) => metric.weightKg != null)
    .map((metric) => ({ date: metric.logDate, weight: metric.weightKg as number }))
    .sort((a, b) => a.date.localeCompare(b.date))
  const span = period === 'all' ? null : Number(period)
  const cutoff = span == null ? '' : addIsoDays(today, -span + 1)
  const chartRows = useMemo(() => {
    const points = weights.filter((point) => !cutoff || point.date >= cutoff)
    return points.map((point) => {
      const recent = weights.filter((item) => item.date >= addIsoDays(point.date, -6) && item.date <= point.date)
      return {
        ...point,
        average: Math.round((recent.reduce((sum, item) => sum + item.weight, 0) / recent.length) * 100) / 100,
        label: formatShortDate(point.date),
      }
    })
  }, [weights, cutoff])
  const measurementTypes = tracker.measurementTypes.filter((item) => !item.isHidden)
  const selectedMeasurement = measurementTypes.find((item) => item.id === measurementId) ?? measurementTypes[0]
  const measurements = selectedMeasurement
    ? tracker.measurementLogs
        .filter((item) => item.measurementTypeId === selectedMeasurement.id)
        .sort((a, b) => a.logDate.localeCompare(b.logDate))
    : []
  const firstMeasurement = measurements[0]
  const lastMeasurement = measurements[measurements.length - 1]
  const week = profile ? buildWeek({ today, profile, logs: tracker.logs, workouts: tracker.workouts }) : null
  const suggestion = profile
    ? stallSuggestion({
        today,
        scenario: profile.scenario,
        baseKcal: baseCalorieTarget(profile, today),
        weights: weights.map((point) => ({ date: point.date, weightKg: point.weight })),
      })
    : null
  const latestWeight = weights.at(-1)

  return (
    <div className="stack">
      {week ? (
        <section className="card stack">
          <h2 className="text-lg font-semibold">Тижневий підсумок</h2>
          {week.loggedDays > 0 ? <div className="stat-grid">
            <div><p className="stat-label">Середнє споживання</p><p className="text-lg font-semibold">{formatKcal(week.avgIntake)} ккал</p></div>
            <div><p className="stat-label">Середня норма</p><p className="text-lg font-semibold">{formatKcal(week.avgTarget)} ккал</p></div>
            <div><p className="stat-label">Середній баланс</p><p className={week.meanDelta > 0 ? 'text-lg font-semibold over' : 'text-lg font-semibold'}>{week.meanDelta > 0 ? '+' : ''}{formatKcal(week.meanDelta)} ккал/день</p></div>
            <div><p className="stat-label">Записані дні</p><p className="text-lg font-semibold">{week.loggedDays} / 7</p></div>
          </div> : <p className="hint">За останні 7 днів ще немає записів харчування.</p>}
          <div className="week-grid">
            {week.days.map((day) => <div key={day.date} className="week-day"><strong>{formatShortDate(day.date)}</strong><span>{day.logged ? `${formatKcal(day.intake)} ккал` : '—'}</span><small>{day.logged ? `${day.delta > 0 ? '+' : ''}${formatKcal(day.delta)} від норми` : 'Немає запису'}</small></div>)}
          </div>
          <p className="hint">Баланс = з’їдено мінус денна норма. Спалені калорії враховані відповідно до налаштування профілю.</p>
        </section>
      ) : null}

      <section className="card stack">
        <div className="row-between"><h2 className="text-lg font-semibold">Вага</h2><Segmented label="Період графіка ваги" value={period} options={PERIODS} onChange={setPeriod} /></div>
        <p className="hint">{latestWeight ? `Останній запис: ${formatNumber(latestWeight.weight, 1)} кг · ${formatShortDate(latestWeight.date)}` : 'Додавайте вагу в щоденнику, щоб бачити тенденцію.'} Лінія показує ковзне середнє за останні 7 записів.</p>
        {chartRows.length ? (
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={chartRows} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                <CartesianGrid stroke="var(--line)" strokeDasharray="4 4" />
                <XAxis dataKey="label" minTickGap={24} />
                <YAxis domain={['auto', 'auto']} width={48} />
                <Tooltip formatter={(value) => [`${formatNumber(Number(value), 2)} кг`]} />
                <Line type="monotone" dataKey="weight" name="Вага" stroke="var(--accent)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="average" name="Середнє за 7 днів" stroke="var(--danger)" strokeWidth={2} strokeDasharray="5 5" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <p className="hint">Для цього періоду поки немає записів ваги.</p>}
      </section>

      <section className="card stack">
        <h2 className="text-lg font-semibold">Заміри тіла</h2>
        {selectedMeasurement ? <>
          <label className="label">Показник<select className="input" value={selectedMeasurement.id} onChange={(event) => setMeasurementId(event.target.value)}>{measurementTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></label>
          <div className="stat-grid">
            <div><p className="stat-label">Старт</p><p className="text-lg font-semibold">{firstMeasurement ? `${formatNumber(firstMeasurement.value, 1)} ${selectedMeasurement.unit}` : '—'}</p></div>
            <div><p className="stat-label">Поточний</p><p className="text-lg font-semibold">{lastMeasurement ? `${formatNumber(lastMeasurement.value, 1)} ${selectedMeasurement.unit}` : '—'}</p></div>
            <div><p className="stat-label">Різниця</p><p className="text-lg font-semibold">{firstMeasurement && lastMeasurement ? `${lastMeasurement.value - firstMeasurement.value > 0 ? '+' : ''}${formatNumber(lastMeasurement.value - firstMeasurement.value, 1)} ${selectedMeasurement.unit}` : '—'}</p></div>
          </div>
          {measurements.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={240}><LineChart data={measurements.map((item) => ({ ...item, label: formatShortDate(item.logDate) }))}><CartesianGrid stroke="var(--line)" strokeDasharray="4 4" /><XAxis dataKey="label" minTickGap={24} /><YAxis domain={['auto', 'auto']} /><Tooltip formatter={(value) => [`${formatNumber(Number(value), 1)} ${selectedMeasurement.unit}`]} /><Line type="monotone" dataKey="value" name={selectedMeasurement.name} stroke="var(--accent)" strokeWidth={2} /></LineChart></ResponsiveContainer></div> : <p className="hint">Для цього заміру ще немає записів.</p>}
        </> : <p className="hint">Заміри поки не налаштовані.</p>}
      </section>

      {suggestion ? <aside className="banner banner-calm stack"><strong>Розумне коригування норми</strong><p>{suggestion.message}</p><p className="hint">Можна змінити ціль у профілі, але це лише м’яка підказка — не обов’язкова дія.</p></aside> : null}
    </div>
  )
}
