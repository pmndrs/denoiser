// ESLint flat config. Scope: the library sources (packages/*/src). Examples, tools and docs are not linted yet.
import tsPlugin from '@typescript-eslint/eslint-plugin';

export default [
  // denoiser-react is a stub on the old v1 API (CI skips its typecheck too).
  { ignores: ['**/dist/**', '**/node_modules/**', '**/vendor/**', 'examples/**', 'tools/**', 'docs/**', '_site/**', 'packages/denoiser-react/**'] },
  ...tsPlugin.configs['flat/recommended'].map((c) => ({ ...c, files: ['packages/*/src/**/*.{ts,tsx}'] })),
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    // An underscore marks a parameter an interface requires and this implementation does not read.
    rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }] },
  },
];
