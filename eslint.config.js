import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist',
      'dev-dist',
      'node_modules',
      'supabase',
      'src/types/database.types.ts',
      'coverage',
      'reports',
      '.stryker-tmp',
      'qa-output',
      'capturas-design',
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  {
    // Nada de caixa nativa (alert/confirm/prompt): trava a tela e se comporta mal no app
    // instalado no iPhone. Use ConfirmDialog ou uma faixa do próprio app.
    files: ['src/**/*.{ts,tsx}'],
    rules: { 'no-alert': 'error' },
  },
  {
    // componentes shadcn exportam variantes junto com o componente
    files: ['src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  prettier,
);
