import type { ComponentPropsWithRef } from 'react'
import styles from './Button.module.css'

type Variant = 'primary' | 'secondary' | 'quiet'
type Size = 'sm' | 'md'

export interface ButtonProps extends ComponentPropsWithRef<'button'> {
  variant?: Variant
  size?: Size
  /** Square icon button; requires an aria-label. */
  icon?: boolean
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon = false,
  className,
  type = 'button',
  ...rest
}: ButtonProps) {
  const classes = [styles.button, styles[variant], styles[size], icon && styles.icon, className]
    .filter(Boolean)
    .join(' ')
  return <button type={type} className={classes} {...rest} />
}
