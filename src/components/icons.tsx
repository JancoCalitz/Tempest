import type { SVGProps } from 'react'

// A deliberately small, hand-drawn set used only for primary navigation
// and transport controls. 20×20 grid, 1.5 stroke, inherits currentColor.

export type IconProps = SVGProps<SVGSVGElement>

function Icon(props: IconProps) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    />
  )
}

export const ExploreIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.5" />
    <ellipse cx="10" cy="10" rx="3.25" ry="7.5" />
    <path d="M2.5 10h15" />
  </Icon>
)

export const RadarIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.5" />
    <circle cx="10" cy="10" r="3.5" />
    <path d="M10 10 15.3 4.7" />
  </Icon>
)

export const ForecastsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 13.5 6.5 8l3.5 3 3-5 4.5 4" />
    <path d="M2.5 17.5h15" />
  </Icon>
)

/** A fish hook. */
export const FishingIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12.5" cy="3.25" r="1.25" />
    <path d="M12.5 4.5v7.25a3.75 3.75 0 0 1-7.5 0V9.5l2.25 2.25" />
  </Icon>
)

export const LabIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.5 12c2.5-6 5-6 7.5 0s5 6 7.5 0" />
    <path d="M2.5 8c2.5 6 5 6 7.5 0s5-6 7.5 0" strokeDasharray="1.5 2" />
  </Icon>
)

export const InsightsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 17.5v-5M8 17.5V7M12 17.5v-8M16 17.5V3.5" />
  </Icon>
)

export const PlayIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6.5 4.5v11l9-5.5z" />
  </Icon>
)

export const PauseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M7 4.5v11M13 4.5v11" />
  </Icon>
)

export const StepBackIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M14 5 8 10l6 5M5.5 5v10" />
  </Icon>
)

export const StepForwardIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m6 5 6 5-6 5M14.5 5v10" />
  </Icon>
)

export const CloseIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m5 5 10 10M15 5 5 15" />
  </Icon>
)

export const PanelIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="2.5" y="3.5" width="15" height="13" rx="1" />
    <path d="M12 3.5v13" />
  </Icon>
)

/** Tempest mark: an Earth disc with the day/night terminator in signal amber. */
export function TempestMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M12 2.5a5.5 9.5 0 0 1 0 19" fill="none" stroke="var(--signal)" strokeWidth="1.75" />
    </svg>
  )
}

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Icon>
)

export const MinusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 10h11" />
  </Icon>
)

/** Reset view: a globe outline with a return arrow. */
export const ResetViewIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15.8 7.5A6.5 6.5 0 1 0 16.5 10" />
    <path d="M16.2 3.8v3.9h-3.9" />
  </Icon>
)

/** Two sliders: preferences. */
export const SettingsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 6.5h7M14.5 6.5H17M3 13.5h2.5M10 13.5h7" />
    <circle cx="12.25" cy="6.5" r="2.25" />
    <circle cx="7.75" cy="13.5" r="2.25" />
  </Icon>
)
