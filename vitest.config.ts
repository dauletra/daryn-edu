import { defineConfig } from 'vitest/config'
import path from 'path'

// Unit tests for pure logic of the app (src) and Cloud Functions (functions/src).
// Firestore rules are tested separately against the emulator: npm run test:rules.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
})
