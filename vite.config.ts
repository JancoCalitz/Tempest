import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Served as a GitHub Pages project site: https://jancocalitz.github.io/Tempest/
  base: '/Tempest/',
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    // Vitest 5's persistent module cache intermittently breaks the setup file's
    // afterEach ("failed to find the current suite") after edits. The suite is
    // small, so correctness beats the cache.
    fsModuleCache: false,
  },
})
