import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@tijori/core': r('./packages/core/src/index.ts'),
      '@tijori/capture': r('./packages/capture/src/index.ts'),
      '@tijori/test-kit': r('./packages/test-kit/src/index.ts'),
      // Longer path first: Vite matches alias keys as prefixes, in order.
      '@tijori/db/node': r('./packages/db/src/node.ts'),
      '@tijori/db': r('./packages/db/src/index.ts'),
      '@tijori/ui': r('./packages/ui/src/index.ts'),
      // Component tests render against react-native-web, not the native package: same component
      // code, a DOM we can assert against in Node with no simulator and no Metro bundler.
      'react-native': 'react-native-web',
    },
  },
  test: {
    passWithNoTests: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['packages/**/src/**/*.test.{ts,tsx}', 'apps/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['packages/core/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/index.ts'],
      thresholds: { branches: 95, lines: 95, functions: 95, statements: 95 },
    },
  },
});
