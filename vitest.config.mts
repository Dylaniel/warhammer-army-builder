import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const root = process.cwd();
const dataDir = path.join(root, 'src', 'data');
const fallbackDir = path.join(dataDir, 'fallback');
const hasRealData =
  fs.existsSync(path.join(dataDir, 'factions-v3', 'space-marines.json')) &&
  fs.existsSync(path.join(dataDir, 'chapterOverlays.json'));

export default defineConfig({
  oxc: {
    jsx: {
      runtime: 'automatic',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(root, 'src'),
      '@openforge-data': hasRealData ? dataDir : fallbackDir,
    },
  },
  test: {
    environment: 'node',
    globals: false,
    setupFiles: ['scripts/vitest.setup.ts'],
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', '.claude/skills/**/*.test.mjs'],
    exclude: ['**/node_modules/**', '**/.next/**', 'raw-data/**'],
  },
});
