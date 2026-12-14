// A plain orthographic graticule — an outline of where the globe will sit.
// It is a diagram, not imagery: no land, clouds or weather are implied.

const R = 100
const C = 110
const MERIDIANS = [30, 60] // degrees either side of the central meridian
const PARALLELS = [-60, -30, 0, 30, 60]

export function Graticule() {
  return (
    <svg viewBox="0 0 220 220" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke">
        <circle cx={C} cy={C} r={R} strokeWidth="1.5" />
        <line x1={C} y1={C - R} x2={C} y2={C + R} />
        {MERIDIANS.map((deg) => (
          <ellipse key={deg} cx={C} cy={C} rx={R * Math.sin((deg * Math.PI) / 180)} ry={R} />
        ))}
        {PARALLELS.map((lat) => {
          const rad = (lat * Math.PI) / 180
          const y = C - R * Math.sin(rad)
          const half = R * Math.cos(rad)
          return <line key={lat} x1={C - half} y1={y} x2={C + half} y2={y} />
        })}
      </g>
    </svg>
  )
}
