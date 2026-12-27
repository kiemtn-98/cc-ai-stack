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

// Runs "browser_tests" from the script with a fake pnpm that exits with `status`, after writing a page snapshot
// the way Playwright does on a failure.
function browserTests(status) {
  const source = read('ci/exercise-project.sh').match(/^browser_tests\(\) \{\n[\s\S]*?\n\}$/m)?.[0] ?? '';
  const dir = mkdtempSync(join(tmpdir(), 'e2e-'));
  const script = `set -euo pipefail
    ${source}
    pnpm() { echo "pnpm $* $E2E_BASE_URL"; mkdir -p apps/web/test-results/case; echo "page snapshot" > apps/web/test-results/case/error-context.md; return ${status}; }
    E2E_BASE_URL=http://stack browser_tests
    echo went-on`;
  const result = spawnSync('bash', ['-c', script], { cwd: dir, encoding: 'utf8' });
  return { status: result.status, output: result.stdout };
}

test('[C-E2E-01] a failing browser test keeps its trace, prints the page and stops the run', () => {
  assert.deepEqual(browserTests(1), { status: 1, output: 'pnpm e2e --trace=retain-on-failure http://stack\npage snapshot\n' });
});

test('[C-E2E-02] a passing browser test prints nothing more and the run goes on', () => {
  assert.deepEqual(browserTests(0), { status: 0, output: 'pnpm e2e --trace=retain-on-failure http://stack\nwent-on\n' });
});

test('[C-E2E-03] the workflow uploads the traces of a failed run', () => {
  const uploads = read('.github/workflows/scaffold-e2e.yml').match(/name: (scaffold|upgrade)-\$\{\{ matrix\.name \}\}\n +path: \|\n(?: +.*\n){2}/g) ?? [];
  assert.equal(uploads.length, 2);
  for (const upload of uploads) assert.match(upload, /\/app\/apps\/web\/test-results$/m);
});
