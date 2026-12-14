/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Cesium ion access token. Optional: without it the globe uses offline Natural Earth imagery. */
  readonly VITE_CESIUM_ION_TOKEN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/** Injected by Vite `define`: where Cesium's static Workers/Assets/Widgets are served. */
declare const CESIUM_BASE_URL: string
