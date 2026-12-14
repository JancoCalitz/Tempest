// Only matchers here. Cleanup between tests is registered by
// @testing-library/react itself (it hooks into Vitest's global afterEach,
// enabled by `globals: true`) when a test file imports it. Registering hooks
// from this setup file intermittently fails in Vitest 5.1 with
// "failed to find the current suite".
import '@testing-library/jest-dom/vitest'
