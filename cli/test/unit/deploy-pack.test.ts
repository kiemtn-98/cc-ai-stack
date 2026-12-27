import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { planFor, tempDir } from './helpers';

const preset = (name = 'nest-next-pg') => loadPreset(name, { name: 'demo', lang: 'en' });
const read = (root: string, path: string) => readFileSync(join(root, path), 'utf8');

const fakeGenerate: Generate = async (step: Step, cwd: string) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const scaffolded = async (mutate: (m: ReturnType<typeof preset>) => void = () => {}, name = 'nest-next-pg') => {
  const root = tempDir();
  const manifest = preset(name);
  mutate(manifest);
  writeFiles(root, projectFiles(manifest));
  const result = await runScaffold(root, manifest, fakeGenerate);
  return { root, manifest, result };
};

const DEPLOY_FILES = [
  'docker-compose.prod.yml', 'Caddyfile', '.env.prod.example',
  'scripts/lib.sh', 'scripts/deploy.sh', 'scripts/backup.sh', 'scripts/backup-cron.sh', 'scripts/rollback.sh', 'scripts/db-role.sh',
];

describe('deploy packs: which projects get a pipeline', () => {
  it('adds both deploy packs for vps-compose with GitHub Actions, after the packs they override', () => {
    const { packs } = planFor(preset());
    expect(packs).toEqual(expect.arrayContaining(['deploy-vps-compose', 'deploy-github-vps']));
    expect(packs.indexOf('deploy-github-vps')).toBeGreaterThan(packs.indexOf('ci-github'));
  });

  it('adds only the server files without GitHub Actions', () => {
    const manifest = preset();
    manifest.workflow.git = 'gitlab';
    const { packs } = planFor(manifest);
    expect(packs).toContain('deploy-vps-compose');
    expect(packs).not.toContain('deploy-github-vps');
  });

  it('adds no pipeline for another target, and says so', () => {
    const manifest = preset();
    manifest.infra.target = 'aws-lambda';
    const plan = planFor(manifest);
    expect(plan.packs).not.toContain('deploy-vps-compose');
    expect(plan.packs).not.toContain('deploy-github-vps');
    expect(plan.packs).toContain('infra-vps-compose'); // the local compose file is still needed
    expect(plan.later).toContain('infra.target (no deploy pipeline is generated): aws-lambda');
  });
});

describe('deploy packs: generated files', () => {
  it.each(['nest-next-pg', 'nest-react-pg'])('writes the deploy files for %s with no placeholder left', async (name) => {
    const { root } = await scaffolded(() => {}, name);
    for (const path of [...DEPLOY_FILES, 'scripts/ci-deploy.sh', '.github/workflows/deploy.yml']) {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(read(root, path)).not.toMatch(/__[A-Z][A-Z_]+__/);
    }
    const port = name === 'nest-next-pg' ? '3000' : '80';
    expect(read(root, 'Caddyfile')).toContain(`reverse_proxy web:${port}`);
    expect(read(root, 'docker-compose.prod.yml')).toContain(`http://127.0.0.1:${port}/`);
  });

  it.each([
    [['dev', 'prod'], '[dev, prod]', 'dev'],
    [['dev', 'staging', 'prod'], '[dev, staging, prod]', 'dev'],
    [['prod'], '[prod]', 'prod'],
  ] as const)('offers exactly the declared environments %j', async (envs, list, fallback) => {
    const { root } = await scaffolded((m) => { m.infra.envs = [...envs]; });
    const workflow = read(root, '.github/workflows/deploy.yml');
    expect(workflow).toContain(`options: ${list}`);
    expect(workflow).toContain(`default: ${fallback}`);
    expect(workflow).toContain(`declared=" ${envs.join(' ')} "`);
    // Never redirected: an undeclared environment is skipped.
    expect(workflow).toContain('environment= ;;');
    expect(workflow).toContain("if: needs.build.outputs.environment != ''");
  });

  it('replaces the disabled deploy.yml with the real pipeline', async () => {
    const { root } = await scaffolded();
    const workflow = read(root, '.github/workflows/deploy.yml');
    expect(workflow).not.toContain('not configured yet');
    expect(workflow).toContain('environment: ${{ needs.build.outputs.environment }}');
    expect(() => parseYaml(workflow)).not.toThrow();
    expect(workflow).toContain('packages: write');
  });

  it('queues the whole run per environment, never only the deploy job', async () => {
    const { root } = await scaffolded();
    const workflow = parseYaml(read(root, '.github/workflows/deploy.yml')) as {
      concurrency: { group: string; 'cancel-in-progress': boolean };
      jobs: Record<string, { concurrency?: unknown }>;
    };
    // A build that finishes late must not deploy after a newer run: the group has to cover the build job too.
    expect(workflow.concurrency['cancel-in-progress']).toBe(false);
    expect(workflow.concurrency.group).toContain("github.event_name == 'workflow_dispatch' && inputs.environment");
    expect(workflow.concurrency.group).toContain("startsWith(github.ref, 'refs/tags/v') && 'prod' || 'dev'");
    // The same group on a job of the same run would wait for the run itself and never start.
    for (const job of Object.values(workflow.jobs)) expect(job.concurrency).toBeUndefined();
  });

  it('keeps the disabled deploy.yml and writes no deploy files for another target', async () => {
    const { root, result } = await scaffolded((m) => { m.infra.target = 'aws-lambda'; });
    expect(read(root, '.github/workflows/deploy.yml')).toContain('not configured yet');
    for (const path of DEPLOY_FILES) expect(existsSync(join(root, path)), path).toBe(false);
    expect(read(root, 'CLAUDE.md')).not.toContain('scripts/deploy.sh');
    expect(result.later).toContain('infra.target (no deploy pipeline is generated): aws-lambda');
  });

  it.each([['en', 'First time', 'Never run'], ['vi', 'Lần đầu', 'Không bao giờ chạy']] as const)('writes the deploy runbook in %s', async (lang, first, never) => {
    const root = tempDir();
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang });
    writeFiles(root, projectFiles(manifest));
    await runScaffold(root, manifest, fakeGenerate);
    const runbook = read(root, 'docs/runbook-deploy.md');
    expect(runbook).toContain('# ' + (lang === 'en' ? 'Deploy runbook: demo' : 'Runbook deploy: demo'));
    expect(runbook).toContain(first);
    expect(runbook).toContain(never);
    expect(runbook).not.toMatch(/\{\{|__[A-Z_]+__/);
    expect(runbook).toContain('bash scripts/rollback.sh');
  });

  it('writes no deploy runbook for another target', async () => {
    const { root } = await scaffolded((m) => { m.infra.target = 'aws-lambda'; });
    expect(existsSync(join(root, 'docs/runbook-deploy.md'))).toBe(false);
  });

  it('records the deploy commands in CLAUDE.md for vps-compose', async () => {
    const { root } = await scaffolded();
    expect(read(root, 'CLAUDE.md')).toMatch(/pnpm build.*scripts\/deploy\.sh.*scripts\/rollback\.sh.*scripts\/backup\.sh/);
  });
});

// Safety properties of the compose file and scripts: a mistake here costs someone's production data.
describe('deploy packs: safety rules', () => {
  const files = async () => {
    const { root } = await scaffolded();
    return Object.fromEntries([...DEPLOY_FILES, 'scripts/ci-deploy.sh', '.github/workflows/deploy.yml'].map((p) => [p, read(root, p)]));
  };

  it('never deletes volumes', async () => {
    for (const [path, text] of Object.entries(await files())) {
      const code = text.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
      expect(code, path).not.toMatch(/down\s+(-\S*v|--volumes)|volume\s+(rm|prune)|system\s+prune/);
    }
  });

  // A5b found this: BusyBox find has no -printf, and a server may not be GNU.
  it('keeps the scripts portable (no GNU-only find -printf)', async () => {
    for (const [path, text] of Object.entries(await files())) if (path.endsWith('.sh')) expect(text, path).not.toContain('-printf');
  });

  it('publishes only the proxy ports, builds nothing and has no test database', async () => {
    const compose = (await files())['docker-compose.prod.yml']!;
    expect(compose.match(/^\s+ports:/gm)).toHaveLength(1);
    expect(compose).toContain("ports: ['80:80', '443:443', '443:443/udp']");
    expect(compose).not.toMatch(/^\s+build:/m);
    expect(compose).not.toContain('db-test');
    expect(compose).toMatch(/migrate:[\s\S]*profiles: \['migrate'\]/);
    expect(compose).toContain("command: ['node', 'dist/main']");
    expect(compose).toContain('POSTGRES_PASSWORD:?');
    expect(compose.match(/restart: unless-stopped/g)!.length).toBeGreaterThanOrEqual(4);
  });

  it('[DR-01] gives the API its own account and never the password of the owner', async () => {
    const { services } = parseYaml((await files())['docker-compose.prod.yml']!) as {
      services: Record<string, { environment?: Record<string, unknown> }>;
    };
    expect(services.api!.environment!.DATABASE_URL).toBe('postgresql://app_api:${API_DB_PASSWORD:-unset}@db:5432/app');
    expect(JSON.stringify(services.api)).not.toContain('POSTGRES_PASSWORD');
    expect(services.migrate!.environment!.DATABASE_URL).toMatch(/^postgresql:\/\/app:\$\{POSTGRES_PASSWORD:\?/);
    expect((await files())['.env.prod.example']).toMatch(/^API_DB_PASSWORD=$/m);
  });

  it('migrates only after a verified backup, and checks health through the proxy', async () => {
    const deploy = (await files())['scripts/deploy.sh']!;
    const order = ['flock -n', 'up -d --wait db', 'scripts/backup.sh', 'run --rm migrate', 'up -d --wait --remove-orphans', '\nhealth_check\n'];
    const positions = order.map((s) => deploy.indexOf(s));
    expect(positions.every((p) => p >= 0), order.join(' | ')).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect((await files())['scripts/backup.sh']).toContain('pg_restore --list');
    expect(deploy).toContain('set -Eeuo pipefail');
  });

  it('checks the ssh host key and keeps secrets out of the command line', async () => {
    const f = await files();
    expect(f['scripts/ci-deploy.sh']).toContain('StrictHostKeyChecking=yes');
    expect(f['scripts/ci-deploy.sh']).not.toMatch(/StrictHostKeyChecking=no|UserKnownHostsFile=\/dev\/null/);
    expect(f['scripts/ci-deploy.sh']).not.toMatch(/(echo|printf)[^\n]*SSH_PRIVATE_KEY[^\n]*\|\s*ssh/);
    expect(f['.github/workflows/deploy.yml']).not.toMatch(/\$\{\{\s*secrets\.[A-Z_]+\s*\}\}[^\n]*run:/);
  });

  it('gives the pipeline minimal permissions', async () => {
    const workflow = (await files())['.github/workflows/deploy.yml']!;
    expect(workflow).toMatch(/^permissions:\n {2}contents: read/m);
    expect(workflow.match(/packages: write/g)).toHaveLength(1);
  });

  it('scans for committed secrets in the generated CI, with a pinned and checksum-verified tool', async () => {
    const { root } = await scaffolded();
    const ci = read(root, '.github/workflows/ci.yml');
    expect(ci).toContain('gitleaks detect --source . --redact');
    expect(ci).toContain('sha256sum -c');
    expect(ci).toContain('fetch-depth: 0');
  });

  // Review finding: .env.* is ignored, which swallowed .env.prod.example the runbook tells people to copy.
  it('does not git-ignore .env.prod.example but still ignores real env files', async () => {
    const { root } = await scaffolded();
    execFileSync('git', ['init', '-q'], { cwd: root });
    const ignored = (path: string) => spawnSync('git', ['check-ignore', '-q', path], { cwd: root }).status === 0;
    expect(ignored('.env.prod.example')).toBe(false);
    expect(ignored('.env.example')).toBe(false);
    for (const secret of ['.env', '.env.prod', '.env.local']) expect(ignored(secret), secret).toBe(true);
  });

  it('keeps .env files out of the images', async () => {
    const { root } = await scaffolded();
    expect(read(root, '.dockerignore')).toMatch(/\*\*\/\.env\.\*/);
  });
});

// Runs the scripts for real against a stand-in "docker" that records calls, so the control flow is checked without containers.
describe('deploy scripts: behaviour with a stand-in docker', () => {
  const JWT = `JWT_SECRET=${'x'.repeat(32)}\n`;

  const setup = async () => {
    const { root } = await scaffolded();
    const bin = join(root, '.fakebin');
    mkdirSync(bin);
    const log = join(root, 'calls.log');
    // "compose ... exec ... pg_dump" prints a fake dump; failures can be injected with FAIL=<substring>.
    writeFileSync(join(bin, 'docker'), `#!/usr/bin/env bash
echo "docker $* [tag=\${IMAGE_TAG:-}]" >> "${log}"
if [ -n "\${FAIL:-}" ] && [[ "$*" == *"\${FAIL}"* ]]; then exit 1; fi
if [[ "$*" == *pg_dump* ]]; then echo "PGDMP fake"; fi
if [[ "$*" == *"pg_restore -f -"* ]]; then cat > /dev/null; printf '%s\\n' "\${DUMP_SQL:-}"; fi
if [[ "$*" == *psql* ]]; then
  sql=$(cat)
  step=prepare; [[ $sql != *"ALTER ROLE"* ]] || step=enable
  [[ $sql != *"REVOKE ALL"* ]] || step=hold
  echo "role $step" >> "${log}"
  printf '%s\\n' "$sql" >> "${log}.$step.sql"
  [ "\${FAIL_ROLE:-}" != "$step" ] || exit 1
fi
exit 0
`, { mode: 0o755 });
    writeFileSync(join(bin, 'curl'), `#!/usr/bin/env bash
echo "curl $*" >> "${log}"
[ -z "\${FAIL_HEALTH:-}" ]
`, { mode: 0o755 });
    writeFileSync(join(root, '.env'), `POSTGRES_PASSWORD=x\nAPI_DB_PASSWORD=api-Secret_1.~\n${JWT}DOMAIN=\nBACKUP_KEEP=2\nDEPLOY_ENV=dev\n`);
    const run = (script: string, args: string[], env: Record<string, string> = {}) =>
      spawnSync('bash', [join(root, 'scripts', script), ...args], {
        cwd: root, encoding: 'utf8',
        env: { PATH: `${bin}:${process.env.PATH}`, HOME: root, ...env },
      });
    const calls = () => (existsSync(log) ? readFileSync(log, 'utf8') : '');
    const state = (name: string) => (existsSync(join(root, '.deploy', name)) ? read(root, `.deploy/${name}`).trim() : null);
    return { root, run, calls, state };
  };
  const PREFIX = { IMAGE_PREFIX: 'ghcr.io/o/r' };

  it('deploys: backup, then migrate, then up, then health; records the tag', async () => {
    const { run, calls, state } = await setup();
    const result = run('deploy.sh', ['dev', 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
    const log = calls();
    expect(log.indexOf('pg_dump')).toBeLessThan(log.indexOf('run --rm migrate'));
    expect(log.indexOf('run --rm migrate')).toBeLessThan(log.indexOf('up -d --wait --remove-orphans'));
    expect(log).toContain('curl');
    expect(log).toContain('http://127.0.0.1/api/health');
    expect(state('current')).toBe('aaa');
    expect(state('previous')).toBeNull();
  });

  it('[DR-02] prepares the account before the migration and lets it log in only after it', async () => {
    const { run, calls, root } = await setup();
    const result = run('deploy.sh', ['dev', 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
    const log = calls();
    const positions = ['pg_dump', 'role prepare', 'run --rm migrate', 'role enable', 'up -d --wait --remove-orphans'].map((s) => log.indexOf(s));
    expect(positions.every((p) => p >= 0), log).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const prepare = read(root, 'calls.log.prepare.sql');
    expect(prepare).toContain('CREATE ROLE app_api NOLOGIN');
    expect(prepare).toContain('ALTER DEFAULT PRIVILEGES FOR ROLE app ');
    expect(prepare).not.toContain('api-Secret_1');
    const enable = read(root, 'calls.log.enable.sql');
    expect(enable).toContain("PASSWORD 'api-Secret_1.~'");
    expect(enable).toContain('SET log_min_error_statement = panic;');
    expect(enable).toContain('SET log_statement = none;');
  });

  it('[DR-02] stops before the migration when the account cannot be prepared', async () => {
    const { run, calls } = await setup();
    const result = run('deploy.sh', ['dev', 'aaa'], { ...PREFIX, FAIL_ROLE: 'prepare' });
    expect(result.status).not.toBe(0);
    expect(calls()).not.toContain('run --rm migrate');
    expect(result.stderr).toContain('BEFORE the database migration');
  });

  it('[DR-02] says the previous release still runs when the account cannot log in', async () => {
    const { run, calls, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    const before = calls().length;
    const result = run('deploy.sh', ['dev', 'bbb'], { FAIL_ROLE: 'enable' });
    expect(result.status).not.toBe(0);
    expect(calls().slice(before)).not.toContain('up -d --wait --remove-orphans');
    expect(result.stderr).toContain('The previous release is still running');
    expect(state('current')).toBe('aaa');
  });

  const badPasswords = [
    ['missing', '', 'API_DB_PASSWORD is not set'],
    ['empty', 'API_DB_PASSWORD=\n', 'API_DB_PASSWORD is not set'],
    ['with a quote', "API_DB_PASSWORD=ab'cd-secret\n", 'may only contain'],
    ['with an @', 'API_DB_PASSWORD=ab@cd-secret\n', 'may only contain'],
    ['with a space', 'API_DB_PASSWORD=ab cd-secret\n', 'may only contain'],
    ['equal to the owner', 'API_DB_PASSWORD=owner-secret\n', 'must differ from POSTGRES_PASSWORD'],
  ] as const;

  it.each([
    ['missing', '', 'JWT_SECRET is not set'],
    ['empty', 'JWT_SECRET=\n', 'JWT_SECRET is not set'],
    ['too short', 'JWT_SECRET=short-secret\n', 'at least 32'],
    ['changed by compose', 'JWT_SECRET=short-secret$HOME-0123456789-0123456789\n', 'may only contain'],
    ['the development value', 'JWT_SECRET="local-development-secret-not-for-production"\r\n', 'development value'],
  ])('[C-E2E-VPS] refuses a JWT_SECRET that is %s, before docker is called', async (_, line, message) => {
    const { root, run, calls } = await setup();
    writeFileSync(join(root, '.env'), `POSTGRES_PASSWORD=x\nAPI_DB_PASSWORD=api-Secret_1.~\n${line}DEPLOY_ENV=dev\n`);
    mkdirSync(join(root, '.deploy'), { recursive: true });
    writeFileSync(join(root, '.deploy/env'), 'IMAGE_PREFIX=ghcr.io/o/r\nIMAGE_TAG=bbb\n');
    writeFileSync(join(root, '.deploy/previous'), 'aaa\n');
    for (const result of [run('deploy.sh', ['dev', 'ccc']), run('rollback.sh', [])]) {
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(message);
      expect(result.stderr).toContain('openssl rand -hex 32');
      expect(result.stderr + result.stdout).not.toContain('short-secret');
    }
    expect(calls()).toBe('');
  });

  it.each(badPasswords)('[DR-03] refuses a password that is %s, before docker is called', async (_, line, message) => {
    const { root, run, calls } = await setup();
    writeFileSync(join(root, '.env'), `POSTGRES_PASSWORD="owner-secret"\n${line}${JWT}DEPLOY_ENV=dev\n`);
    mkdirSync(join(root, '.deploy'), { recursive: true });
    writeFileSync(join(root, '.deploy/env'), 'IMAGE_PREFIX=ghcr.io/o/r\nIMAGE_TAG=bbb\n');
    writeFileSync(join(root, '.deploy/previous'), 'aaa\n');
    for (const result of [run('deploy.sh', ['dev', 'ccc']), run('rollback.sh', [])]) {
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain(message);
      expect(result.stderr).toContain('openssl rand -hex 24');
      expect(result.stderr + result.stdout).not.toMatch(/cd-secret|owner-secret/);
    }
    expect(calls()).toBe('');
  });

  it('[DR-03] accepts a .env with Windows line ends', async () => {
    const { root, run } = await setup();
    writeFileSync(join(root, '.env'), `POSTGRES_PASSWORD=x\r\nAPI_DB_PASSWORD=abc123\r\nJWT_SECRET=${'x'.repeat(32)}\r\nDEPLOY_ENV=dev\r\n`);
    const result = run('deploy.sh', ['dev', 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
    expect(read(root, 'calls.log.enable.sql')).toContain("PASSWORD 'abc123';");
  });

  it('[DR-04] never puts the password on a command line or in the output', async () => {
    const { run, calls } = await setup();
    const first = run('deploy.sh', ['dev', 'aaa'], PREFIX);
    run('deploy.sh', ['dev', 'bbb']);
    const back = run('rollback.sh', []);
    expect(back.status, back.stderr).toBe(0);
    expect(calls()).not.toContain('api-Secret_1');
    expect(first.stdout + first.stderr + back.stdout + back.stderr).not.toContain('api-Secret_1');
  });

  it('[DR-11] backs up on a server whose .env has no API_DB_PASSWORD yet', async () => {
    const { root, run } = await setup();
    writeFileSync(join(root, '.env'), 'POSTGRES_PASSWORD=x\nDEPLOY_ENV=dev\n');
    const result = run('backup.sh', []);
    expect(result.status, result.stderr).toBe(0);
  });

  const restoreSteps = (log: string) => log.split('\n').map((l) =>
    /^role (\w+)/.exec(l)?.[1] ?? (l.includes('pg_restore -U app') ? 'restore' : null)).filter(Boolean);

  it.each([
    ['taken with app_api', 'GRANT SELECT,INSERT ON TABLE public.log TO app_api;', ['prepare', 'hold', 'restore', 'prepare']],
    ['taken before app_api', 'CREATE TABLE public.log (id integer);', ['prepare', 'hold', 'restore', 'prepare', 'prepare']],
  ])('[DR-12][DR-13] restores a dump %s with no default rights in the way', async (_, dumpSql, steps) => {
    const { root, run, calls } = await setup();
    writeFileSync(join(root, 'old.dump'), 'PGDMP fake');
    const result = run('db-role.sh', ['restore', 'old.dump'], { DUMP_SQL: dumpSql });
    expect(result.status, result.stderr).toBe(0);
    expect(restoreSteps(calls())).toEqual(steps);
    expect(calls()).toContain('pg_restore -U app -d app --clean --if-exists --single-transaction');
  });

  it('[DR-12] puts the default rights back when the restore fails', async () => {
    const { root, run, calls } = await setup();
    writeFileSync(join(root, 'old.dump'), 'PGDMP fake');
    const result = run('db-role.sh', ['restore', 'old.dump'], { FAIL: 'pg_restore -U app' });
    expect(result.status).not.toBe(0);
    expect(restoreSteps(calls())).toEqual(['prepare', 'hold', 'restore', 'prepare']);
  });

  it('[DR-12] refuses to restore a file that is not there, before anything runs', async () => {
    const { run, calls } = await setup();
    expect(run('db-role.sh', ['restore', 'no.dump']).status).not.toBe(0);
    expect(calls()).toBe('');
  });

  it('[DR-12] does not restore while a deploy holds the lock', async () => {
    const { root, calls } = await setup();
    mkdirSync(join(root, '.deploy'), { recursive: true });
    writeFileSync(join(root, 'old.dump'), 'PGDMP fake');
    const result = spawnSync('bash', ['-c', 'exec 9> .deploy/lock; flock -n 9; bash scripts/db-role.sh restore old.dump; exit $?'], {
      cwd: root, encoding: 'utf8', env: { PATH: `${join(root, '.fakebin')}:${process.env.PATH}`, HOME: root },
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('a deploy is running');
    expect(calls()).toBe('');
  });

  it('[DR-12] says nothing was restored when pg_restore fails', async () => {
    const { root, run } = await setup();
    writeFileSync(join(root, 'old.dump'), 'PGDMP fake');
    expect(run('db-role.sh', ['restore', 'old.dump'], { FAIL: 'pg_restore -U app' }).stderr).toContain('nothing was restored');
  });

  it.each([[[]], [['drop']]])('refuses db-role.sh %j', async (args) => {
    const { run, calls } = await setup();
    expect(run('db-role.sh', args).stderr).toContain('usage:');
    expect(calls()).toBe('');
  });

  it('is idempotent: the same tag again keeps "previous"', async () => {
    const { run, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    run('deploy.sh', ['dev', 'bbb']); // prefix is remembered
    expect(run('deploy.sh', ['dev', 'bbb']).status).toBe(0);
    expect(state('current')).toBe('bbb');
    expect(state('previous')).toBe('aaa');
  });

  it('keeps only BACKUP_KEEP dumps, and a keep-failure leaves a clean directory', async () => {
    const { root, run } = await setup();
    mkdirSync(join(root, 'backups'), { recursive: true });
    for (const n of ['1', '2', '3']) writeFileSync(join(root, 'backups', `2000010${n}T000000Z.dump`), 'old');
    expect(run('backup.sh', []).status).toBe(0);
    const left = execFileSync('ls', [join(root, 'backups')], { encoding: 'utf8' }).trim().split('\n');
    expect(left).toHaveLength(2);
    expect(left.some((f) => f.endsWith('.tmp'))).toBe(false);
  });

  it('discards an unreadable dump and fails the deploy before migrating', async () => {
    const { root, run, calls, state } = await setup();
    const result = run('deploy.sh', ['dev', 'aaa'], { ...PREFIX, FAIL: 'pg_restore' });
    expect(result.status).not.toBe(0);
    expect(calls()).not.toContain('run --rm migrate');
    expect(result.stderr).toContain('BEFORE the database migration');
    expect(state('current')).toBeNull();
    expect(existsSync(join(root, 'backups')) && execFileSync('ls', [join(root, 'backups')], { encoding: 'utf8' }).trim()).toBe('');
  });

  it('after a failed health check says the database was migrated and points to rollback', async () => {
    const { run, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    const result = run('deploy.sh', ['dev', 'bbb'], { FAIL_HEALTH: '1' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('AFTER the database migration');
    expect(result.stderr).toContain('scripts/rollback.sh');
    expect(state('current')).toBe('aaa'); // not advanced
  });

  // The old containers still run at this point, so advice to roll back would be wrong.
  it('says a failing migration left the old release running and points to the runbook', async () => {
    const { run, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    const result = run('deploy.sh', ['dev', 'bbb'], { FAIL: 'run --rm migrate' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('DURING the database migration');
    expect(result.stderr).toContain('"If a migration fails" in docs/runbook-deploy.md');
    expect(result.stderr).not.toContain('rollback.sh');
    expect(state('current')).toBe('aaa');
  });

  // Review finding: a deploy that fails after "up" must roll back to what was running before it, not two releases back.
  it('rolls back a failed deploy to the release that was running before it', async () => {
    const { run, calls, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    run('deploy.sh', ['dev', 'bbb']);
    expect(run('deploy.sh', ['dev', 'ccc'], { FAIL_HEALTH: '1' }).status).not.toBe(0);
    const before = calls().length;
    expect(run('rollback.sh', []).status).toBe(0);
    const added = calls().slice(before);
    expect(added).toContain('[tag=bbb]');
    expect(added).not.toContain('[tag=aaa]');
    expect(state('current')).toBe('bbb');
  });

  it('can roll back a failed second deploy even with no earlier history', async () => {
    const { run, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    expect(run('deploy.sh', ['dev', 'bbb'], { FAIL_HEALTH: '1' }).status).not.toBe(0);
    expect(run('rollback.sh', []).status).toBe(0);
    expect(state('current')).toBe('aaa');
  });

  it('rolls back to the previous tag without touching the data', async () => {
    const { run, calls, state } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    run('deploy.sh', ['dev', 'bbb']);
    const before = calls().length;
    const result = run('rollback.sh', []);
    expect(result.status, result.stderr).toBe(0);
    const added = calls().slice(before);
    expect(added).not.toMatch(/migrate|pg_dump|pg_restore/);
    // The only thing run in the database is the account of the API, so the older image can log in.
    expect(added.split('\n').filter((l) => l.includes(' exec '))).toEqual([
      expect.stringContaining('db psql'), expect.stringContaining('db psql'),
    ]);
    expect(added.indexOf('role prepare')).toBeLessThan(added.indexOf('role enable'));
    expect(added.indexOf('role enable')).toBeLessThan(added.indexOf('up -d --wait --remove-orphans'));
    expect(state('current')).toBe('aaa');
    expect(state('previous')).toBe('bbb');
  });

  it('refuses to roll back with no previous release', async () => {
    const { run } = await setup();
    run('deploy.sh', ['dev', 'aaa'], PREFIX);
    const result = run('rollback.sh', []);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('no previous release');
  });

  it.each([['bad tag!'], ['../x'], ['']])('rejects the image tag %j', async (tag) => {
    const { run, calls } = await setup();
    expect(run('deploy.sh', ['dev', tag], PREFIX).status).not.toBe(0);
    expect(calls()).toBe('');
  });

  it('needs .env and an image prefix', async () => {
    const { root, run } = await setup();
    expect(run('deploy.sh', ['dev', 'aaa']).stderr).toContain('IMAGE_PREFIX');
    execFileSync('rm', [join(root, '.env')]);
    expect(run('deploy.sh', ['dev', 'aaa'], PREFIX).stderr).toContain('missing .env');
  });

  it('refuses to run while another deploy holds the lock', async () => {
    const { root, calls } = await setup();
    mkdirSync(join(root, '.deploy'), { recursive: true });
    // The shell takes the lock on fd 9 and keeps it while the real script runs; the script opens the file again and must fail.
    const result = spawnSync('bash', ['-c', `exec 9> .deploy/lock; flock -n 9; bash scripts/deploy.sh dev aaa; exit $?`], {
      cwd: root, encoding: 'utf8',
      env: { PATH: `${join(root, '.fakebin')}:${process.env.PATH}`, IMAGE_PREFIX: 'ghcr.io/o/r', HOME: root },
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('another deploy is running');
    expect(calls()).not.toContain('migrate');
  });
});

describe('ci-deploy.sh input checks', () => {
  const env = { DEPLOY_HOST: 'h', DEPLOY_USER: 'u', DEPLOY_PATH: '/srv/app', IMAGE_PREFIX: 'ghcr.io/o/r', SSH_PRIVATE_KEY: 'k', SSH_KNOWN_HOSTS: 'h ssh-ed25519 AAAA' };
  const run = async (args: string[], extra: Record<string, string> = {}, drop: string[] = []) => {
    const { root } = await scaffolded();
    const e: Record<string, string> = { PATH: process.env.PATH ?? '', ...env, ...extra };
    for (const k of drop) delete e[k];
    return spawnSync('bash', [join(root, 'scripts/ci-deploy.sh'), ...args], { cwd: root, encoding: 'utf8', env: e });
  };

  it.each([
    [['dev', 'bad tag'], {}, 'invalid image tag'],
    [['Dev;rm', 'aaa'], {}, 'invalid environment'],
    [['dev', 'aaa'], { DEPLOY_PATH: "/srv/a'; rm -rf /; '" }, 'DEPLOY_PATH'],
    [['dev', 'aaa'], { IMAGE_PREFIX: 'GHCR.io/Owner/Repo' }, 'lower case'],
  ] as const)('rejects %j %j', async (args, extra, message) => {
    const result = await run([...args], { ...extra });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(message);
  });

  it('names the missing secret without printing any value', async () => {
    const result = await run(['dev', 'aaa'], {}, ['SSH_KNOWN_HOSTS']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('SSH_KNOWN_HOSTS is not set');
    expect(result.stdout + result.stderr).not.toContain('ssh-ed25519');
  });
});

// Only bash syntax here; shellcheck runs in CI where it is installed.
describe('deploy scripts: syntax', () => {
  it.each(['lib.sh', 'deploy.sh', 'backup.sh', 'rollback.sh', 'ci-deploy.sh'])('%s parses', async (script) => {
    const { root } = await scaffolded();
    expect(spawnSync('bash', ['-n', join(root, 'scripts', script)]).status).toBe(0);
  });
});
