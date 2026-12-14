// Must run before the first `cesium` import: Cesium reads this global to find
// its Workers/Assets/Widgets (copied to <base>/cesium/ by vite.config.ts).
;(window as Window & { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = CESIUM_BASE_URL

export {}
