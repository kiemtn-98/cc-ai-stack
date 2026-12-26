import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // Everything you write under src is measured. Left out: components copied from a library, and the files that only
    // connect the app to its framework (start-up, page frame, error reporting), which the browser tests exercise.
    coverage: {
      include: ['src/**/*.{ts,vue}'],
      exclude: [
        'src/components/ui/**', 'src/components/AppShell.vue', 'src/main.ts', 'src/App.vue',
        'src/{observability,server-observability,report-error}.ts', 'src/i18n/{head,start}.ts',
      ],
      thresholds: { lines: __COVERAGE__, statements: __COVERAGE__, branches: __COVERAGE_BRANCHES__, functions: __COVERAGE_BRANCHES__ },
    },
  },
});
