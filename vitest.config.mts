import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', '.claude/skills/**/*.test.mjs'],
    exclude: ['**/node_modules/**', '**/.next/**', 'raw-data/**'],
  },
});
