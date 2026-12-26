import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const RETRY = fileURLToPath(new URL('../../ci/retry.sh', import.meta.url));

// Runs "retry 3" on a command that fails the first `failures` times with status 7.
function retry(failures) {
  const dir = mkdtempSync(join(tmpdir(), 'retry-'));
  const script = `set -euo pipefail
    . "$1"
    flaky() { n=$(($(cat count 2>/dev/null || echo 0) + 1)); echo "$n" > count; if [ "$n" -le ${failures} ]; then return 7; fi; }
    retry 3 flaky`;
  const { status } = spawnSync('bash', ['-c', script, 'bash', RETRY], { cwd: dir, env: { ...process.env, RETRY_DELAY: '0' } });
  return { status, runs: Number(readFileSync(join(dir, 'count'), 'utf8')) };
}

test('[C-NX-06] retry runs a command once when it passes', () => {
  assert.deepEqual(retry(0), { status: 0, runs: 1 });
});

test('[C-NX-06] retry passes a command that fails twice', () => {
  assert.deepEqual(retry(2), { status: 0, runs: 3 });
});

test('[C-NX-06] retry gives up after the last attempt and keeps the exit status', () => {
  assert.deepEqual(retry(9), { status: 7, runs: 3 });
});

test('[C-NX-03] the doctor of a generated project does not compare versions with Expo', () => {
  assert.match(read('ci/exercise-project.sh'), /^ +EXPO_DOCTOR_SKIP_DEPENDENCY_VERSION_CHECK=1 pnpm --filter mobile run doctor$/m);
});

test('[C-NX-07] the nightly run checks the Expo versions in its own job and reports it', () => {
  const workflow = read('.github/workflows/scaffold-e2e.yml');
  const job = workflow.match(/^ {2}expo-versions:\n(?:(?: {4}.*)?\n)+/m)?.[0] ?? '';
  assert.match(job, /if: github\.event_name != 'pull_request'/);
  assert.match(job, /expo install --check/);
  assert.match(workflow, /needs: \[scaffold, deploy, upgrade, deploy-upgrade, expo-versions\]/);
});
