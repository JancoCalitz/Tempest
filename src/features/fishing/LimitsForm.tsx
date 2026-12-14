import { useId, useState } from 'react'
import { useUnits } from '../../app/unitsContext'
import { Button } from '../../components/Button'
import { UNIT_LABELS, convertWaveHeight, convertWind, waveUnit, type UnitPreferences } from '../../utils/units'
import { DEFAULT_LIMITS, LIMIT_RANGES, RANGES_KM, type FishingLimits, type RangeKm } from './fishingRules'
import styles from './Fishing.module.css'

type NumberKey = keyof typeof LIMIT_RANGES

interface FieldSpec {
  key: NumberKey
  label: string
  hint: string
  unit: (u: UnitPreferences) => string
  /** Canonical → shown. */
  show: (v: number, u: UnitPreferences) => number
  /** Shown → canonical. */
  read: (v: number, u: UnitPreferences) => number
  step: number
  digits: number
}

const windUnit = (u: UnitPreferences) => UNIT_LABELS.wind[u.wind]
const toWind = (v: number, u: UnitPreferences) => convertWind(v, u.wind)
const fromWind = (v: number, u: UnitPreferences) => v / convertWind(1, u.wind)

const FIELDS: FieldSpec[] = [
  { key: 'wind', label: 'Highest mean wind', hint: '', unit: windUnit, show: toWind, read: fromWind, step: 1, digits: 0 },
  { key: 'gusts', label: 'Highest gust', hint: '', unit: windUnit, show: toWind, read: fromWind, step: 1, digits: 0 },
  {
    key: 'waveHeight',
    label: 'Highest wave height',
    hint: 'Significant height of wind waves and swell together.',
    unit: waveUnit,
    show: (v, u) => convertWaveHeight(v, u),
    read: (v, u) => v / convertWaveHeight(1, u),
    step: 0.1,
    digits: 1,
  },
  {
    key: 'minPeriod',
    label: 'Shortest wave period',
    hint: 'Short periods mean steep, choppy seas. 0 turns this off.',
    unit: () => 's',
    show: (v) => v,
    read: (v) => v,
    step: 1,
    digits: 0,
  },
]

const round = (v: number, digits: number) => Number(v.toFixed(digits))

/** The user's own limits, in their units. Saved in this browser only. */
export function LimitsForm({ limits, onChange }: { limits: FishingLimits; onChange: (l: FishingLimits) => void }) {
  const { units } = useUnits()
  const rangeId = useId()
  const isDefault = JSON.stringify(limits) === JSON.stringify(DEFAULT_LIMITS)
  return (
    <div className={styles.limits}>
      <p className={styles.note}>
        Set these for your boat and crew. The starting values suit a small offshore boat in good hands; they are not
        advice. Saved in this browser only.
      </p>
      <div className={styles.limitFields}>
        {FIELDS.map((f) => (
          <LimitField key={`${f.key}:${units.wind}:${units.precipitation}`} spec={f} limits={limits} units={units} onChange={onChange} />
        ))}
      </div>
      <div className={styles.field}>
        <label htmlFor={rangeId}>How far out you go</label>
        <div className={styles.inputRow}>
          <select
            id={rangeId}
            className={styles.input}
            value={limits.rangeKm}
            aria-describedby={`${rangeId}-hint`}
            onChange={(e) => onChange({ ...limits, rangeKm: Number(e.target.value) as RangeKm })}
          >
            {RANGES_KM.map((km) => (
              <option key={km} value={km}>
                {km} km
              </option>
            ))}
          </select>
        </div>
        <p id={`${rangeId}-hint`} className={styles.hint}>
          Wave limits are checked against the roughest open sea within this distance, as well as at the coast.
        </p>
      </div>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={limits.daylightOnly}
          onChange={(e) => onChange({ ...limits, daylightOnly: e.target.checked })}
        />
        Daylight only (sunrise to sunset)
      </label>
      <div>
        <Button size="sm" disabled={isDefault} onClick={() => onChange(DEFAULT_LIMITS)}>
          Reset to starting values
        </Button>
      </div>
    </div>
  )
}

function LimitField({
  spec,
  limits,
  units,
  onChange,
}: {
  spec: FieldSpec
  limits: FishingLimits
  units: UnitPreferences
  onChange: (l: FishingLimits) => void
}) {
  const id = useId()
  const range = LIMIT_RANGES[spec.key]
  const shown = round(spec.show(limits[spec.key], units), spec.digits)
  // Text the user is typing; committed when it parses and is in range.
  const [draft, setDraft] = useState<string | null>(null)
  const min = round(spec.show(range.min, units), spec.digits)
  const max = round(spec.show(range.max, units), spec.digits)
  const value = draft ?? String(shown)
  const parsed = Number(value)
  const valid = value.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max
  const unit = spec.unit(units)

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{spec.label}</label>
      <div className={styles.inputRow}>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className={styles.input}
          value={value}
          min={min}
          max={max}
          step={spec.step}
          aria-invalid={!valid || undefined}
          aria-describedby={`${id}-hint`}
          onChange={(e) => {
            const text = e.target.value
            setDraft(text)
            const n = Number(text)
            if (text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) {
              onChange({ ...limits, [spec.key]: spec.read(n, units) })
            }
          }}
          onBlur={() => setDraft(null)}
        />
        <span className={styles.unit}>{unit}</span>
      </div>
      <p id={`${id}-hint`} className={valid ? styles.hint : styles.invalid}>
        {valid ? spec.hint || `${min}–${max} ${unit}` : `Enter a value from ${min} to ${max} ${unit}. Your last valid value is still used.`}
      </p>
    </div>
  )
}
