import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // The components are not counted; the screens and the API client are.
    coverage: { include: ['src/items/**', 'src/lib/api.ts'], thresholds: { lines: __COVERAGE__, statements: __COVERAGE__ } },
  },
});
