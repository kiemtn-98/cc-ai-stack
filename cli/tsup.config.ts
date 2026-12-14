import { cpSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { defineConfig } from 'tsup';

// The status line scripts live in the plugin; the CLI ships a copy and "statusline install" puts it in place.
// The layout mirrors the plugin so that no file has to change on the way (a test compares them).
const STATUSLINE_FILES = [
  'statusline/statusline.mjs',
  'statusline/steps.json',
  'hooks/scripts/run.sh',
  'hooks/scripts/lib/manifest.mjs',
  'hooks/scripts/lib/project.mjs',
];

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  onSuccess: async () => {
    // "update" prints the operation notes of the releases in between.
    copyFileSync('../CHANGELOG.md', 'dist/CHANGELOG.md');
    rmSync('assets/statusline', { recursive: true, force: true });
    for (const file of STATUSLINE_FILES) {
      mkdirSync(`assets/statusline/${file.replace(/\/[^/]+$/, '')}`, { recursive: true });
      cpSync(`../plugins/cc/${file}`, `assets/statusline/${file}`);
    }
  },
});
