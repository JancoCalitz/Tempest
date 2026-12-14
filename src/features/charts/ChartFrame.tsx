import type { EChartsCoreOption } from 'echarts/core'
import { lazy, Suspense } from 'react'
import styles from './ChartFrame.module.css'

const Chart = lazy(() => import('./Chart'))

export interface LegendItem {
  label: string
  color: string
  /** Line style is part of the identity, so series never differ by colour alone. */
  style: 'solid' | 'dashed' | 'dotted' | 'bar'
}

interface ChartFrameProps {
  title: string
  /** Text alternative: what the chart shows, in a sentence. */
  description: string
  option: EChartsCoreOption
  legend?: LegendItem[]
  height?: number
}

export function ChartFrame({ title, description, option, legend, height = 200 }: ChartFrameProps) {
  return (
    <figure className={styles.frame}>
      <figcaption className={styles.caption}>
        <span className={styles.title}>{title}</span>
        {legend && legend.length > 1 && (
          <ul className={styles.legend}>
            {legend.map((item) => (
              <li key={item.label} className={styles.item}>
                <span
                  className={styles.key}
                  data-style={item.style}
                  style={{ ['--key-color' as string]: item.color }}
                  aria-hidden="true"
                />
                {item.label}
              </li>
            ))}
          </ul>
        )}
      </figcaption>
      <div role="img" aria-label={description} className={styles.plot}>
        <Suspense fallback={<div className={styles.placeholder} style={{ height }} />}>
          <Chart option={option} height={height} />
        </Suspense>
      </div>
    </figure>
  )
}
