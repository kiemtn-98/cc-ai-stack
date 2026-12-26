import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

// A run must never reach the server of another environment, and prod must not be deployed from GitHub by default:
// private repositories on GitHub have no per-environment secrets and/or no required reviewers, depending on the plan.

const fakeGenerate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const scaffolded = async (preset = 'nest-next-pg', lang: 'en' | 'vi' = 'en') => {
  const root = tempDir();
  const manifest = loadPreset(preset, { name: 'demo', lang });
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  return root;
};

const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

/** Puts stand-ins on PATH that only record that they were called. */
const fakeBin = (root: string, names: string[]) => {
  const bin = join(root, '.fakebin');
  const log = join(root, 'calls.log');
  mkdirSync(bin, { recursive: true });
  for (const name of names) {
    writeFileSync(join(bin, name), `#!/usr/bin/env bash
echo "${name} $*" >> "${log}"
if [[ "$*" == *pg_dump* ]]; then echo "PGDMP fake"; fi
exit 0
`, { mode: 0o755 });
  }
  const run = (script: string, args: string[], env: Record<string, string> = {}) =>
    spawnSync('bash', [join(root, 'scripts', script), ...args], {
      cwd: root, encoding: 'utf8', env: { PATH: `${bin}:${process.env.PATH}`, HOME: root, ...env },
    });
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8') : '');
  return { run, calls };
};

describe('server guard: vps-compose', () => {
  const setup = async (dotenv: string) => {
    const root = await scaffolded();
    writeFileSync(join(root, '.env'), `POSTGRES_PASSWORD=x\nAPI_DB_PASSWORD=y\nJWT_SECRET=${'x'.repeat(32)}\nDOMAIN=\n${dotenv}`);
    return { root, ...fakeBin(root, ['docker', 'curl']) };
  };
  const PREFIX = { IMAGE_PREFIX: 'ghcr.io/o/r' };

  it('[G-01] refuses another environment before touching anything', async () => {
    const { root, run, calls } = await setup('DEPLOY_ENV=dev\n');
    const result = run('deploy.sh', ['prod', 'aaa'], PREFIX);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("this server is 'dev'");
    expect(calls()).toBe('');
    expect(existsSync(join(root, '.deploy', 'current'))).toBe(false);
  });

  it.each([['missing', ''], ['empty', 'DEPLOY_ENV=\n']])('[G-02] refuses to deploy when DEPLOY_ENV is %s, and says what to add', async (_name, dotenv) => {
    const { run, calls } = await setup(dotenv);
    const result = run('deploy.sh', ['dev', 'aaa'], PREFIX);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DEPLOY_ENV=dev');
    expect(calls()).toBe('');
  });

  it('[G-03] deploys when DEPLOY_ENV matches', async () => {
    const { run, calls } = await setup('DEPLOY_ENV=prod\n');
    const result = run('deploy.sh', ['prod', 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
    expect(calls()).toContain('run --rm migrate');
  });

  // An edited .env often carries quotes, a trailing space or Windows line ends.
  it.each([['quoted', 'DEPLOY_ENV="prod"\n'], ['single-quoted', "DEPLOY_ENV='prod'\n"], ['padded', 'DEPLOY_ENV=prod  \n'], ['CRLF', 'DEPLOY_ENV=prod\r\n']])('[G-03] reads a %s value', async (_name, dotenv) => {
    const { run } = await setup(dotenv);
    const result = run('deploy.sh', ['prod', 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
  });

  it('[G-02] tells a new server about DEPLOY_ENV in the example file', async () => {
    const root = await scaffolded();
    expect(read(root, '.env.prod.example')).toMatch(/^DEPLOY_ENV=$/m);
  });
});

describe('target guard: aws-ecs', () => {
  const env = (prefix: string) => ({
    AWS_REGION: 'ap-southeast-1', ECS_CLUSTER: prefix, ECR_PREFIX: `123456789012.dkr.ecr.ap-southeast-1.amazonaws.com/${prefix}`,
    DB_INSTANCE_ID: prefix, APP_URL: 'http://example.invalid', NAME_PREFIX: prefix,
  });

  it.each([['[G-04]', 'aws-deploy.sh'], ['[G-05]', 'aws-rollback.sh']])('%s %s refuses the variables of another environment, calling nothing', async (_id, script) => {
    const root = await scaffolded('nest-next-aws');
    const { run, calls } = fakeBin(root, ['aws', 'curl']);
    const result = run(script, ['prod', 'aaa'], env('demo-dev'));
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("NAME_PREFIX 'demo-dev' does not belong to 'prod'");
    expect(calls()).toBe('');
  });

  it.each(['aws-deploy.sh', 'aws-rollback.sh'])('[G-04] %s goes on when the prefix matches', async (script) => {
    const root = await scaffolded('nest-next-aws');
    const { run, calls } = fakeBin(root, ['aws', 'curl']);
    const result = run(script, ['prod', 'aaa'], env('demo-prod'));
    expect(result.stderr).not.toContain('does not belong');
    expect(calls()).toMatch(script === 'aws-deploy.sh' ? /^aws ecr describe-images /m : /^aws ecs describe-services /m);
  });

  // One variable set by hand is enough to point a command at the other environment.
  it.each(['ECS_CLUSTER', 'ECR_PREFIX', 'DB_INSTANCE_ID'])('[G-04] refuses when only %s is of another environment', async (name) => {
    const root = await scaffolded('nest-next-aws');
    const { run, calls } = fakeBin(root, ['aws', 'curl']);
    const result = run('aws-deploy.sh', ['prod', 'aaa'], { ...env('demo-prod'), [name]: env('demo-dev')[name as 'ECS_CLUSTER'] });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`${name} '`);
    expect(calls()).toBe('');
  });
});

describe.each([['nest-next-pg', 'build'], ['nest-next-aws', 'plan']])('prod from GitHub is opt-in: %s', (preset, job) => {
  type Workflow = { jobs: Record<string, { steps: { id?: string; run?: string; env?: Record<string, string> }[] }> };

  /** Runs the "plan" step of deploy.yml the way a runner would. */
  const plan = async (event: 'push' | 'workflow_dispatch', ref: string, extra: Record<string, string> = {}) => {
    const root = await scaffolded(preset);
    const workflow = parseYaml(read(root, '.github/workflows/deploy.yml')) as Workflow;
    const step = workflow.jobs[job]!.steps.find((s) => s.id === 'plan')!;
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
    git('init', '-q');
    git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x');
    const output = join(root, 'output');
    writeFileSync(output, '');
    const result = spawnSync('bash', ['-c', step.run!], {
      cwd: root, encoding: 'utf8',
      env: { PATH: process.env.PATH!, HOME: root, GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_OUTPUT: output, REPOSITORY: 'o/r', INPUT_ENVIRONMENT: '', PROD_DEPLOY: '', ...extra },
    });
    const environment = /^environment=(.*)$/m.exec(readFileSync(output, 'utf8'))?.[1];
    return { status: result.status, stdout: result.stdout, environment, step };
  };

  it('reads the switch from a repository variable', async () => {
    const { step } = await plan('push', 'refs/heads/main');
    expect(step.env?.PROD_DEPLOY).toBe('${{ vars.PROD_DEPLOY }}');
  });

  it.each([[''], ['true']])('[G-06] skips prod on a version tag with a warning (PROD_DEPLOY="%s")', async (value) => {
    const result = await plan('push', 'refs/tags/v1.0.0', { PROD_DEPLOY: value });
    expect(result.status).toBe(0);
    expect(result.environment).toBe('');
    expect(result.stdout).toContain('::warning::');
    expect(result.stdout).toContain('PROD_DEPLOY');
  });

  it('[G-07] fails a manual prod run', async () => {
    const result = await plan('workflow_dispatch', 'refs/heads/main', { INPUT_ENVIRONMENT: 'prod' });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('::error::');
    expect(result.environment).toBeUndefined();
  });

  it.each([['push', 'refs/tags/v1.0.0', ''], ['workflow_dispatch', 'refs/heads/main', 'prod']] as const)('[G-08] deploys prod on %s once switched on', async (event, ref, input) => {
    const result = await plan(event, ref, { PROD_DEPLOY: 'github', INPUT_ENVIRONMENT: input });
    expect(result.status).toBe(0);
    expect(result.environment).toBe('prod');
  });

  it('[G-09] deploys dev from main without any new variable', async () => {
    const result = await plan('push', 'refs/heads/main');
    expect(result.status).toBe(0);
    expect(result.environment).toBe('dev');
  });
});

describe.each(['en', 'vi'] as const)('[G-11] deploy runbook (%s)', (lang) => {
  it('explains the switch, the plans and the server guard for vps-compose', async () => {
    const runbook = read(await scaffolded('nest-next-pg', lang), 'docs/runbook-deploy.md');
    for (const text of ['PROD_DEPLOY', 'DEPLOY_ENV=prod', 'Free', 'scripts/deploy.sh prod']) expect(runbook).toContain(text);
  });

  it('explains the switch and the plans for aws-ecs', async () => {
    const runbook = read(await scaffolded('nest-next-aws', lang), 'docs/runbook-deploy.md');
    for (const text of ['PROD_DEPLOY', 'Free', 'scripts/aws-deploy.sh']) expect(runbook).toContain(text);
  });
});
