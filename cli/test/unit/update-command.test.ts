import { rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { confirm } from '@clack/prompts';
import * as assets from '../../src/assets-dir';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { update, type UpdateOptions } from '../../src/commands/update';
import { cliVersion } from '../../src/assets-dir';
import { hashOf } from '../../src/fs/writer';
import { loadPreset } from '../../src/presets';
import { tempDir } from './helpers';
import { asOlder, commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

const DEPLOY = 'scripts/deploy.sh';
const BRANCH = `chore/cc-ai-stack-update-${cliVersion()}`;
vi.mock('@clack/prompts', async (original) => ({ ...(await original()), confirm: vi.fn() }));
vi.mock('../../src/assets-dir', { spy: true });

let output: string[];

beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const run = (root: string, options: UpdateOptions = {}) => update({ dir: root, lang: 'en', yes: true, ...options });
const text = () => output.join('\n');
const status = (root: string) => git(root, 'status', '--porcelain', '--untracked-files=all');
const lines = (content: string) => content.split('\n');
const editLine = (content: string, index: number, value: string) => lines(content).map((l, i) => (i === index ? value : l)).join('\n');

/** A project whose deploy.sh was written by an older version: its third line differs from today's. */
async function outdated(options?: Parameters<typeof project>[0]) {
  const root = await project(options);
  const latest = read(root, DEPLOY);
  asOlder(root, DEPLOY, (c) => editLine(c, 2, '# old line'));
  commit(root);
  return { root, latest };
}

describe('cc-ai-stack update', () => {
  it('[C-UPD-01][C-UPD-08] brings untouched files up to date on its own branch, then has nothing left', async () => {
    const { root, latest } = await outdated();
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(git(root, 'branch', '--show-current').trim()).toBe(BRANCH);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
    expect(managedOf(root).generator).toEqual({ version: cliVersion() });
    expect(has(root, '.claude-stack/base')).toBe(false);
    expect(text()).toContain('claude plugin update cc@cc-ai-stack');
    // Nothing is committed by the tool.
    expect(status(root)).toContain(DEPLOY);

    commit(root);
    output = [];
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
    expect(text()).toContain('up to date');
  });

  it('[C-UPD-02] merges an edit elsewhere in the file and keeps it on the next run', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
    expect(read(root, `.claude-stack/base/${DEPLOY}`)).toBe(latest);

    commit(root);
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-02] merges again with the stored base when a later version changes the file', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    await run(root);
    // Pretend what was just applied came from an older version too.
    const older = editLine(latest, 4, '# older again');
    write(root, `.claude-stack/base/${DEPLOY}`, older);
    write(root, DEPLOY, `${older}# mine\n`);
    const managed = managedOf(root);
    managed.files[DEPLOY] = hashOf(older);
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
  });

  it('[C-UPD-03][C-UPD-15] leaves conflict markers, exits 2, and refuses to run again until resolved', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, editLine(read(root, DEPLOY), 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(2);
    const merged = read(root, DEPLOY);
    expect(merged).toMatch(/^<<<<<<< yours$/m);
    expect(merged).toContain('# my own line');
    expect(merged).toContain(lines(latest)[2]);
    expect(merged).toMatch(/^>>>>>>> cc-ai-stack/m);
    expect(text()).toContain(DEPLOY);

    await expect(run(root)).rejects.toThrow(DEPLOY);

    // Resolved in favour of the user: the same version has nothing more to say.
    write(root, DEPLOY, editLine(latest, 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-04] does not recreate a file the user deleted', async () => {
    const root = await project();
    rmSync(join(root, DEPLOY));
    commit(root);
    // Nothing to write, so nothing to confirm either: --yes is not needed past the terminal check.
    expect(await run(root)).toBe(0);
    expect(has(root, DEPLOY)).toBe(false);
    expect(text()).toContain(DEPLOY);
    expect(text()).toContain('up to date');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(status(root)).toBe('');
  });

  it('[G-10] gives a 0.14.1 project the deploy guards and keeps the edits to its workflow', async () => {
    const root = await project();
    const guard = /\n# The server says which environment[\s\S]*?nothing was changed"\n/;
    expect(read(root, 'scripts/deploy.sh')).toMatch(guard);
    asOlder(root, 'scripts/deploy.sh', (current) => current.replace(guard, ''));
    asOlder(root, '.github/workflows/deploy.yml', (current) => current.replace(/ +# prod is opt-in[\s\S]*?\n {10}fi\n/, ''));
    expect(read(root, 'scripts/deploy.sh')).not.toMatch(guard);
    expect(read(root, '.github/workflows/deploy.yml')).not.toContain('[ "$PROD_DEPLOY" != github ]');
    commit(root);
    write(root, '.github/workflows/deploy.yml', `${read(root, '.github/workflows/deploy.yml')}# our own note\n`);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, 'scripts/deploy.sh')).toMatch(guard);
    expect(read(root, '.github/workflows/deploy.yml')).toContain('[ "$PROD_DEPLOY" != github ]');
    expect(read(root, '.github/workflows/deploy.yml')).toContain('# our own note');
  });

  it('[DO-10] a project that took the prod way out by hand declares it without a conflict, now and later', async () => {
    const yml = '.github/workflows/deploy.yml';
    const root = await project();
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    manifest.infra.pipelineEnvs = ['dev'];
    const target = read(await project({ manifest }), yml);
    // Only the lines that work are gone; the comments, the choice and the queue still name prod. One line is the project's own.
    const byHand = read(root, yml)
      .replace("\n    tags: ['v*']", '')
      .replace(/\n +PROD_DEPLOY: .*/, '')
      .replace(/\n +elif .*environment=prod/, '')
      .replace(/\n +# prod is opt-in[\s\S]*?\n {10}fi(?=\n)/, '');
    expect(byHand).not.toMatch(/\$PROD_DEPLOY|environment=prod/);
    write(root, yml, `${byHand}# mine\n`);
    write(root, '.claude-stack/project.yaml', read(root, '.claude-stack/project.yaml').replace(/^( +)envs:/m, '$1pipelineEnvs: [ dev ]\n$1envs:'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, yml)).toBe(`${target}# mine\n`);
    expect(managedOf(root).files[yml]).toBe(hashOf(target));
    expect(read(root, 'docs/runbook-deploy.md')).not.toContain('PROD_DEPLOY');

    // A later version changes the workflow, with the edit of the project still there.
    const older = target.replace('docker/login-action@v4', 'docker/login-action@v3');
    asOlder(root, yml, () => older);
    write(root, `.claude-stack/base/${yml}`, older);
    write(root, yml, `${older}# mine\n`);
    commit(root);
    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, yml)).toBe(`${target}# mine\n`);
  });

  it('creates a file this version adds', async () => {
    const root = await project();
    const latest = read(root, DEPLOY);
    rmSync(join(root, DEPLOY));
    const managed = managedOf(root);
    delete managed.files[DEPLOY];
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(managedOf(root).files[DEPLOY]).toBe(hashOf(latest));
  });

  it.each([
    ['a file of the user at a path of the tool', (managed: { files: Record<string, string> }) => delete managed.files[DEPLOY]],
    ['an edited file without a base in git', (managed: { files: Record<string, string> }) => (managed.files[DEPLOY] = hashOf('never committed'))],
  ])('[C-UPD-05] puts the new version in pending for %s', async (_, forget) => {
    const root = await project();
    const latest = read(root, DEPLOY);
    write(root, DEPLOY, 'echo mine\n');
    const managed = managedOf(root);
    forget(managed);
    const before = managed.files[DEPLOY];
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe('echo mine\n');
    expect(read(root, `.claude-stack/pending/${DEPLOY}`)).toBe(latest);
    expect(managedOf(root).files[DEPLOY]).toBe(before);
    expect(text()).toContain(`.claude-stack/pending/${DEPLOY}`);
    // Pending files are ignored by git, so they neither block the next run nor get committed.
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--show-current').trim()).toBe('main');
  });

  it('[C-UPD-05] keeps the old record of a pending file while other files are written', async () => {
    const { root, latest } = await outdated();
    write(root, 'turbo.json', '{}\n');
    const managed = managedOf(root);
    managed.files['turbo.json'] = hashOf('never committed');
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest);
    expect(managedOf(root).files['turbo.json']).toBe(hashOf('never committed'));
    expect(has(root, '.claude-stack/pending/turbo.json')).toBe(true);
  });

  it('[C-UPD-07] never touches seed files', async () => {
    const root = await project();
    for (const path of ['CLAUDE.md', 'docs/prd.md', '.gitignore', 'apps/api/src/app.module.ts']) asOlder(root, path, () => `old ${path}\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'docs/prd.md')).toBe('old docs/prd.md\n');
    expect(read(root, 'apps/api/src/app.module.ts')).toBe('old apps/api/src/app.module.ts\n');
    expect(status(root)).toBe('');
  });

  describe('[DR-14] the database account of the API reaches an older project', () => {
    const COMPOSE = 'docker-compose.prod.yml';
    const ROLE = 'scripts/db-role.sh';
    /** A project from before "app_api": one account for everything and no db-role.sh. */
    async function beforeRole() {
      const root = await project();
      const latest = read(root, COMPOSE);
      asOlder(root, COMPOSE, (c) => c.replace('app_api:${API_DB_PASSWORD:-unset}', 'app:${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}'));
      expect(read(root, COMPOSE)).not.toBe(latest);
      rmSync(join(root, ROLE));
      const managed = managedOf(root);
      delete managed.files[ROLE];
      write(root, '.claude-stack/managed.json', `${JSON.stringify(managed, null, 2)}\n`);
      commit(root);
      return { root, latest };
    }

    it('replaces an untouched compose file and adds the script', async () => {
      const { root, latest } = await beforeRole();
      expect(await run(root)).toBe(0);
      expect(read(root, COMPOSE)).toBe(latest);
      expect(has(root, ROLE)).toBe(true);
    });

    it('merges into a compose file the project has edited', async () => {
      const { root, latest } = await beforeRole();
      write(root, COMPOSE, `${read(root, COMPOSE)}# mine\n`);
      commit(root);
      expect(await run(root)).toBe(0);
      expect(read(root, COMPOSE)).toBe(`${latest}# mine\n`);
    });
  });

  it('[C-UPD-09] --dry-run shows the diff and writes nothing', async () => {
    const { root } = await outdated();
    expect(await run(root, { dryRun: true, yes: false })).toBe(0);
    expect(text()).toContain('-# old line');
    expect(status(root)).toBe('');
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(has(root, '.claude-stack/pending')).toBe(false);
  });

  it('[C-UPD-10] stops on a dirty tree, outside git and when the branch exists', async () => {
    const { root } = await outdated();
    write(root, 'new-file', 'x');
    await expect(run(root)).rejects.toThrow(/uncommitted/);
    rmSync(join(root, 'new-file'));
    git(root, 'branch', BRANCH);
    await expect(run(root)).rejects.toThrow(BRANCH);
    const plain = await project();
    rmSync(join(plain, '.git'), { recursive: true });
    // Git searches the parent directories for a repository. Stop at the temp root so a repository
    // above it (seen on a CI runner) cannot turn "not a git repository" into "dirty tree".
    vi.stubEnv('GIT_CEILING_DIRECTORIES', dirname(plain));
    await expect(run(plain)).rejects.toThrow(/git repository/);
  });

  it('[C-UPD-11] refuses a project written by a newer version', async () => {
    const root = await project();
    const managed = managedOf(root);
    managed.generator = { version: '99.0.0' };
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    await expect(run(root)).rejects.toThrow(/99\.0\.0/);
  });

  it('[C-UPD-13] remove afterwards deletes what is untouched, keeps what the user edited, and leaves no base', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, `${read(root, DEPLOY)}# mine\n`);
    commit(root);
    await run(root);
    expect(await remove({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}# mine\n`);
    expect(has(root, 'turbo.json')).toBe(false);
    expect(has(root, `.claude-stack/base/${DEPLOY}`)).toBe(true);

    const clean = await outdated();
    await run(clean.root);
    write(clean.root, '.claude-stack/pending/x', 'x');
    write(clean.root, `.claude-stack/base/${DEPLOY}`, 'x');
    await remove({ dir: clean.root, lang: 'en', yes: true });
    expect(has(clean.root, '.claude-stack')).toBe(false);
  });

  it('[C-UPD-14] of a project that was only initialised updates the files of init', async () => {
    const root = await project({ code: false });
    const latest = read(root, '.claude/settings.json');
    asOlder(root, '.claude/settings.json', () => '{}\n');
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, '.claude/settings.json')).toBe(latest);
    expect(has(root, 'apps')).toBe(false);
    expect(has(root, 'turbo.json')).toBe(false);
  });

  it('keeps CRLF line endings and does not read them as an edit', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, read(root, DEPLOY).replaceAll('\n', '\r\n'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(latest.replaceAll('\n', '\r\n'));
  });

  it('[C-UPD-15] runs again on its own branch after a conflict was settled with the version of the tool', async () => {
    const { root, latest } = await outdated();
    write(root, DEPLOY, editLine(read(root, DEPLOY), 2, '# my own line'));
    commit(root);
    expect(await run(root)).toBe(2);
    write(root, DEPLOY, latest);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(git(root, 'branch', '--show-current').trim()).toBe(BRANCH);
    expect(has(root, '.claude-stack/base')).toBe(false);
  });

  it('keeps the line endings of a file that mixes them', async () => {
    const { root, latest } = await outdated();
    const mine = '# crlf\r\n# lf\n';
    write(root, DEPLOY, `${read(root, DEPLOY)}${mine}`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe(`${latest}${mine}`);
  });

  it('puts the new version in pending when git cannot merge the file', async () => {
    const { root } = await outdated();
    write(root, DEPLOY, 'binary\0content');
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, DEPLOY)).toBe('binary\0content');
    expect(has(root, `.claude-stack/pending/${DEPLOY}`)).toBe(true);
  });

  it('[C-UPD-10] stops on an uncommitted change to a tracked file', async () => {
    const { root } = await outdated();
    write(root, DEPLOY, 'work in progress\n');
    await expect(run(root)).rejects.toThrow(/uncommitted/);
    expect(read(root, DEPLOY)).toBe('work in progress\n');
  });

  it('needs the manifest of a project made by init', async () => {
    const root = await project();
    rmSync(join(root, '.claude-stack/project.yaml'));
    commit(root);
    await expect(run(root)).rejects.toThrow(/project\.yaml/);
  });

  it('prints the operation notes of the releases since the project was written', async () => {
    const { root } = await outdated();
    vi.spyOn(assets, 'readChangelog').mockReturnValue(`# Changelog\n\n## ${cliVersion()}\n### Operations\n- Add FOO\n\n## 0.8.0\n### Operations\n- Old note\n`);
    const managed = managedOf(root);
    delete managed.generator;
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    await run(root);
    // Without a recorded version the project may be older than 0.9.0, so nothing is left out.
    expect(text()).toContain('- Add FOO');
    expect(text()).toContain('- Old note');
  });

  it.each([[false, 1], [true, 0]])('asks before writing; answer %s exits %i', async (answer, code) => {
    const { root, latest } = await outdated();
    const { stdin, stdout } = process;
    const tty = [stdin.isTTY, stdout.isTTY];
    stdin.isTTY = stdout.isTTY = true;
    vi.mocked(confirm).mockResolvedValueOnce(answer);
    try {
      expect(await run(root, { yes: false })).toBe(code);
    } finally {
      [stdin.isTTY, stdout.isTTY] = tty as [boolean, boolean];
    }
    expect(read(root, DEPLOY) === latest).toBe(answer);
    expect(git(root, 'branch', '--show-current').trim()).toBe(answer ? BRANCH : 'main');
  });

  it('leaves a symlinked file alone', async () => {
    const root = await project();
    rmSync(join(root, DEPLOY));
    symlinkSync(join(tempDir(), 'elsewhere'), join(root, DEPLOY));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(text()).toContain('symlink');
  });

  it('says so for a directory the tool never set up', async () => {
    const root = tempDir();
    expect(await run(root)).toBe(0);
    expect(text()).toContain('managed.json');
  });

  it('needs --yes or --dry-run without a terminal', async () => {
    const root = await project();
    await expect(run(root, { yes: false })).rejects.toThrow(/--yes/);
  });
});

describe('files the project keeps (update.keep)', () => {
  const YML = '.github/workflows/deploy.yml';
  const MANIFEST = '.claude-stack/project.yaml';
  const PENDING = `.claude-stack/pending/${YML}`;
  const keep = (root: string, ...paths: string[]) => write(root, MANIFEST, `${read(root, MANIFEST)}update:\n  keep: [${paths.join(', ')}]\n`);
  const older = (current: string) => current.replace('actions/checkout@v7', 'actions/checkout@v6');

  /** A project that rewrote its workflow, written by an older version. */
  async function rewritten(...paths: string[]) {
    const root = await project();
    const latest = read(root, YML);
    asOlder(root, YML, older);
    write(root, YML, 'name: mine\n');
    if (paths.length) keep(root, ...paths);
    commit(root);
    return { root, latest };
  }

  it('[DO-11][DO-12] leaves the file alone, hands over the new version once, then says nothing', async () => {
    const { root, latest } = await rewritten(YML);
    expect(await run(root)).toBe(0);
    expect(read(root, YML)).toBe('name: mine\n');
    expect(text()).toMatch(/deploy\.yml {2}\(yours, left alone/);
    expect(text()).toContain(PENDING);
    // The file is not going to change, so there is no diff of it to approve.
    expect(text()).not.toContain('-name: mine');
    expect(read(root, PENDING)).toBe(latest);
    expect(managedOf(root).files[YML]).toBe(hashOf(latest));
    expect(read(root, `.claude-stack/base/${YML}`)).toBe(latest);

    commit(root);
    output = [];
    expect(await run(root)).toBe(0);
    expect(text()).not.toContain('deploy.yml');
    expect(text()).toContain('up to date');
    expect(status(root)).toBe('');
  });

  it('[DO-11] does not replace a kept file nobody has edited yet', async () => {
    const root = await project();
    asOlder(root, YML, older);
    keep(root, YML);
    commit(root);
    const before = read(root, YML);
    expect(await run(root)).toBe(0);
    expect(read(root, YML)).toBe(before);
  });

  it('[DO-11] --dry-run says it and writes nothing', async () => {
    const { root } = await rewritten(YML);
    expect(await run(root, { dryRun: true })).toBe(0);
    expect(text()).toContain('yours, left alone');
    expect(status(root)).toBe('');
    expect(has(root, PENDING)).toBe(false);
  });

  it('[DO-13] merges again once it is no longer kept, from the last version handed over', async () => {
    const root = await project();
    const latest = read(root, YML);
    asOlder(root, YML, older);
    const mine = `${read(root, YML)}# mine\n`;
    write(root, YML, mine);
    keep(root, YML);
    commit(root);
    await run(root);
    write(root, MANIFEST, read(root, MANIFEST).replace(/update:\n.*\n/, ''));
    commit(root);
    // What went by meanwhile is not offered again.
    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, YML)).toBe(mine);

    // A later version: pretend the one handed over was older in another place.
    const handed = latest.replace('docker/login-action@v4', 'docker/login-action@v3');
    write(root, `.claude-stack/base/${YML}`, handed);
    write(root, YML, `${handed}# mine\n`);
    const managed = managedOf(root);
    managed.files[YML] = hashOf(handed);
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, YML)).toBe(`${latest}# mine\n`);
  });

  it('[DO-14] warns about a path this tool does not manage', async () => {
    const { root } = await rewritten(YML, '.github/workflows/deplyo.yml');
    await run(root);
    expect(text()).toMatch(/! .*\.github\/workflows\/deplyo\.yml/);
    expect(text()).not.toMatch(/! .*workflows\/deploy\.yml/);
  });

  it('[DO-11] writes nothing into a kept file that only differs by one line ending', async () => {
    const root = await project();
    const latest = read(root, YML);
    asOlder(root, YML, older);
    const mixed = latest.replace('actions/checkout@v7\n', 'actions/checkout@v7\r\n');
    write(root, YML, mixed);
    keep(root, YML);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, YML)).toBe(mixed);
    expect(managedOf(root).files[YML]).toBe(hashOf(latest));
  });

  it('[DO-11] keeps the version handed over until it is replaced, also when another command writes', async () => {
    const { root, latest } = await rewritten(YML);
    await run(root);
    commit(root);
    asOlder(root, DEPLOY, (c) => editLine(c, 2, '# old line'));
    commit(root);
    expect(await run(root, { noBranch: true })).toBe(0);
    expect(read(root, PENDING)).toBe(latest);
  });

  it('[DO-11] does not record a kept file that was never there', async () => {
    const root = await project();
    rmSync(join(root, YML));
    const managed = managedOf(root);
    delete managed.files[YML];
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    keep(root, YML);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(has(root, YML)).toBe(false);
    expect(managedOf(root).files[YML]).toBeUndefined();
    expect(text()).not.toContain('you deleted it');
  });

  it('[DO-16] a kept file the user deleted stays deleted, and a symlink is left alone', async () => {
    const { root } = await rewritten(YML, DEPLOY);
    rmSync(join(root, YML));
    write(root, 'elsewhere.sh', 'x\n');
    rmSync(join(root, DEPLOY));
    symlinkSync('../elsewhere.sh', join(root, DEPLOY));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(has(root, YML)).toBe(false);
    expect(read(root, 'elsewhere.sh')).toBe('x\n');
    expect(text()).toContain('you deleted it');
    expect(text()).toContain('symlink');
  });
});

describe('cc-ai-stack update of an adopted project', () => {
  const SETTINGS = '.claude/settings.json';

  async function adopted(level = '1') {
    const root = tempDir();
    write(root, 'CLAUDE.md', '# Mine\n');
    write(root, SETTINGS, '{\n  "model": "opus"\n}\n');
    write(root, 'package.json', '{ "name": "existing" }\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    expect(await adopt({ dir: root, lang: 'en', yes: true, noBranch: true, level })).toBe(0);
    commit(root);
    output = [];
    return root;
  }

  /** The block as an older version would have written it. */
  function olderBlock(root: string): string {
    const latest = read(root, 'CLAUDE.md');
    const older = latest.replace('<!-- cc-ai-stack:begin -->\n', '<!-- cc-ai-stack:begin -->\nold rule\n');
    write(root, 'CLAUDE.md', older);
    const managed = managedOf(root);
    managed.blocks['CLAUDE.md'].hash = hashOf(older.slice(older.indexOf('<!-- cc-ai-stack:begin'), older.indexOf('cc-ai-stack:end -->') + 'cc-ai-stack:end -->'.length));
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    return latest;
  }

  it.each(['0', '1'])('[C-UPD-12] updates an untouched block (level %s)', async (level) => {
    const root = await adopted(level);
    const latest = olderBlock(root);
    const older = read(root, 'CLAUDE.md');
    expect(await run(root)).toBe(0);
    if (level === '1') expect(read(root, 'CLAUDE.md')).toBe(latest);
    // Without a manifest there is nothing to render the block from.
    else {
      expect(read(root, 'CLAUDE.md')).toBe(older);
      expect(text()).toContain('cc-ai-stack adopt');
    }
  });

  it('[C-UPD-12] reports an edited block and a changed setting without writing them', async () => {
    const root = await adopted();
    olderBlock(root);
    write(root, 'CLAUDE.md', read(root, 'CLAUDE.md').replace('old rule', 'my rule'));
    write(root, SETTINGS, read(root, SETTINGS).replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'CLAUDE.md')).toContain('my rule');
    expect(read(root, SETTINGS)).toContain('"cc@cc-ai-stack": false');
    expect(text()).toContain('CLAUDE.md');
    expect(text()).toContain(SETTINGS);
    expect(status(root)).toBe('');
  });

  it('[DO-11] hands over a block and settings of files the project keeps, without recording them', async () => {
    const root = await adopted();
    const latest = olderBlock(root);
    const older = read(root, 'CLAUDE.md');
    write(root, '.claude-stack/project.yaml', `${read(root, '.claude-stack/project.yaml')}update:\n  keep: [CLAUDE.md]\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'CLAUDE.md')).toBe(older);
    expect(read(root, '.claude-stack/pending/CLAUDE.md')).toBe(latest);
    // Nothing to commit, so no branch either.
    expect(git(root, 'branch', '--format=%(refname:short)').trim()).toBe('main');
    expect(status(root)).toBe('');
  });

  it('[DO-11] hands over the settings when the project keeps them', async () => {
    const root = await adopted();
    const latest = read(root, SETTINGS);
    const older = latest.replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false');
    write(root, SETTINGS, older);
    const managed = managedOf(root);
    for (const entry of managed.json[SETTINGS].keys) if (entry.path[1] === 'cc@cc-ai-stack') entry.value = false;
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    write(root, '.claude-stack/project.yaml', `${read(root, '.claude-stack/project.yaml')}update:\n  keep: [${SETTINGS}]\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, SETTINGS)).toBe(older);
    expect(JSON.parse(read(root, `.claude-stack/pending/${SETTINGS}`))).toEqual(JSON.parse(latest));
  });

  it('[C-UPD-12] does not add back a block or a setting the user removed, and creates no new files', async () => {
    const root = await adopted();
    write(root, 'CLAUDE.md', '# Mine\n');
    write(root, SETTINGS, '{\n  "model": "opus"\n}\n');
    rmSync(join(root, 'docs/plan.md'));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'CLAUDE.md')).toBe('# Mine\n');
    expect(read(root, SETTINGS)).toBe('{\n  "model": "opus"\n}\n');
    expect(has(root, 'scripts')).toBe(false);
    expect(status(root)).toBe('');
  });

  it('[C-UPD-12] changes the value of a setting the tool added and the user kept', async () => {
    const root = await adopted();
    const latest = read(root, SETTINGS);
    write(root, SETTINGS, latest.replace('"cc@cc-ai-stack": true', '"cc@cc-ai-stack": false'));
    const managed = managedOf(root);
    for (const entry of managed.json[SETTINGS].keys) if (entry.path[1] === 'cc@cc-ai-stack') entry.value = false;
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);
    expect(await run(root)).toBe(0);
    expect(JSON.parse(read(root, SETTINGS))).toEqual(JSON.parse(latest));
    expect(managedOf(root).json[SETTINGS].keys.find((e: { path: string[] }) => e.path[1] === 'cc@cc-ai-stack').value).toBe(true);
  });
});

describe('cc-ai-stack update on a Go project', () => {
  const MODULE = 'apps/api/go.mod';
  const HANDLER = 'apps/api/internal/items/handler.go';
  const DOCKERFILE = 'apps/api/Dockerfile';

  it('[C-UPD-01] leaves go.mod and the code the user changed alone and brings the Dockerfile up to date', async () => {
    const root = await project({ manifest: loadPreset('gin-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, DOCKERFILE);
    asOlder(root, DOCKERFILE, (c) => `${c}# old line\n`);
    const module = `${read(root, MODULE)}// mine\n`;
    const handler = `${read(root, HANDLER)}// mine\n`;
    write(root, MODULE, module);
    write(root, HANDLER, handler);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DOCKERFILE)).toBe(latest);
    expect(read(root, MODULE)).toBe(module);
    expect(read(root, HANDLER)).toBe(handler);
  });
});

describe('cc-ai-stack update on a Spring Boot project', () => {
  const POM = 'apps/api/pom.xml';
  const CONTROLLER = 'apps/api/src/main/java/com/example/api/items/ItemController.java';
  const DOCKERFILE = 'apps/api/Dockerfile';

  it('[C-UPD-01] leaves the code the user changed alone and brings the Dockerfile up to date', async () => {
    const root = await project({ manifest: loadPreset('spring-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, DOCKERFILE);
    asOlder(root, DOCKERFILE, (c) => `${c}# old line\n`);
    const pom = `${read(root, POM)}<!-- mine -->\n`;
    const controller = `${read(root, CONTROLLER)}// mine\n`;
    write(root, POM, pom);
    write(root, CONTROLLER, controller);
    commit(root);

    expect(await run(root)).toBe(0);
    expect(read(root, DOCKERFILE)).toBe(latest);
    expect(read(root, POM)).toBe(pom);
    expect(read(root, CONTROLLER)).toBe(controller);
  });

  it('keeps the Maven wrapper tracked: a changed script is merged, not overwritten silently', async () => {
    const root = await project({ manifest: loadPreset('spring-next-pg', { name: 'demo', lang: 'en' }) });
    const latest = read(root, 'apps/api/mvnw');
    asOlder(root, 'apps/api/mvnw', (c) => `${c}# old\n`);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, 'apps/api/mvnw')).toBe(latest);
  });
});

describe('cc-ai-stack update and the CI workflow that uploaded an artifact', () => {
  const CI = '.github/workflows/ci.yml';
  const UPLOAD = '      - uses: actions/upload-artifact@v4\n        if: failure()\n        with:\n          name: playwright-report\n';
  // The last step of the job "test" as an older version wrote it.
  const uploading = (current: string) => current.replace(/ {6}# The page as it was[\s\S]*?\|\| true\n/, UPLOAD);

  it('[CA-03] replaces an untouched one', async () => {
    const root = await project();
    const latest = read(root, CI);
    asOlder(root, CI, uploading);
    expect(read(root, CI)).toContain('upload-artifact');
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, CI)).toBe(latest);
  });

  it('[CA-03] reports a conflict for a step the user changed', async () => {
    const root = await project();
    asOlder(root, CI, uploading);
    commit(root);
    write(root, CI, read(root, CI).replace('name: playwright-report', 'name: mine'));
    commit(root);
    expect(await run(root)).toBe(2);
    expect(read(root, CI)).toContain('<<<<<<<');
    expect(read(root, CI)).toContain('name: mine');
  });

  it('[CA-03] leaves a changed step alone when the older version cannot be found', async () => {
    const root = await project();
    asOlder(root, CI, uploading);
    const mine = read(root, CI).replace('name: playwright-report', 'name: mine');
    write(root, CI, mine);
    commit(root);
    expect(await run(root)).toBe(0);
    expect(read(root, CI)).toBe(mine);
    expect(text()).toContain(CI);
  });
});
