/**
 * Registers the service worker in production builds only (the dev server has
 * no sw.js). A failure is harmless: the app works the same without it.
 */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const base = import.meta.env.BASE_URL
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch(() => {
      // Offline support is an extra; nothing to tell the user.
    })
  })
}
