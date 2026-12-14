import { useEffect, useState } from 'react'
import styles from './UtcClock.module.css'

const DATE = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' })
const TIME = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
})

/** Current UTC time — the common reference for model runs and observations. */
export function UtcClock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    // Tick on the minute boundary, then every minute.
    let interval: number | undefined
    const timeout = window.setTimeout(
      () => {
        setNow(new Date())
        interval = window.setInterval(() => setNow(new Date()), 60_000)
      },
      60_000 - (Date.now() % 60_000),
    )
    return () => {
      window.clearTimeout(timeout)
      window.clearInterval(interval)
    }
  }, [])

  return (
    <time className={styles.clock} dateTime={now.toISOString()}>
      <span className={styles.date}>{DATE.format(now)}</span> {TIME.format(now)}{' '}
      <abbr title="Coordinated Universal Time">UTC</abbr>
    </time>
  )
}
