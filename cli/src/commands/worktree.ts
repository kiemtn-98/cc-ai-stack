// "worktree new | adopt | list | remove": one directory, port range and database per task, so sessions can run at once.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { execa } from 'execa';
import type { Lang } from '../catalog/catalog';
import { readManaged, resolveTarget } from '../fs/writer';
import { git, isClean, isIgnored } from '../git/git';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import { MAX_SLOT, portsOf, slotEnv } from '../worktree/env';
import { liveSlots, topLevel, withLock, worktrees, writeSlots, type Slot } from '../worktree/slots';
import { printable } from './detect';
import type { Translate } from './session';

export type WorktreeOptions = {
  action?: string;
  name?: string;
  dir?: string;
  lang?: string;
  from?: string;
  branch?: string;
  yes?: boolean;
  force?: boolean;
};

export type Docker = (cwd: string, args: string[]) => Promise<{ ok: boolean; stdout: string; stderr: string }>;

const execDocker: Docker = async (cwd, args) => {
  const result = await execa('docker', args, { cwd, reject: false });
  return { ok: result.exitCode === 0, stdout: String(result.stdout ?? ''), stderr: String(result.stderr || result.shortMessage || '') };
};

/** Becomes a directory and a branch name, so nothing that reads as a path, an option or a shell word. */
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,48}[A-Za-z0-9_-])?$/;

/** Line by line: "printable" replaces control characters, line breaks included. */
const say = (text: string): void => console.log(text.split('\n').map(printable).join('\n'));

type Context = { main: string; here: string; prefix: string; t: Translate; docker: Docker };

const projectName = ({ prefix }: Context, slot: number): string => `${prefix}-s${slot}`;
const SLOTS = Array.from({ length: MAX_SLOT }, (_, i) => i + 1);

async function open(options: WorktreeOptions, docker: Docker): Promise<Context> {
  const dir = resolve(options.dir ?? '.');
  const here = existsSync(dir) ? await topLevel(dir) : undefined;
  const main = here ? (await worktrees(here))[0]?.path : undefined;
  const file = main ? join(main, MANIFEST_PATH) : undefined;
  const lang: Lang = detectLang(options.lang, process.env) ?? (file && existsSync(file) ? loadManifest(file).ai.lang : 'en');
  const t = translate(lang);
  if (!here || !main) throw new Error(t('worktree.notGit', { dir }));
  const repo = basename(main).toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^[^a-z0-9]+/, '') || 'app';
  // Two repositories of the same directory name must not share containers, let alone database volumes.
  const prefix = `${repo}-${createHash('sha1').update(main).digest('hex').slice(0, 6)}`;
  return { main, here, prefix, t, docker };
}

const read = (path: string): string | undefined => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);

/** Writes the block of the slot, starting from what the worktree has, else from the main directory. */
function writeEnv({ main, t }: Context, path: string, slot: number, project: string): void {
  const target = resolveTarget(path, '.env');
  const source = read(target) ?? read(join(main, '.env')) ?? read(join(path, '.env.example')) ?? '';
  const { text, shared } = slotEnv(source, slot, project);
  writeFileSync(target, text, { mode: 0o600 });
  if (shared.length) say(t('worktree.sharedDatabase', { names: shared.join(', ') }));
}

async function assertEnvIgnored({ main, t }: Context): Promise<void> {
  if (!(await isIgnored(main, '.env'))) throw new Error(t('worktree.envNotIgnored'));
}

/** The lowest free slot. One whose database volume is left over is passed by: its data belongs to another task. */
async function freeSlot(context: Context, slots: Slot[]): Promise<number> {
  const { main, t, docker } = context;
  // Without Docker there is nothing to look at, and no database can be started either.
  const listed = await docker(main, ['volume', 'ls', '--format', '{{.Name}}']);
  const volumes = listed.ok ? listed.stdout.split('\n') : [];
  for (const slot of SLOTS.filter((n) => !slots.some((entry) => entry.slot === n))) {
    const volume = `${projectName(context, slot)}_db-data`;
    if (!volumes.includes(volume)) return slot;
    say(t('worktree.leftover', { slot: String(slot), volume }));
  }
  throw new Error(t('worktree.full', { max: String(MAX_SLOT) }));
}

const locked = <T>({ main, t }: Context, change: () => Promise<T>): Promise<T> => withLock(main, (file) => t('worktree.busy', { file }), change);

function announce({ t }: Context, slot: number, path: string): void {
  const ports = portsOf(slot);
  say(t('worktree.ready', { slot: String(slot), path, web: String(ports.WEB_PORT), api: String(ports.API_PORT), db: String(ports.DB_PORT) }));
  // Of the worktree itself: its branch may not have what the main directory has.
  if (!readManaged(path).modules?.includes('slots')) console.log(t('worktree.noSlotSupport'));
}

async function create(context: Context, options: WorktreeOptions): Promise<number> {
  const { main, t } = context;
  const { name = '' } = options;
  if (!NAME.test(name) || name.includes('..') || name.endsWith('.lock')) throw new Error(t('worktree.badName', { name }));
  await assertEnvIgnored(context);
  const branch = options.branch ?? `feat/${name}`;
  const path = join(dirname(main), `${basename(main)}.wt`, name);
  await locked(context, async () => {
    const slots = await liveSlots(main);
    const slot = await freeSlot(context, slots);
    const project = projectName(context, slot);
    // A worktree deleted by hand is still registered, which would block its name.
    await git(main, 'worktree', 'prune');
    const added = await git(main, 'worktree', 'add', '-b', branch, '--', path, options.from ?? 'HEAD');
    if (added.exitCode !== 0) throw new Error(t('worktree.addFailed', { error: String(added.stderr) }));
    writeEnv(context, path, slot, project);
    await writeSlots(main, [...slots, { slot, path, branch, project, createdAt: new Date().toISOString() }]);
    announce(context, slot, path);
  });
  say(t('worktree.next', { path }));
  return 0;
}

async function adopt(context: Context): Promise<number> {
  const { main, here, t } = context;
  if (here === main) throw new Error(t('worktree.adoptMain'));
  await assertEnvIgnored(context);
  await locked(context, async () => {
    const slots = await liveSlots(main);
    const known = slots.find((entry) => entry.path === here);
    const slot = known?.slot ?? (await freeSlot(context, slots));
    const project = known?.project ?? projectName(context, slot);
    writeEnv(context, here, slot, project);
    const branch = (await worktrees(main)).find((w) => w.path === here)?.branch ?? '';
    await writeSlots(main, [...slots.filter((entry) => entry !== known), { slot, path: here, branch, project, createdAt: known?.createdAt ?? new Date().toISOString() }]);
    announce(context, slot, here);
  });
  return 0;
}

/** The compose projects Docker has, by name; undefined when Docker does not answer. */
async function composeProjects({ main, docker }: Context): Promise<Map<string, string> | undefined> {
  const result = await docker(main, ['compose', 'ls', '--all', '--format', 'json']);
  if (!result.ok) return undefined;
  try {
    const list = JSON.parse(result.stdout || '[]') as { Name: string; Status: string }[];
    return new Map(list.map((project) => [project.Name, project.Status]));
  } catch {
    return undefined;
  }
}

async function list(context: Context): Promise<number> {
  const { main, t } = context;
  const slots = await locked(context, async () => {
    const live = await liveSlots(main);
    await writeSlots(main, live);
    return live;
  });
  const branches = new Map((await worktrees(main)).map((w) => [w.path, w.branch]));
  const projects = await composeProjects(context);
  const rows = [{ slot: 0, path: main, project: '' }, ...slots].map(({ slot, path, project }) => {
    const ports = portsOf(slot);
    const containers = projects?.get(project) ?? '';
    return `  ${slot}  ${branches.get(path) || '-'}  web ${ports.WEB_PORT}  api ${ports.API_PORT}  db ${ports.DB_PORT}  ${containers}  ${path}`;
  });
  say(rows.join('\n'));
  const orphans = [...(projects?.keys() ?? [])].filter((name) => {
    return SLOTS.some((slot) => projectName(context, slot) === name) && !slots.some((entry) => entry.project === name);
  });
  if (orphans.length) say(t('worktree.orphans', { names: orphans.join(', ') }));
  if (!projects) console.log(t('worktree.noDocker'));
  return 0;
}

async function remove(context: Context, options: WorktreeOptions): Promise<number> {
  const { main, t, docker } = context;
  const { name = '', yes, force } = options;
  return locked(context, async () => {
    const slots = await liveSlots(main);
    const entry = slots.find((s) => basename(s.path) === name || s.path === resolve(options.dir ?? '.', name));
    if (!name || !entry) throw new Error(t('worktree.unknown', { name }));
    // Before Docker: the data of a task that still has uncommitted work must stay too.
    const found = (await worktrees(main)).find((w) => w.path === entry.path);
    // git refuses a locked worktree only after the databases would be gone.
    if (found?.locked) throw new Error(t('worktree.locked', { path: entry.path }));
    if (!force && !(await isClean(entry.path))) throw new Error(t('worktree.dirty', { path: entry.path }));
    // Commits of a detached HEAD that no branch or tag holds would be lost with the directory.
    if (!force && found && !found.branch) {
      const holders = await git(entry.path, 'for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads', 'refs/remotes', 'refs/tags');
      if (!String(holders.stdout)) throw new Error(t('worktree.detached', { path: entry.path }));
    }
    const { project } = entry;
    if (!yes) {
      if (!(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(t('worktree.noTty'));
      const answer = await clack.confirm({
        message: t('worktree.confirm', { path: entry.path, project }),
        initialValue: false,
        active: t('yes'),
        inactive: t('no'),
      });
      if (clack.isCancel(answer) || !answer) {
        console.log(t('cancelled'));
        return 1;
      }
    }
    const down = await docker(entry.path, ['compose', '-p', project, '--profile', 'test', 'down', '--volumes', '--remove-orphans']);
    if (!down.ok) {
      if (!force) throw new Error(t('worktree.downFailed', { project, error: down.stderr }));
      say(t('worktree.downSkipped', { project }));
    }
    const removed = await git(main, 'worktree', 'remove', ...(force ? ['--force'] : []), '--', entry.path);
    if (removed.exitCode !== 0) throw new Error(t('worktree.removeFailed', { error: String(removed.stderr) }));
    await writeSlots(main, slots.filter((s) => s !== entry));
    say(t('worktree.removed', { path: entry.path, branch: entry.branch }));
    return 0;
  });
}

export async function worktree(options: WorktreeOptions, docker: Docker = execDocker): Promise<number> {
  const context = await open(options, docker);
  if (options.action === 'new') return create(context, options);
  if (options.action === 'adopt') return adopt(context);
  if (options.action === 'list') return list(context);
  if (options.action === 'remove') return remove(context, options);
  throw new Error(context.t('worktree.unknownAction', { action: options.action ?? '' }));
}
