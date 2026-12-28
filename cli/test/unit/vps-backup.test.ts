import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeFiles } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { projectFiles } from '../../src/render/project';
import { type Step } from '../../src/scaffold/plan';
import { runScaffold, type Generate } from '../../src/scaffold/run';
import { tempDir } from './helpers';

// The backup scripts of the vps-compose target, run for real against stand-ins that record what they were asked to do.
// Real age and rclone are checked in ci/deploy-e2e.sh.

const fakeGenerate: Generate = async (step: Step, cwd: string) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'generated', scripts: {} }));
};

const RECIPIENT = 'age1testrecipient';

const STUBS: Record<string, string> = {
  docker: `echo "docker $*" >> "$CALLS"
if [ -n "\${FAIL:-}" ] && [[ "$*" == *"\${FAIL}"* ]]; then exit 1; fi
if [[ "$*" == *"select key from files"* ]]; then [ -z "\${KEYS:-}" ] || printf '%s\\n' $KEYS; exit 0; fi
if [[ "$*" == *"select 1 from files"* ]]; then [ -z "\${FAIL_ROW:-}" ] || exit 1; printf '%s' "\${ROW:-}"; exit 0; fi
if [[ "$*" == *" cp api:/"* ]]; then echo content > "\${!#}"; exit 0; fi
if [[ "$*" == *pg_dump* ]]; then echo "PGDMP fake"; fi
if [[ "$*" == *psql* ]]; then cat > /dev/null; fi
exit 0`,
  // age -r <recipient> [-o <file>] [<input>]
  age: `recipient=; out=; input=
while [ $# -gt 0 ]; do
  case $1 in -r) recipient=$2; shift ;; -o) out=$2; shift ;; --) ;; *) input=$1 ;; esac
  shift
done
[[ $recipient == age1test* ]] || { echo "age: bad recipient $recipient" >&2; exit 1; }
if [ -z "$out" ]; then cat > /dev/null; exit 0; fi
echo "age -r $recipient -o $out $input" >> "$CALLS"
{ echo "ENCRYPTED"; cat "$input"; } > "$out"
[ -z "\${FAIL_AGE:-}" ]`,
  rsync: `echo "rsync $*" >> "$CALLS"
[ -z "\${FAIL_COPY:-}" ]`,
  rclone: `echo "rclone $*" >> "$CALLS"
[ -z "\${FAIL_COPY:-}" ]`,
  curl: `echo "curl $*" >> "$CALLS"
[ -z "\${FAIL_PING:-}" ]`,
  crontab: `case $1 in
  -l) if [ -n "\${FAIL_CRONTAB:-}" ]; then echo "crontab: permission denied" >&2; exit 1; fi
      [ -f "$CRONTAB" ] || { echo "no crontab for deploy" >&2; exit 1; }
      cat "$CRONTAB" ;;
  -) cat > "$CRONTAB" ;;
esac`,
};

const setup = async (envLines: string[] = [], options: { dir?: string; without?: string[]; storage?: boolean } = {}) => {
  const root = join(tempDir(), options.dir ?? 'app');
  mkdirSync(root, { recursive: true });
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
  if (options.storage) manifest.data.storage = 'local-volume';
  writeFiles(root, projectFiles(manifest));
  await runScaffold(root, manifest, fakeGenerate);
  const bin = join(root, '.fakebin');
  mkdirSync(bin);
  for (const [name, body] of Object.entries(STUBS)) {
    if (!options.without?.includes(name)) writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }
  const calls = join(root, 'calls.log');
  const crontab = join(root, 'crontab.txt');
  const env = (lines: string[]) => writeFileSync(join(root, '.env'), [
    'POSTGRES_PASSWORD=x', 'API_DB_PASSWORD=api-secret', `JWT_SECRET=${'x'.repeat(32)}`, 'DEPLOY_ENV=dev', ...lines, '',
  ].join('\n'));
  env(envLines);
  const environment = (extra: Record<string, string> = {}) =>
    ({ PATH: `${bin}:${process.env.PATH}`, HOME: root, CALLS: calls, CRONTAB: crontab, ...extra });
  const run = (script: string, args: string[] = [], extra: Record<string, string> = {}) =>
    spawnSync('bash', [join(root, 'scripts', script), ...args], { cwd: root, encoding: 'utf8', env: environment(extra) });
  const log = () => (existsSync(calls) ? readFileSync(calls, 'utf8') : '');
  const backups = () => (existsSync(join(root, 'backups')) ? readdirSync(join(root, 'backups')).sort() : []);
  // A dump made `daysAgo` days ago.
  const seed = (name: string, daysAgo: number) => {
    mkdirSync(join(root, 'backups'), { recursive: true });
    const path = join(root, 'backups', name);
    writeFileSync(path, 'PGDMP old', { mode: 0o644 });
    chmodSync(path, 0o644);
    const at = new Date(Date.now() - daysAgo * 86_400_000);
    utimesSync(path, at, at);
  };
  const state = (name: string) => {
    const path = join(root, '.deploy', name);
    return existsSync(path) ? readFileSync(path, 'utf8').trim() : null;
  };
  return { root, bin, run, env, environment, log, backups, seed, state, crontab };
};

// Only what backup.sh needs until it looks for age.
const toolsWithoutAge = () => {
  const dir = tempDir();
  for (const tool of ['bash', 'env', 'sed', 'tail', 'tr', 'dirname', 'mkdir']) {
    const found = spawnSync('bash', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();
    symlinkSync(found, join(dir, tool));
  }
  return dir;
};

const mode = (path: string) => statSync(path).mode & 0o777;
const newDump = (names: string[]) => names.find((n) => !n.startsWith('old-') && n.endsWith('.dump'))!;

describe('vps backup: the copy off the server', () => {
  it('[BK-03] without the new settings copies the dump as before and says it is not encrypted', async () => {
    const { run, log, backups } = await setup(['BACKUP_REMOTE=user@host:/srv/backups/']);
    const result = run('backup.sh');
    expect(result.status, result.stderr).toBe(0);
    expect(log()).toContain(`rsync -a -- backups/${newDump(backups())} user@host:/srv/backups/`);
    expect(log()).not.toContain('age ');
    expect(result.stderr).toContain('NOT encrypted');
  });

  it('[BK-03] copies and warns nothing when there is no remote', async () => {
    const { run, log } = await setup();
    const result = run('backup.sh');
    expect(result.status, result.stderr).toBe(0);
    expect(log()).not.toMatch(/rsync|rclone|curl/);
    expect(result.stderr).toBe('');
  });

  it('[BK-01] sends only the encrypted file and keeps the plain dump on the server', async () => {
    const { run, log, backups } = await setup(['BACKUP_REMOTE=user@host:/srv/backups/', `BACKUP_AGE_RECIPIENT="${RECIPIENT}"`]);
    const result = run('backup.sh');
    expect(result.status, result.stderr).toBe(0);
    const dump = newDump(backups());
    expect(log()).toContain(`rsync -a -- backups/${dump}.age user@host:/srv/backups/`);
    expect(log()).not.toContain(`rsync -a -- backups/${dump} `);
    expect(backups()).toEqual([dump]);
    expect(result.stderr).not.toContain('NOT encrypted');
  });

  it.each([
    ['age is not installed', RECIPIENT, ['age'], 'age is not installed'],
    ['the key is not accepted', 'age1broken', [], 'not a public key'],
    ['the secret key was put in .env', 'AGE-SECRET-KEY-1QQQQ', [], 'secret key'],
  ])('[BK-02] stops before the dump when %s', async (_, recipient, without, message) => {
    const { run, log, backups } = await setup(
      ['BACKUP_REMOTE=user@host:/srv/backups/', `BACKUP_AGE_RECIPIENT=${recipient}`], { without });
    // A PATH of its own for the missing age: this machine may have the real one.
    const result = run('backup.sh', [], without.length > 0 ? { PATH: toolsWithoutAge() } : {});
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(message);
    expect(result.stderr + result.stdout).not.toContain('SECRET-KEY-1QQQQ');
    expect(log()).not.toMatch(/pg_dump|rsync|rclone/);
    expect(backups()).toEqual([]);
  });

  it.each([
    ['rclone:r2:my-bucket/app', 'r2:my-bucket/app/'],
    ['rclone:r2:my-bucket/app/', 'r2:my-bucket/app/'],
    ['rclone:drive:', 'drive:'],
    ['rclone:/mnt/offsite', '/mnt/offsite/'],
  ])('[BK-06] copies to %s with rclone', async (remote, target) => {
    const { run, log, backups } = await setup([`BACKUP_REMOTE=${remote}`, `BACKUP_AGE_RECIPIENT=${RECIPIENT}`]);
    const result = run('backup.sh');
    expect(result.status, result.stderr).toBe(0);
    const dump = newDump(backups());
    expect(log()).toContain(`rclone copyto -- backups/${dump}.age ${target}${dump}.age`);
    expect(log()).not.toContain('rsync');
  });

  it.each(['rclone:my-bucket/app', 'rclone:', 'rclone:backups'])(
    '[BK-06] refuses %s, which would be a directory on this server', async (remote) => {
      const { run, log, backups } = await setup([`BACKUP_REMOTE=${remote}`]);
      const result = run('backup.sh', ['daily']);
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('BACKUP_REMOTE');
      expect(log()).not.toMatch(/pg_dump|rclone/);
      expect(backups()).toEqual([]);
    });

  it.each([
    ['"rclone:r2:b/app"', 'rclone copyto', 'r2:b/app/'],
    ["'user@host:/srv/my backups/'", 'rsync -a', 'user@host:/srv/my backups/'],
  ])('[BK-06] takes BACKUP_REMOTE=%s written with quotes', async (value, command, target) => {
    const { run, log } = await setup([`BACKUP_REMOTE=${value}`]);
    const result = run('backup.sh');
    expect(result.status, result.stderr).toBe(0);
    expect(log()).toContain(command);
    expect(log()).toContain(target);
    expect(log()).not.toMatch(/["']/);
  });

  it('[BK-10] a failing copy is a failure: the dump stays, nothing is recorded or pinged', async () => {
    const { run, log, backups, state } = await setup([
      'BACKUP_REMOTE=user@host:/srv/backups/', `BACKUP_AGE_RECIPIENT=${RECIPIENT}`, 'BACKUP_PING_URL=https://ping.test/abc']);
    const result = run('backup.sh', ['daily'], { FAIL_COPY: '1' });
    expect(result.status).not.toBe(0);
    expect(backups()).toHaveLength(1);
    expect(backups()[0]).toMatch(/\.daily\.dump$/);
    expect(state('last-daily')).toBeNull();
    expect(log()).not.toContain('curl');
  });

  it.each([
    ['the dump fails', { FAIL: 'pg_dump' }],
    ['the dump cannot be read', { FAIL: 'pg_restore --list' }],
    ['the encryption fails', { FAIL_AGE: '1' }],
  ])('[BK-12] leaves no temporary file when %s', async (name, failure) => {
    const { run, backups, log } = await setup(['BACKUP_REMOTE=user@host:/srv/backups/', `BACKUP_AGE_RECIPIENT=${RECIPIENT}`]);
    expect(run('backup.sh', [], failure).status).not.toBe(0);
    expect(backups().filter((n) => !n.endsWith('.dump'))).toEqual([]);
    if (name !== 'the encryption fails') expect(backups()).toEqual([]);
    expect(log()).not.toContain('rsync');
  });
});

describe('vps backup: retention and permissions', () => {
  const daily = (n: number) => Array.from({ length: n }, (_, i) => `old-${i + 1}.daily.dump`);
  const manual = (n: number) => Array.from({ length: n }, (_, i) => `old-${i + 1}.dump`);

  it('[BK-04] deploy and manual dumps never remove daily ones', async () => {
    const { run, backups, seed } = await setup(['BACKUP_KEEP=2', 'BACKUP_KEEP_DAILY=3']);
    daily(3).forEach((n) => seed(n, 30));
    manual(3).forEach((n, i) => seed(n, i + 1));
    expect(run('backup.sh').status).toBe(0);
    expect(backups().filter((n) => n.endsWith('.daily.dump'))).toEqual(daily(3));
    expect(backups().filter((n) => !n.endsWith('.daily.dump'))).toHaveLength(2);
    expect(backups()).toContain('old-1.dump');
  });

  it('[BK-04] daily dumps never remove deploy ones, and keep BACKUP_KEEP_DAILY of their own', async () => {
    const { run, backups, seed } = await setup(['BACKUP_KEEP=2', 'BACKUP_KEEP_DAILY=3']);
    daily(4).forEach((n, i) => seed(n, i + 1));
    manual(5).forEach((n) => seed(n, 30));
    const result = run('backup.sh', ['daily']);
    expect(result.status, result.stderr).toBe(0);
    expect(backups().filter((n) => !n.endsWith('.daily.dump'))).toEqual(manual(5));
    const kept = backups().filter((n) => n.endsWith('.daily.dump'));
    expect(kept).toHaveLength(3);
    expect(kept).toEqual(expect.arrayContaining(['old-1.daily.dump', 'old-2.daily.dump']));
  });

  it('[BK-04] keeps 14 daily dumps when BACKUP_KEEP_DAILY is not set', async () => {
    const { run, backups, seed } = await setup();
    daily(20).forEach((n, i) => seed(n, i + 1));
    expect(run('backup.sh', ['daily']).status).toBe(0);
    expect(backups()).toHaveLength(14);
  });

  it.each(['0', 'abc', '-1'])('[BK-04] refuses BACKUP_KEEP_DAILY=%s before anything is removed', async (value) => {
    const { run, backups, seed } = await setup([`BACKUP_KEEP_DAILY=${value}`]);
    seed('old-1.daily.dump', 1);
    const result = run('backup.sh', ['daily']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('BACKUP_KEEP_DAILY');
    expect(backups()).toEqual(['old-1.daily.dump']);
  });

  it('[BK-05] makes dumps readable by their owner only, and tightens the ones already there', async () => {
    const { root, run, backups, seed } = await setup();
    seed('old-1.dump', 1);
    mkdirSync(join(root, 'backups'), { recursive: true });
    chmodSync(join(root, 'backups'), 0o755);
    expect(run('backup.sh').status).toBe(0);
    expect(mode(join(root, 'backups'))).toBe(0o700);
    expect(backups().map((n) => mode(join(root, 'backups', n)))).toEqual([0o600, 0o600]);
  });

  it('rejects an argument it does not know', async () => {
    const { run, log } = await setup();
    const result = run('backup.sh', ['weekly']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('usage:');
    expect(log()).toBe('');
  });
});

describe('vps backup: the daily run', () => {
  it('records when it finished and calls the ping URL', async () => {
    const { run, log, state } = await setup(['BACKUP_PING_URL=https://ping.test/abc?x=1&y=2']);
    const before = Math.floor(Date.now() / 1000);
    const result = run('backup.sh', ['daily']);
    expect(result.status, result.stderr).toBe(0);
    expect(Number(state('last-daily'))).toBeGreaterThanOrEqual(before);
    expect(log()).toContain('https://ping.test/abc?x=1&y=2');
  });

  it('does not count a deploy or manual backup as the daily one', async () => {
    const { run, log, state } = await setup(['BACKUP_PING_URL=https://ping.test/abc']);
    expect(run('backup.sh').status).toBe(0);
    expect(state('last-daily')).toBeNull();
    expect(log()).not.toContain('curl');
  });

  it('keeps the backup when only the ping fails', async () => {
    const { run, state } = await setup(['BACKUP_PING_URL=https://ping.test/abc']);
    const result = run('backup.sh', ['daily'], { FAIL_PING: '1' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toContain('BACKUP_PING_URL');
    expect(state('last-daily')).not.toBeNull();
  });

  it('[BK-09] does not keep a rollback or a restore waiting while the copy is slow', async () => {
    const { root, bin, environment, log, run } = await setup(['BACKUP_REMOTE=user@host:/srv/backups/']);
    writeFileSync(join(bin, 'rsync'), '#!/usr/bin/env bash\necho "rsync $*" >> "$CALLS"\nexec sleep 30\n', { mode: 0o755 });
    const child = spawn('bash', [join(root, 'scripts/backup.sh'), 'daily'], { cwd: root, env: environment(), detached: true });
    try {
      while (!log().includes('rsync')) await new Promise((resolve) => setTimeout(resolve, 100));
      expect(spawnSync('flock', ['-n', join(root, '.deploy/lock'), 'true']).status).toBe(0);
      writeFileSync(join(root, 'old.dump'), 'PGDMP fake');
      expect(run('db-role.sh', ['restore', 'old.dump']).stderr).not.toContain('is running');
    } finally {
      process.kill(-child.pid!, 'SIGKILL');
    }
  });

  const holdLock = async (root: string) => {
    mkdirSync(join(root, '.deploy'), { recursive: true });
    const holder = spawn('flock', [join(root, '.deploy/lock'), 'bash', '-c', 'echo ready; exec sleep 30'], { detached: true });
    await new Promise((resolve) => holder.stdout.once('data', resolve));
    return () => process.kill(-holder.pid!, 'SIGKILL');
  };

  it('[BK-09] fails clearly when a deploy keeps the lock too long', async () => {
    const { root, run, log } = await setup();
    const release = await holdLock(root);
    try {
      const result = run('backup.sh', ['daily'], { BACKUP_LOCK_WAIT: '1' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('no daily backup was made');
      expect(log()).not.toContain('pg_dump');
    } finally {
      release();
    }
  });

  it('[BK-09] waits for the lock and then runs', async () => {
    const { root, environment, log } = await setup();
    const release = await holdLock(root);
    const child = spawn('bash', [join(root, 'scripts/backup.sh'), 'daily'], { cwd: root, env: environment() });
    const done = new Promise<number | null>((resolve) => child.on('close', resolve));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(log()).not.toContain('pg_dump');
    release();
    expect(await done).toBe(0);
    expect(log()).toContain('pg_dump');
  });
});

describe('vps backup: the warning of deploy.sh', () => {
  const PREFIX = { IMAGE_PREFIX: 'ghcr.io/o/r' };
  const hoursAgo = (root: string, hours: number) => {
    mkdirSync(join(root, '.deploy'), { recursive: true });
    writeFileSync(join(root, '.deploy/last-daily'), `${Math.floor(Date.now() / 1000) - hours * 3600}\n`);
  };

  it.each([
    ['dev', null, ''],
    ['prod', null, 'no daily backup has ever finished'],
    ['staging', 'garbage', 'no daily backup has ever finished'],
    ['prod', 2, ''],
    ['dev', 30, 'last daily backup finished 30 hours ago'],
    ['prod', 30, 'last daily backup finished 30 hours ago'],
  ])('[BK-11] on %s with a last daily run of %s', async (environment, last, warning) => {
    const { root, run, env } = await setup();
    env([`DEPLOY_ENV=${environment}`]);
    if (typeof last === 'number') hoursAgo(root, last);
    if (typeof last === 'string') {
      mkdirSync(join(root, '.deploy'), { recursive: true });
      writeFileSync(join(root, '.deploy/last-daily'), last);
    }
    const result = run('deploy.sh', [environment, 'aaa'], PREFIX);
    expect(result.status, result.stderr).toBe(0);
    if (warning) expect(result.stderr).toContain(warning);
    else expect(result.stderr).not.toMatch(/daily backup/);
  });
});

describe('vps backup: backup-cron.sh', () => {
  const lines = (path: string) => readFileSync(path, 'utf8').split('\n').filter(Boolean);
  const jobs = (path: string) => lines(path).filter((l) => !l.startsWith('#'));

  it('[BK-07] installs one line however often it runs, and leaves other lines alone', async () => {
    const { root, run, crontab } = await setup();
    writeFileSync(crontab, '# mine\n5 4 * * * /bin/true\n');
    expect(run('backup-cron.sh', ['install']).status).toBe(0);
    expect(run('backup-cron.sh', ['install', '23:05']).status).toBe(0);
    expect(jobs(crontab)).toEqual([
      '5 4 * * * /bin/true',
      `05 23 * * * bash '${root}/scripts/backup.sh' daily > '${root}/.deploy/backup.log' 2>&1`,
    ]);
    expect(lines(crontab)).toContain('# mine');
  });

  it('[BK-07] installs at 02:30 into an empty crontab, and remove takes only its own lines', async () => {
    const { run, crontab } = await setup();
    expect(run('backup-cron.sh', ['install']).status).toBe(0);
    expect(jobs(crontab)[0]).toMatch(/^30 02 \* \* \* bash /);
    writeFileSync(crontab, `${readFileSync(crontab, 'utf8')}5 4 * * * /bin/true\n`);
    expect(run('backup-cron.sh', ['remove']).status).toBe(0);
    expect(lines(crontab)).toEqual(['5 4 * * * /bin/true']);
    expect(run('backup-cron.sh', ['remove']).stdout).toContain('not installed');
  });

  it('[BK-07] never writes a crontab it could not read', async () => {
    const { run, crontab } = await setup();
    writeFileSync(crontab, '5 4 * * * /bin/true\n');
    for (const action of ['install', 'remove', 'status']) {
      const result = run('backup-cron.sh', [action], { FAIL_CRONTAB: '1' });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('cannot read the crontab');
    }
    expect(readFileSync(crontab, 'utf8')).toBe('5 4 * * * /bin/true\n');
  });

  it('[BK-07] refuses to touch a block whose end marker was deleted', async () => {
    const { run, crontab } = await setup();
    expect(run('backup-cron.sh', ['install']).status).toBe(0);
    const broken = `${readFileSync(crontab, 'utf8').split('\n').filter((l) => !l.startsWith('# <<<')).join('\n')}5 4 * * * /bin/true\n`;
    writeFileSync(crontab, broken);
    for (const action of ['install', 'remove']) expect(run('backup-cron.sh', [action]).status).not.toBe(0);
    expect(readFileSync(crontab, 'utf8')).toBe(broken);
  });

  it('[BK-07] shows the line and the last run', async () => {
    const { run } = await setup();
    expect(run('backup-cron.sh', ['status']).stdout).toContain('not installed');
    run('backup-cron.sh', ['install']);
    run('backup.sh', ['daily']);
    const result = run('backup-cron.sh', ['status']);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('scripts/backup.sh');
    expect(result.stdout).toContain('0 hours ago');
  });

  it.each([['install', '24:00'], ['install', '2:5'], ['install', '* *'], ['enable', '']])(
    '[BK-07] rejects %s %s without writing', async (action, time) => {
      const { run, crontab } = await setup();
      const result = run('backup-cron.sh', time ? [action, time] : [action]);
      expect(result.status).not.toBe(0);
      expect(existsSync(crontab)).toBe(false);
    });

  it('[BK-08] the installed line works with the bare PATH of cron, from a directory with a space', async () => {
    const { root, bin, run, crontab, log, state, environment } = await setup([], { dir: 'my app' });
    expect(run('backup-cron.sh', ['install']).status).toBe(0);
    const command = jobs(crontab)[0]!.split(' ').slice(5).join(' ');
    const result = spawnSync('/bin/sh', ['-c', command], {
      cwd: '/', encoding: 'utf8', env: { ...environment(), PATH: `${bin}:/usr/bin:/bin` },
    });
    expect(result.status, readFileSync(join(root, '.deploy/backup.log'), 'utf8')).toBe(0);
    expect(log()).toContain('pg_dump');
    expect(state('last-daily')).not.toBeNull();
  });

  it('[BK-08] refuses a directory cron cannot run', async () => {
    const { run, crontab } = await setup([], { dir: "it's 100%" });
    const result = run('backup-cron.sh', ['install']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('cron');
    expect(existsSync(crontab)).toBe(false);
  });
});

describe('vps backup: the uploaded files', () => {
  const [one, two] = ['00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002'];
  const KEYS = `${one} ${two}`;
  const settings = ['BACKUP_REMOTE=rclone:store:bucket/app', `BACKUP_AGE_RECIPIENT=${RECIPIENT}`];
  const copies = (log: string) => log.split('\n').filter((line) => line.startsWith('rclone ') && line.includes('/files/'));

  it('[ST-11] copies each file once, encrypted, after the dump of the daily run', async () => {
    const { run, log, state } = await setup(settings, { storage: true });
    const first = run('backup.sh', ['daily'], { KEYS });
    expect(first.stderr).toBe('');
    expect(first.stdout).toContain('files: 2 copied, 0 failed');
    expect(copies(log())).toEqual([
      expect.stringMatching(new RegExp(`files/${one}\\.age store:bucket/app/files/${one}\\.age$`)),
      expect.stringContaining(`files/${two}.age`),
    ]);
    expect(run('backup.sh', ['daily'], { KEYS }).stdout).toContain('files: 0 copied, 0 failed');
    expect(copies(log())).toHaveLength(2);
    expect(state('files-copied')).toContain(two);
  });

  it('[ST-11] copies again for another key', async () => {
    const { run, env } = await setup(settings, { storage: true });
    run('backup-files.sh', [], { KEYS });
    env([settings[0]!, 'BACKUP_AGE_RECIPIENT=age1testother']);
    expect(run('backup-files.sh', [], { KEYS }).stdout).toContain('2 copied');
  });

  it('[ST-11] fails, and holds the ping back, when the copy does not arrive', async () => {
    const { run, state } = await setup([...settings, 'BACKUP_PING_URL=https://ping.example'], { storage: true });
    const result = run('backup-files.sh', [], { KEYS, FAIL_COPY: '1' });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('0 copied, 2 failed');
    expect(state('files-copied')).not.toContain(one);
  });

  it('[ST-11] keeps the ping back when only the files fail, after a good dump', async () => {
    const { run, log, state } = await setup([...settings, 'BACKUP_PING_URL=https://ping.example'], { storage: true });
    const result = run('backup.sh', ['daily'], { KEYS: one, FAIL: ' cp api:', ROW: '1' });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('backup: backups/');
    expect(state('last-daily')).toBeNull();
    expect(log()).not.toContain('curl ');
  });

  it('[ST-11] does not take a database that stops answering for a deleted file', async () => {
    const { run } = await setup(settings, { storage: true });
    const result = run('backup-files.sh', [], { KEYS: one, FAIL: ' cp api:', FAIL_ROW: '1' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('cannot ask the database');
  });

  it('[ST-11] counts a file it cannot read, unless it was deleted meanwhile', async () => {
    const { run } = await setup(settings, { storage: true });
    const failing = { KEYS: one, FAIL: ' cp api:' };
    expect(run('backup-files.sh', [], failing).stdout).toContain('0 copied, 0 failed');
    const result = run('backup-files.sh', [], { ...failing, ROW: '1' });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`cannot read the file ${one}`);
  });

  it('leaves a deploy dump alone and warns without a remote', async () => {
    const { run, log } = await setup([], { storage: true });
    expect(run('backup.sh', [], { KEYS }).status).toBe(0);
    expect(log()).not.toContain('from files');
    const daily = run('backup.sh', ['daily'], { KEYS });
    expect(daily.status).toBe(0);
    expect(daily.stderr).toContain('NOT backed up');
  });

  it('sends with rsync into files/ without encryption, and says so', async () => {
    const { run, log } = await setup(['BACKUP_REMOTE=user@host:/srv/app/'], { storage: true });
    const result = run('backup-files.sh', [], { KEYS: one });
    expect(result.stderr).toContain('NOT encrypted');
    expect(log()).toMatch(/rsync -a -- \.deploy\/files\.\w+\/files user@host:\/srv\/app\//);
  });

  it('[ST-10] restores the files named like the service names them', async () => {
    const { root, run, log } = await setup([], { storage: true });
    const from = join(root, 'decrypted');
    mkdirSync(from);
    writeFileSync(join(from, one), 'x', { mode: 0o600 });
    writeFileSync(join(from, 'notes.txt'), 'x');
    expect(run('restore-files.sh', ['decrypted']).stdout).toContain('restored 1 files');
    expect(log()).toContain(`cp ${join(from, one)} api:/data/files/${one}`);
    expect(mode(join(from, one))).toBe(0o644);
    expect(run('restore-files.sh', ['nowhere']).status).not.toBe(0);
    writeFileSync(join(from, `${two}.age`), 'x');
    expect(run('restore-files.sh', ['decrypted']).stderr).toContain('still holds encrypted files');
    mkdirSync(join(root, 'empty'));
    expect(run('restore-files.sh', ['empty']).stderr).toContain('no file to restore');
  });

  it('[ST-14] is not there without storage', async () => {
    const { root } = await setup();
    expect(existsSync(join(root, 'scripts', 'backup-files.sh'))).toBe(false);
    expect(readFileSync(join(root, 'scripts', 'backup.sh'), 'utf8')).not.toContain('backup-files');
  });
});
