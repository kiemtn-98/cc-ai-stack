import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/i18n/test-setup.ts'],
    // Everything you write is measured. Left out: components copied from a library, and the files that only connect
    // the app to its framework (start-up, page frame, error reporting), which the browser tests exercise.
    coverage: {
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/components/ui/**', 'src/components/app-shell.tsx', 'src/main.tsx', 'src/app/**/{layout,page,not-found}.tsx',
        'src/instrumentation*.ts', 'src/{observability,server-observability,report-error}.ts', 'src/i18n/{head,start,link,request,routing}.ts',
      ],
      thresholds: { lines: __COVERAGE__, statements: __COVERAGE__, branches: __COVERAGE_BRANCHES__, functions: __COVERAGE_BRANCHES__ },
    },
  },
});
