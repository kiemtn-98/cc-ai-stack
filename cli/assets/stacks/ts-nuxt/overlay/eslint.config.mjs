import { defineConfigWithVueTs, vueTsConfigs } from '@vue/eslint-config-typescript';
import { globalIgnores } from 'eslint/config';
import pluginVue from 'eslint-plugin-vue';

export default defineConfigWithVueTs(
  { name: 'app/files-to-lint', files: ['**/*.{vue,ts,mts,tsx}'] },
  globalIgnores(['**/.nuxt/**', '**/.output/**', '**/coverage/**', '**/playwright-report/**', '**/test-results/**']),
  ...pluginVue.configs['flat/essential'],
  vueTsConfigs.recommended,
  // Nuxt names these files.
  { files: ['app/pages/**/*.vue', 'app/error.vue'], rules: { 'vue/multi-word-component-names': 'off' } },
);
