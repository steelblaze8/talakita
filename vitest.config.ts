import { defineConfig } from 'vitest/config';

const ninety = { lines: 90, branches: 90, functions: 90, statements: 90 };

// Kept separate from vite.config.ts so the PWA plugin never runs under test.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    // Must load before Dexie is imported (Dexie captures indexedDB at import time).
    setupFiles: ['fake-indexeddb/auto'],
    coverage: {
      provider: 'v8',
      include: ['src/domain/**/*.ts', 'src/data/**/*.ts', 'src/sync/**/*.ts'],
      exclude: [
        '**/*.test.ts',
        '**/testing/**',
        '**/index.ts',
        'src/data/hooks.ts', // thin useLiveQuery wrappers, covered by E2E
      ],
      reporter: ['text', 'html', 'cobertura'],
      // HANDOFF §9.3 target is the domain; the data layer is held to the same bar.
      thresholds: { 'src/domain/**/*.ts': ninety, 'src/data/**/*.ts': ninety, 'src/sync/**/*.ts': ninety },
    },
  },
});
