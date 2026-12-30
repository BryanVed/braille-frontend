// Configuración única de ESLint para todo el monorepo (flat config).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

/** Corre en Node y en el navegador de Playwright, sin React. */
const RECORRIDO = ['apps/web/recorrido/**/*.ts', 'apps/web/playwright.config.ts'];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/.turbo/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'firmware/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // La interfaz debe cumplir reglas de accesibilidad desde el primer commit.
    files: ['apps/web/**/*.tsx'],
    plugins: { 'jsx-a11y': jsxA11y },
    rules: { ...jsxA11y.flatConfigs.strict.rules },
  },
  {
    // También los `.ts`: allí están los hooks sin marcado. Una dependencia faltante deja un efecto o una
    // función con valores viejos, y como advertencia no detendría `pnpm lint`.
    files: ['apps/web/**/*.{ts,tsx}'],
    ignores: RECORRIDO,
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Sin un `await`, una comprobación de Playwright no se cumple ni falla. Necesita los tipos.
    files: RECORRIDO,
    languageOptions: {
      parserOptions: {
        project: './apps/web/recorrido/tsconfig.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  {
    files: ['apps/web/recorrido/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
);
