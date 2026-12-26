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
    // Components copied from a library are not counted; the screens and the API client are.
    coverage: { include: ['src/items/**', 'src/lib/api.ts'], thresholds: { lines: __COVERAGE__, statements: __COVERAGE__ } },
  },
});
