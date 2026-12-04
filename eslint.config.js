import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import playwright from 'eslint-plugin-playwright';

/** All E2E code (HANDOFF_v3 §1.3). */
const E2E = ['e2e/**/*.ts'];

const NO_EXPECT = [
  { selector: "CallExpression[callee.name='expect']", message: 'No expect() in page/component objects: return a Locator and assert in the spec.' },
  { selector: "CallExpression[callee.object.name='expect']", message: 'No expect.*() in page/component objects: assert in the spec.' },
];

const NO_RAW_LOCATORS = [
  {
    selector: "CallExpression[callee.property.name=/^(locator|getBy(Role|Text|Label|Placeholder|AltText|Title|TestId)|frameLocator|\\$|\\$\\$|\\$eval|\\$\\$eval)$/]",
    message: 'No locators in specs: add a readonly Locator or a locator method to a page/component object.',
  },
  { selector: "CallExpression[callee.property.name='waitForTimeout']", message: 'No fixed sleeps: use a web-first assertion.' },
];

export default tseslint.config(
  { ignores: ['dist', 'dist-spike', 'dev-dist', 'coverage', 'playwright-report', 'test-results'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    rules: {
      // `_name` marks an intentionally unused variable (e.g. dropping a key while destructuring).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended, reactRefresh.configs.vite],
  },
  {
    // Domain = pure business rules. No React, no Dexie, no `any`.
    files: ['src/domain/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-imports': [
        'error',
        { patterns: ['react', 'react-*', 'react/*', 'dexie', 'dexie-*', '../data/*', '../ui/*', '../sync/*'] },
      ],
    },
  },
  {
    // Dexie only through the repository layer in src/data; the cloud provider only
    // through the sync adapter in src/sync (HANDOFF_E9 §3: portability guardrail).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/data/**', 'src/domain/**', 'src/sync/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            'dexie',
            { name: 'dexie-cloud-addon', message: 'Use the sync adapter (src/sync) instead of Dexie Cloud directly.' },
          ],
        },
      ],
    },
  },
  {
    // Inside the data layer, only the database setup file may wire in Dexie Cloud.
    files: ['src/data/**/*.ts'],
    ignores: ['src/data/db.ts', 'src/data/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [{ name: 'dexie-cloud-addon', message: 'Only src/data/db.ts and src/sync may import dexie-cloud-addon.' }] },
      ],
    },
  },
  {
    files: ['*.config.{js,ts}', 'e2e/**/*.ts', 'tests/**/*.ts', 'scripts/**/*.mjs', 'scripts/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
  // ── E2E architecture (HANDOFF_v3 §1.3, CLAUDE.md "E2E tests") ──────────────
  {
    ...playwright.configs['flat/recommended'],
    files: E2E,
    rules: {
      ...playwright.configs['flat/recommended'].rules,
      'playwright/no-wait-for-timeout': 'error',
      'playwright/no-wait-for-selector': 'error',
      'playwright/no-element-handle': 'error',
      'playwright/no-eval': 'error',
      'playwright/no-force-option': 'error',
      'playwright/no-networkidle': 'error',
      // A skip tied to the browser (e.g. WebKit can't reload offline) is fine; a bare test.skip isn't.
      'playwright/no-skipped-test': ['warn', { allowConditional: true }],
    },
  },
  {
    // Page and component objects: locators and actions only, never assertions.
    files: ['e2e/pages/**/*.ts', 'e2e/components/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...NO_EXPECT],
      'no-restricted-imports': [
        'error',
        { paths: [{ name: '@playwright/test', importNames: ['expect'], message: 'Assertions belong in specs.' }] },
      ],
    },
  },
  {
    // Specs: assertions only, through page objects; never build a locator here.
    files: ['e2e/specs/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...NO_RAW_LOCATORS],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              allowTypeImports: true,
              message: 'Import test/expect from e2e/fixtures (page objects, seeding, tag check).',
            },
          ],
        },
      ],
    },
  },
);
