import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', '.npm-cache/**', 'playwright-report/**', 'test-results/**'] },
  ...tseslint.configs.recommended,
);

