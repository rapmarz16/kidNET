import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/', '**/coverage/', '.dev-data/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ['**/*.{js,mjs}'], languageOptions: { globals: globals.node } },
  { files: ['apps/minisites/**/*.js'], languageOptions: { globals: globals.browser } },
  { files: ['apps/portal/src/**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
);
