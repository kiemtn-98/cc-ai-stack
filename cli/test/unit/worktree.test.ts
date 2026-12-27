import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { worktree, type Docker, type WorktreeOptions } from '../../src/commands/worktree';
import { slotEnv } from '../../src/worktree/env';
import { readSlots } from '../../src/worktree/slots';
import { tempDir } from './helpers';

const EXAMPLE = `# Local development
DATABASE_URL=postgresql://app:app@localhost:5432/app
DATABASE_URL_TEST=postgresql://app:app@localhost:5433/app_test
CORS_ORIGINS=http://localhost:8081

# Host ports
DB_PORT=5432
DB_TEST_PORT=5433
API_PORT=3001
WEB_PORT=3000
`;

let base: string;
let root: string;
let output: string[];
let calls: { cwd: string; args: string[] }[];
let dockerFails: boolean;
let running: string[];
let volumes: string[];

const docker: Docker = async (cwd, args) => {
  calls.push({ cwd, args });
  if (dockerFails) return { ok: false, stdout: '', stderr: 'no daemon' };
  if (args[0] === 'volume') return { ok: true, stdout: volumes.join('\n'), stderr: '' };
  const stdout = args.includes('ls') ? JSON.stringify(running.map((Name) => ({ Name, Status: 'running(2)' }))) : '';
  return { ok: true, stdout, stderr: '' };
};

const sh = (cwd: string, ...args: string[]) => execa('git', args, { cwd });

const run = (action: string, name?: string, options: Partial<WorktreeOptions> = {}) =>
  worktree({ action, name, dir: root, lang: 'en', yes: true, ...options }, docker);

const at = (name: string) => join(base, 'my-app.wt', name);
/** The compose project of a slot: the directory of the repository is part of it, not only its name. */
const projectOf = (slot: number) => `my-app-${createHash('sha1').update(root).digest('hex').slice(0, 6)}-s${slot}`;
const envOf = (dir: string) => readFileSync(join(dir, '.env'), 'utf8');
/** The value the tools that read the file get: the only line of the name that is not a comment. */
const value = (dir: string, key: string): string[] =>
  envOf(dir).split('\n').filter((line) => line.startsWith(`${key}=`)).map((line) => line.slice(key.length + 1));

beforeEach(async () => {
  base = realpathSync(tempDir());
  root = join(base, 'my-app');
  mkdirSync(root);
  writeFileSync(join(root, '.env.example'), EXAMPLE);
  writeFileSync(join(root, '.gitignore'), '.env\n.claude/worktrees/\n');
  await sh(root, 'init', '-q', '-b', 'main');
  await sh(root, 'config', 'user.email', 'test@example.test');
  await sh(root, 'config', 'user.name', 'Test');
  await sh(root, 'add', '.');
  await sh(root, 'commit', '-q', '-m', 'init');
  output = [];
  calls = [];
  dockerFails = false;
  running = [];
  volumes = [];
  vi.spyOn(console, 'log').mockImplementation((text: string) => void output.push(text));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(base, { recursive: true, force: true });
});

describe('worktree new', () => {
  it('[C-WT-01] gives three worktrees the slots 1, 2 and 3, with their own ports and branches', async () => {
    for (const name of ['a', 'b', 'c']) expect(await run('new', name)).toBe(0);

    expect((await readSlots(root)).map((s) => [s.slot, basename(s.path)])).toEqual([[1, 'a'], [2, 'b'], [3, 'c']]);
    expect(value(at('b'), 'CC_SLOT')).toEqual(['2']);
    expect(value(at('b'), 'DB_PORT')).toEqual(['5452']);
    expect(value(at('b'), 'DB_TEST_PORT')).toEqual(['5453']);
    expect(value(at('b'), 'API_PORT')).toEqual(['3021']);
    expect(value(at('b'), 'PORT')).toEqual(['3021']);
    expect(value(at('b'), 'WEB_PORT')).toEqual(['3020']);
    expect(value(at('b'), 'METRO_PORT')).toEqual(['8101']);
    expect(value(at('b'), 'COMPOSE_PROJECT_NAME')).toEqual([projectOf(2)]);
    expect(value(at('b'), 'DATABASE_URL')).toEqual(['postgresql://app:app@localhost:5452/app']);
    expect(value(at('b'), 'DATABASE_URL_TEST')).toEqual(['postgresql://app:app@localhost:5453/app_test']);
    expect(value(at('b'), 'CORS_ORIGINS')).toEqual(['http://localhost:8101']);
    expect(String((await sh(at('b'), 'branch', '--show-current')).stdout)).toBe('feat/b');
    expect(output.join('\n')).toContain('\n  pnpm db:up\n');
  });

  it('[C-WT-01] takes another branch name and another starting point', async () => {
    await sh(root, 'branch', 'develop');
    writeFileSync(join(root, 'later.txt'), 'x');
    await sh(root, 'add', '.');
    await sh(root, 'commit', '-q', '-m', 'later');

    await run('new', 'fix-1', { branch: 'fix/one', from: 'develop' });

    expect(String((await sh(at('fix-1'), 'branch', '--show-current')).stdout)).toBe('fix/one');
    expect(existsSync(join(at('fix-1'), 'later.txt'))).toBe(false);
  });

  it('[C-WT-01] starts from the .env of the main directory, and puts worktrees next to it from anywhere', async () => {
    writeFileSync(join(root, '.env'), `${EXAMPLE}JWT_SECRET=local-only\n`);
    await run('new', 'a');
    await run('new', 'b', { dir: at('a') });

    expect(value(at('b'), 'JWT_SECRET')).toEqual(['local-only']);
    expect(value(at('b'), 'API_PORT')).toEqual(['3021']);
  });

  it('[C-WT-01] warns when the project cannot move its dev servers yet', async () => {
    await run('new', 'a');
    expect(output.join('\n')).toContain('add slots');
  });

  it('[C-WT-02] gives the slot of a worktree deleted by hand to the next one', async () => {
    await run('new', 'a');
    await run('new', 'b');
    rmSync(at('a'), { recursive: true, force: true });

    await run('new', 'c');

    expect((await readSlots(root)).map((s) => [s.slot, basename(s.path)])).toEqual([[1, 'c'], [2, 'b']]);
  });

  it('[C-WT-02] skips a slot whose database volume is still there, and says how to delete it', async () => {
    volumes = [`${projectOf(1)}_db-data`];

    await run('new', 'a');

    expect((await readSlots(root))[0]!.slot).toBe(2);
    expect(output.join('\n')).toContain(`docker volume rm ${projectOf(1)}_db-data`);
  });

  it('[C-WT-01] warns about the new worktree, not the main directory, when it cannot read the slot', async () => {
    mkdirSync(join(root, '.claude-stack'));
    writeFileSync(join(root, '.claude-stack/managed.json'), JSON.stringify({ schemaVersion: 1, files: {}, modules: ['slots'] }));

    // Not committed: the worktree does not have it.
    await run('new', 'a');

    expect(output.join('\n')).toContain('add slots');
  });

  it('[C-WT-03] refuses a tenth worktree and creates nothing', async () => {
    for (let n = 1; n <= 9; n++) await run('new', `w${n}`);
    await expect(run('new', 'w10')).rejects.toThrow(/9 slots/);
    expect(existsSync(at('w10'))).toBe(false);
  });

  it.each(['', '../up', 'a/b', 'a b', '-x', 'a..b', 'x;rm', 'é', 'a'.repeat(51), 'end.', 'x.lock'])(
    '[C-WT-11] refuses the name %j',
    async (name) => {
      await expect(run('new', name)).rejects.toThrow();
      expect(existsSync(join(base, 'my-app.wt'))).toBe(false);
    },
  );

  it('[C-WT-01] takes no slot when git refuses the worktree', async () => {
    await sh(root, 'branch', 'feat/a');
    await expect(run('new', 'a')).rejects.toThrow(/feat\/a/);
    expect(await readSlots(root)).toEqual([]);
  });

  it('[C-WT-06] refuses a project whose .env would be committed', async () => {
    writeFileSync(join(root, '.gitignore'), '.claude/worktrees/\n');
    await sh(root, 'commit', '-qam', 'no ignore');
    await expect(run('new', 'a')).rejects.toThrow(/\.env/);
    expect(existsSync(at('a'))).toBe(false);
  });

  it('[C-WT-06] does not write through a .env that is a symlink', async () => {
    writeFileSync(join(base, 'elsewhere'), 'KEEP=1\n');
    await run('new', 'a');
    rmSync(join(at('a'), '.env'));
    symlinkSync(join(base, 'elsewhere'), join(at('a'), '.env'));

    await expect(run('adopt', undefined, { dir: at('a') })).rejects.toThrow(/symlink/);
    expect(readFileSync(join(base, 'elsewhere'), 'utf8')).toBe('KEEP=1\n');
  });
});

describe('worktree adopt', () => {
  const claude = () => join(root, '.claude/worktrees/x');

  it('[C-WT-05] gives a slot to a worktree another tool made', async () => {
    await sh(root, 'worktree', 'add', '-q', claude(), '-b', 'x');

    expect(await run('adopt', undefined, { dir: claude() })).toBe(0);

    expect(value(claude(), 'CC_SLOT')).toEqual(['1']);
    expect((await readSlots(root))[0]).toMatchObject({ slot: 1, branch: 'x', path: claude() });
  });

  it('[C-WT-06] keeps the other lines, and a second run keeps the slot and adds nothing', async () => {
    await sh(root, 'worktree', 'add', '-q', claude(), '-b', 'x');
    writeFileSync(join(claude(), '.env'), '# mine\nTOKEN=abc\nAPI_PORT=9999\n');

    await run('adopt', undefined, { dir: claude() });
    const first = envOf(claude());
    await run('adopt', undefined, { dir: claude() });

    expect(envOf(claude())).toBe(first);
    expect(first).toContain('# mine\nTOKEN=abc\n');
    expect(value(claude(), 'API_PORT')).toEqual(['3011']);
    expect(first).toContain('# API_PORT=9999');
    expect(await readSlots(root)).toHaveLength(1);
  });

  it('[C-WT-05] refuses the main directory, which is slot 0', async () => {
    await expect(run('adopt')).rejects.toThrow(/slot 0/);
    expect(existsSync(join(root, '.env'))).toBe(false);
  });
});

describe('slotEnv', () => {
  it('[C-WT-06] replaces its own block when the slot changes, without stacking blocks', () => {
    const first = slotEnv(EXAMPLE, 1, 'app');
    const second = slotEnv(first.text, 2, 'app');

    expect(second.text.match(/# >>> cc-ai-stack slot/g)).toHaveLength(1);
    expect(second.text).toContain('\nAPI_PORT=3021\n');
    expect(second.text).toContain('@localhost:5452/app\n');
  });

  it('[C-WT-06] leaves a database on another host alone and says so', () => {
    const result = slotEnv('DATABASE_URL=postgresql://u:p@db.example.test:5432/app\n', 1, 'app');

    expect(result.text).toMatch(/^DATABASE_URL=postgresql:\/\/u:p@db\.example\.test:5432\/app$/m);
    expect(result.shared).toEqual(['DATABASE_URL']);
  });

  it('[C-WT-09] gives each slot its own signing key, which a later run keeps', () => {
    const text = 'JWT_SECRET=local-development-secret-not-for-production\n';
    const key = (result: string) => /^JWT_SECRET=(.*)$/m.exec(result)![1]!;
    const one = slotEnv(text, 1, 'app').text;

    expect(key(one)).toMatch(/^[0-9a-f]{64}$/);
    expect(key(slotEnv(text, 2, 'app').text)).not.toBe(key(one));
    expect(slotEnv(one, 1, 'app').text).toBe(one);
    // The key of the main directory, copied into a new worktree.
    expect(slotEnv('JWT_SECRET=my-own-key-of-thirty-two-characters\n', 1, 'app').text).toContain('JWT_SECRET=my-own-key-of-thirty-two-characters');
  });

  it('[C-WT-06] moves a database on the port the project chose for itself', () => {
    const result = slotEnv('DB_PORT=15432\nDATABASE_URL=postgresql://app:app@localhost:15432/app\n', 1, 'app');

    expect(result.text).toContain('\nDATABASE_URL=postgresql://app:app@localhost:5442/app\n');
    expect(result.shared).toEqual([]);
  });

  it.each(['export DATABASE_URL=', 'DATABASE_URL = ', '  DATABASE_URL='])('[C-WT-06] reads a line written as %j', (start) => {
    const result = slotEnv(`${start}postgresql://app:app@localhost:5432/app\n`, 1, 'app');

    expect(result.text).toContain('\nDATABASE_URL=postgresql://app:app@localhost:5442/app\n');
    expect(result.text).toContain(`# ${start}`);
  });

  it('[C-WT-06] keeps what the user wrote inside the block', () => {
    const first = slotEnv(EXAMPLE, 1, 'app').text;
    const edited = first
      .replace(/^DATABASE_URL=.*$/m, 'DATABASE_URL=postgresql://u:p@db.example.test:5432/app')
      .replace('CC_SLOT=1', 'CC_SLOT=1\nMY_KEY=abc');

    const second = slotEnv(edited, 1, 'app');

    expect(second.text).toMatch(/^MY_KEY=abc$/m);
    expect(second.text).toMatch(/^DATABASE_URL=postgresql:\/\/u:p@db\.example\.test:5432\/app$/m);
    expect(second.shared).toEqual(['DATABASE_URL']);
    expect(slotEnv(second.text, 1, 'app').text).toBe(second.text);
  });

  it('[C-WT-06] keeps CRLF line ends', () => {
    expect(slotEnv('A=1\r\n', 1, 'app').text.replaceAll('\r\n', '')).not.toContain('\n');
  });
});

describe('worktree list', () => {
  it('[C-WT-01] shows each slot with its ports, branch and containers, and containers left behind', async () => {
    await run('new', 'a');
    await run('new', 'b');
    running = [projectOf(1), projectOf(7), 'my-app-s7', 'other-s1'];
    output = [];

    expect(await run('list')).toBe(0);

    const text = output.join('\n');
    expect(text).toMatch(/1 .*feat\/a.*3010.*3011.*running/);
    expect(text).toMatch(/2 .*feat\/b.*3020.*3021/);
    expect(text).toContain(projectOf(7));
    // Not ours: a repository of the same name elsewhere.
    expect(text).not.toContain('my-app-s7');
    expect(text).not.toContain('other-s1');
  });

  it('[C-WT-02] still lists without Docker, and drops a worktree deleted by hand', async () => {
    await run('new', 'a');
    rmSync(at('a'), { recursive: true, force: true });
    dockerFails = true;
    output = [];

    expect(await run('list')).toBe(0);
    expect(await readSlots(root)).toEqual([]);
  });
});

describe('worktree remove', () => {
  it('[C-WT-04] removes the containers and volumes of the slot, the worktree and the slot', async () => {
    await run('new', 'a');

    expect(await run('remove', 'a')).toBe(0);

    expect(calls).toContainEqual({ cwd: at('a'), args: ['compose', '-p', projectOf(1), '--profile', 'test', 'down', '--volumes', '--remove-orphans'] });
    expect(existsSync(at('a'))).toBe(false);
    expect(await readSlots(root)).toEqual([]);
  });

  it('[C-WT-04] refuses uncommitted work before touching Docker, unless --force', async () => {
    await run('new', 'a');
    writeFileSync(join(at('a'), 'draft.txt'), 'work');

    await expect(run('remove', 'a')).rejects.toThrow(/--force/);
    expect(calls.filter((c) => c.args.includes('down'))).toEqual([]);
    expect(existsSync(join(at('a'), 'draft.txt'))).toBe(true);

    expect(await run('remove', 'a', { force: true })).toBe(0);
    expect(existsSync(at('a'))).toBe(false);
  });

  it('[C-WT-04] keeps the worktree and the slot when Docker fails, unless --force', async () => {
    await run('new', 'a');
    dockerFails = true;

    await expect(run('remove', 'a')).rejects.toThrow(/no daemon/);
    expect(existsSync(at('a'))).toBe(true);
    expect(await readSlots(root)).toHaveLength(1);

    expect(await run('remove', 'a', { force: true })).toBe(0);
    expect(await readSlots(root)).toEqual([]);
  });

  it('[C-WT-04] asks first, and deletes nothing without a terminal or --yes', async () => {
    await run('new', 'a');
    await expect(run('remove', 'a', { yes: false })).rejects.toThrow(/--yes/);
    expect(existsSync(at('a'))).toBe(true);
    expect(calls.filter((c) => c.args.includes('down'))).toEqual([]);
  });

  it('[C-WT-04] refuses a locked worktree before anything is deleted, also with --force', async () => {
    await run('new', 'a');
    await sh(root, 'worktree', 'lock', at('a'));

    for (const force of [false, true]) await expect(run('remove', 'a', { force })).rejects.toThrow(/locked/);
    expect(calls.filter((c) => c.args.includes('down'))).toEqual([]);
  });

  it('[C-WT-04] refuses commits that are on no branch, unless --force', async () => {
    await run('new', 'a');
    await sh(at('a'), 'switch', '-q', '--detach');
    await sh(at('a'), 'commit', '-q', '--allow-empty', '-m', 'only here');

    await expect(run('remove', 'a')).rejects.toThrow(/branch/);
    expect(calls.filter((c) => c.args.includes('down'))).toEqual([]);
    expect(await run('remove', 'a', { force: true })).toBe(0);
  });

  it('[C-WT-04] uses the compose project the slot was made with, also after the main directory moved', async () => {
    await run('new', 'a');
    const project = projectOf(1);
    const moved = join(base, 'renamed');
    renameSync(root, moved);
    await sh(moved, 'worktree', 'repair', at('a'));

    await run('remove', 'a', { dir: moved });

    expect(calls.find((c) => c.args.includes('down'))!.args).toContain(project);
  });

  it('[C-WT-04] refuses a name it has no slot for', async () => {
    await expect(run('remove', 'nothing')).rejects.toThrow(/nothing/);
    await expect(run('remove', 'my-app')).rejects.toThrow(/my-app/);
  });
});

it('[C-WT-11] refuses an unknown action and a directory outside git', async () => {
  await expect(run('destroy', 'a')).rejects.toThrow(/destroy/);
  await expect(run('list', undefined, { dir: tempDir() })).rejects.toThrow(/git/);
});
