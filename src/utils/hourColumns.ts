const hourFormats = new Map<string, Intl.DateTimeFormat>()

/** Hour of the local day, 0–23. */
export function localHour(d: Date, timeZone: string): number {
  let f = hourFormats.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone })
    hourFormats.set(timeZone, f)
  }
  return Number(f.format(d))
}

export interface HourColumn {
  /** The hours it stands for: [start, end) as indexes into the times. */
  start: number
  end: number
  /** False when the data stops before the column does, so it has no full total. */
  complete: boolean
}

/**
 * Groups hours into grid columns. In the 3 h view columns break at 00, 03, 06…
 * local time, and the first runs from the current hour to the next break, so
 * the hours left in the current block are never skipped. `show` limits which
 * hours may start a column; hours past it only complete the last one.
 */
export function hourColumns(times: Date[], step: 1 | 3, timeZone: string, show = times.length): HourColumn[] {
  const breaks = (i: number) => step === 1 || localHour(times[i], timeZone) % 3 === 0
  const out: HourColumn[] = []
  for (let i = 0; i < Math.min(show, times.length); ) {
    let end = i + 1
    while (end < times.length && !breaks(end)) end++
    const after = new Date(times[end - 1].getTime() + 3_600_000)
    const complete = end < times.length || step === 1 || localHour(after, timeZone) % 3 === 0
    out.push({ start: i, end, complete })
    i = end
  }
  return out
}
