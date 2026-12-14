/**
 * Props for a container that scrolls on its own (usually a wide table on a narrow screen):
 * focusable so keyboard users can scroll it, and named so screen readers announce it.
 */
export function scrollRegion(label: string) {
  return { tabIndex: 0, role: 'region', 'aria-label': label } as const
}
