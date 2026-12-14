// Chart colours mirror src/styles/tokens.css: ECharts needs concrete values,
// not CSS variables. Keep the two in step.

export const CHART = {
  ink: '#10151c',
  surface: '#161d26',
  line: '#232c38',
  lineStrong: '#364253',
  text1: '#e6eaf0',
  text2: '#a4aebb',
  text3: '#808b99',
  /** Primary data series: the cool data tone. */
  data: '#7fb2c9',
  /** Secondary series on the same axis: neutral, and always dashed so it never relies on colour. */
  secondary: '#a3acb8',
  /** Lower-confidence wash. */
  wash: 'rgba(128, 139, 153, 0.08)',
  /** Range between models: a neutral wash, so it never competes with the model hues. */
  band: 'rgba(164, 174, 187, 0.16)',
  /** The same band as a legend key, a touch stronger to stay visible at swatch size. */
  bandKey: 'rgba(164, 174, 187, 0.4)',
  mono: '"IBM Plex Mono", ui-monospace, monospace',
  sans: '"IBM Plex Sans", system-ui, sans-serif',
} as const

export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
