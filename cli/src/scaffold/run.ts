// Generates in a temporary directory and copies the result in only when every step succeeded.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execa } from 'execa';
import { readManaged, saveManaged, writeFiles } from '../fs/writer';
import type { Manifest } from '../manifest/schema';
import { listFiles } from './overlay';
import { modulesToBuild, planScaffold, type Plan, type Step } from './plan';
import { applyTemplates } from './templates';

export type Generate = (step: Step, cwd: string) => Promise<void>;

/** Runs a step; `waitMs` is how long the first retry waits, each next one as much longer. */
export const generateWith =
  (waitMs: number): Generate =>
  async (step, cwd) => {
    for (let attempt = 1; ; attempt++) {
      try {
        // CI=1 and a closed stdin keep generators from prompting.
        await execa(step.command, step.args, { cwd, env: { CI: '1' }, stdin: 'ignore', stdout: 'inherit', stderr: 'inherit' });
        return;
      } catch (error) {
        if (attempt > (step.retries ?? 0)) throw error;
        console.error(`The ${step.app} generator failed; trying again in ${(waitMs * attempt) / 1000} s.`);
        // Only a generator is retried: the directory of the app is its own, and it refuses one that is not empty.
        rmSync(join(cwd, step.app), { recursive: true, force: true });
        await new Promise((resolve) => setTimeout(resolve, waitMs * attempt));
      }
    }
  };

export const execGenerate: Generate = generateWith(5000);

const EXISTING_CODE = ['apps', 'package.json', 'pnpm-workspace.yaml'];

const commands = (testRunner: string, mobile: boolean): string => [
  'install `pnpm install`', 'db `pnpm db:up`', 'dev `pnpm dev`', 'lint `pnpm lint`', 'typecheck `pnpm typecheck`',
  `unit + coverage, ${testRunner} (api), Vitest (web)${mobile ? ', jest-expo (mobile)' : ''} \`pnpm test\``, 'api e2e `pnpm test:e2e`', 'browser e2e `pnpm e2e`', 'build `pnpm build`',
].join(' | ');

const DEPLOY_COMMANDS = [
  'deploy `bash scripts/deploy.sh <env> <tag>` on the server (CI: `.github/workflows/deploy.yml`)',
  'rollback `bash scripts/rollback.sh`', 'backup `bash scripts/backup.sh`',
].join(' | ');

// The placeholder line written by "init" in either language.
const PLACEHOLDER = /^(- \*\*(?:Commands|Lệnh):\*\*) (?:not set up yet|chưa có).*$/m;

const sha = (content: Buffer): string => createHash('sha256').update(content).digest('hex');

/** True for a file this tool created and nobody has changed since. */
const isPristine = (root: string, managed: Record<string, string>, path: string): boolean =>
  existsSync(join(root, path)) && managed[path] === sha(readFileSync(join(root, path)));

/** The "Commands" line of CLAUDE.md as it reads after scaffolding; other text is returned unchanged. */
export function withCommands(text: string, manifest: Manifest, { values, releaseCommand }: Plan): string {
  return text.replace(PLACEHOLDER, (_, label: string) => `${label} ${commands(values.TEST_RUNNER!, manifest.mobile !== 'none')}${manifest.infra.target === 'vps-compose' ? ` | ${DEPLOY_COMMANDS}` : ''}${releaseCommand ? ` | ${releaseCommand}` : ''}`);
}

function recordCommands(root: string, manifest: Manifest, plan: Plan): boolean {
  const file = join(root, 'CLAUDE.md');
  if (!existsSync(file)) return false;
  const text = readFileSync(file, 'utf8');
  if (!PLACEHOLDER.test(text)) return false;
  const updated = withCommands(text, manifest, plan);
  if (isPristine(root, readManaged(root).files, 'CLAUDE.md')) {
    writeFiles(root, [{ path: 'CLAUDE.md', content: updated }], { overwrite: new Set(['CLAUDE.md']) });
  } else {
    // Edited by the user: change that one line and leave it marked as theirs.
    writeFileSync(file, updated);
  }
  return true;
}

export async function runScaffold(root: string, manifest: Manifest, generate: Generate = execGenerate) {
  const plan = planScaffold(manifest, { built: modulesToBuild(manifest) });
  if (plan.unsupported.length) {
    throw new Error(`No tested stack pack for:\n  ${plan.unsupported.join('\n  ')}\nUse /cc:scaffold in Claude Code.`);
  }
  const existing = EXISTING_CODE.filter((path) => existsSync(join(root, path)));
  if (existing.length) throw new Error(`The project already has ${existing.join(', ')}; scaffold only starts from none.`);

  const staging = mkdtempSync(join(tmpdir(), 'cc-ai-stack-scaffold-'));
  try {
    mkdirSync(join(staging, 'apps'));
    for (const step of plan.steps) await generate(step, join(staging, 'apps'));

    applyTemplates(staging, manifest, plan);
    for (const step of plan.postSteps) await generate(step, join(staging, 'apps'));

    const managed = readManaged(root).files;
    const files = listFiles(staging).map((path) => ({ path, content: readFileSync(join(staging, path)) }));
    const overwrite = new Set(files.map((f) => f.path).filter((path) => isPristine(root, managed, path)));
    const { written, skipped } = writeFiles(root, files, { overwrite });
    if (plan.built.length) saveManaged(root, { ...readManaged(root), modules: plan.built });
    return { written, kept: skipped, later: plan.later, commandsRecorded: recordCommands(root, manifest, plan) };
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
