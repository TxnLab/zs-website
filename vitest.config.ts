import { defineConfig } from 'vitest/config'

// Logic tests only (no DOM, no visual regression). Tests sit next to the code
// they cover as `*.test.ts`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})
