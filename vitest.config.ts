import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@tijori/core': r('./packages/core/src/index.ts'),
      '@tijori/capture': r('./packages/capture/src/index.ts'),
      '@tijori/test-kit': r('./packages/test-kit/src/index.ts'),
      '@tijori/db': r('./packages/db/src/index.ts'),
    },
  },
  test: {
    passWithNoTests: true,
    include: ['packages/**/src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/index.ts'],
      thresholds: { branches: 95, lines: 95, functions: 95, statements: 95 },
    },
  },
});
