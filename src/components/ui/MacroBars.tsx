import { formatNumber } from '../../utils/numbers.ts'

function Bar({
  label,
  value,
  target,
}: {
  label: string
  value: number
  target: number | null
}) {
  const ratio = target && target > 0 ? value / target : 0
  const width = Math.min(100, Math.round(ratio * 100))
  const over = target != null && value > target + 0.5
  return (
    <div>
      <div className="row-between">
        <span>{label}</span>
        <span className="hint">
          {formatNumber(value, 1)}
          {target == null ? ' г' : ` / ${formatNumber(target, 0)} г`}
        </span>
      </div>
      {target != null ? (
        <div className={over ? 'bar over' : 'bar'} aria-hidden="true">
          <span style={{ width: `${width}%` }} />
        </div>
      ) : null}
    </div>
  )
}

export function MacroBars({
  protein,
  fat,
  carbs,
  proteinTarget,
  fatTarget,
  carbsTarget,
}: {
  protein: number
  fat: number
  carbs: number
  proteinTarget: number | null
  fatTarget: number | null
  carbsTarget: number | null
}) {
  return (
    <div className="stack">
      <Bar label="Білки" value={protein} target={proteinTarget} />
      <Bar label="Жири" value={fat} target={fatTarget} />
      <Bar label="Вуглеводи" value={carbs} target={carbsTarget} />
    </div>
  )
}
