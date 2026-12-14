import type { EChartsCoreOption } from 'echarts/core'
import { useEffect, useRef } from 'react'
import { echarts } from './echarts'
import { prefersReducedMotion } from './theme'

/** ECharts host. Loaded lazily (see ChartFrame) so the library is fetched only when a chart is shown. */
export default function Chart({ option, height }: { option: EChartsCoreOption; height: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ReturnType<typeof echarts.init> | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    // SVG: crisp text at any zoom, and no canvas sizing work.
    const chart = echarts.init(el, null, { renderer: 'svg' })
    chartRef.current = chart
    const observer = new ResizeObserver(() => chart.resize())
    observer.observe(el)
    return () => {
      observer.disconnect()
      chart.dispose()
      chartRef.current = null
    }
  }, [])

  useEffect(() => {
    chartRef.current?.setOption({ animation: !prefersReducedMotion(), ...option }, { notMerge: true })
  }, [option])

  return <div ref={ref} style={{ height }} />
}
