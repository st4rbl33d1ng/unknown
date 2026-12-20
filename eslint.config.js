import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      'web/dist/**',
      'web/.astro/**',
      'api/.wrangler/**',
    ],
  },
  ...tseslint.configs.recommended,
);
