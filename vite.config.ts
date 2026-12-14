import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import { defineConfig } from 'vitest/config'
import { serviceWorker } from './build/serviceWorker.ts'

// Served as a GitHub Pages project site: https://jancocalitz.github.io/Tempest/
const base = '/Tempest/'

// CesiumJS loads web workers, textures and widget CSS at runtime from
// CESIUM_BASE_URL, so its prebuilt static folders are copied next to the app.
const cesiumSource = 'node_modules/cesium/Build/Cesium'
const cesiumBaseUrl = 'cesium'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    viteStaticCopy({
      targets: ['Workers', 'ThirdParty', 'Assets', 'Widgets'].map((dir) => ({
        src: `${cesiumSource}/${dir}`,
        dest: cesiumBaseUrl,
        // Drop the node_modules/cesium/Build/Cesium prefix: dist/cesium/Workers/…
        rename: { stripBase: 4 },
      })),
    }),
    serviceWorker(),
  ],
  build: {
    // CesiumJS is ~4 MB minified (~1 MB gzip). It is lazy-loaded in its own
    // chunk after the shell renders, so the default 500 kB warning is noise.
    chunkSizeWarningLimit: 4500,
  },
  define: {
    CESIUM_BASE_URL: JSON.stringify(`${base}${cesiumBaseUrl}/`),
  },
  test: {
    environment: 'jsdom',
    // Lets @testing-library/react register its own afterEach cleanup.
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    // Vitest 5.1's persistent module cache breaks runs after source edits
    // ("Cannot read properties of undefined (reading 'config')"). The suite
    // is small, so correctness beats the cache.
    fsModuleCache: false,
  },
})
