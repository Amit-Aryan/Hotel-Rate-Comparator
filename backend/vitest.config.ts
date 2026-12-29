import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // The first run may download the Temporal dev server.
    hookTimeout: 120_000,
    testTimeout: 30_000,
  },
});
