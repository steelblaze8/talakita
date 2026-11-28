import { defineConfig } from 'vitest/config';

// Kept separate from vite.config.ts so the PWA plugin never runs under test.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/domain/**/*.ts'],
      exclude: ['src/domain/**/*.test.ts'],
      reporter: ['text', 'html', 'cobertura'],
      thresholds: { lines: 90, branches: 90, functions: 90, statements: 90 },
    },
  },
});
