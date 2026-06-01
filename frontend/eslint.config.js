import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'test-results'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  { files: ['e2e/**/*.ts'], rules: { 'react-hooks/rules-of-hooks': 'off' } }, // Playwright's "use" is not a hook
  { files: ['public/*.js'], languageOptions: { globals: { document: false, localStorage: false, matchMedia: false } } },
  { files: ['e2e/**/*.mjs'], languageOptions: { globals: { Buffer: false, URL: false, URLSearchParams: false } } },
);
