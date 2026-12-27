// Which worktree has which slot. The record lives in the git directory all worktrees share, so it is never committed.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { git } from '../git/git';
import { MAX_SLOT } from './env';

/** `project` is the compose project: kept, so a moved main directory still removes the containers it made. */
export type Slot = { slot: number; path: string; branch: string; project: string; createdAt: string };

export type Worktree = { path: string; branch: string; locked: boolean };

/** The worktrees git knows, the main directory first. */
export async function worktrees(root: string): Promise<Worktree[]> {
  const result = await git(root, 'worktree', 'list', '--porcelain');
  if (result.exitCode !== 0) return [];
  return String(result.stdout)
    .split(/\n\n+/)
    .filter(Boolean)
    .map((entry) => ({
      path: resolve(/^worktree (.*)$/m.exec(entry)![1]!),
      branch: /^branch refs\/heads\/(.*)$/m.exec(entry)?.[1] ?? '',
      locked: /^locked\b/m.test(entry),
    }));
}

/** The top of the worktree a directory belongs to. */
export async function topLevel(dir: string): Promise<string | undefined> {
  const result = await git(dir, 'rev-parse', '--show-toplevel');
  return result.exitCode === 0 ? realpathSync(String(result.stdout)) : undefined;
}

async function ledger(root: string): Promise<string> {
  const result = await git(root, 'rev-parse', '--git-common-dir');
  return join(resolve(root, String(result.stdout)), 'cc-ai-stack', 'slots.json');
}

const isSlot = (entry: unknown): entry is Slot => {
  const { slot, path, branch, project } = (entry ?? {}) as Partial<Slot>;
  // The project name goes to Docker, so it may not read as an option.
  const named = typeof project === 'string' && /^[a-z0-9][a-z0-9_-]*$/.test(project);
  return Number.isInteger(slot) && slot! >= 1 && slot! <= MAX_SLOT && typeof path === 'string' && typeof branch === 'string' && named;
};

export async function readSlots(root: string): Promise<Slot[]> {
  const file = await ledger(root);
  if (!existsSync(file)) return [];
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${file}: ${(error as Error).message}`, { cause: error });
  }
  if (!Array.isArray(data) || !data.every(isSlot)) throw new Error(`Cannot read ${file}: unexpected format`);
  return data.sort((a, b) => a.slot - b.slot);
}

/** Entries of worktrees deleted by hand are dropped here, so their slots are free again. */
export async function liveSlots(root: string): Promise<Slot[]> {
  return (await readSlots(root)).filter(({ path }) => existsSync(path));
}

export async function writeSlots(root: string, slots: Slot[]): Promise<void> {
  const file = await ledger(root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify([...slots].sort((a, b) => a.slot - b.slot), null, 2)}\n`);
}

/** Runs one change of the record at a time: two sessions starting at once must not get the same slot. */
export async function withLock<T>(root: string, busy: (file: string) => string, change: () => Promise<T>): Promise<T> {
  const file = join(dirname(await ledger(root)), 'slots.lock');
  mkdirSync(dirname(file), { recursive: true });
  try {
    closeSync(openSync(file, 'wx'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    throw new Error(busy(file), { cause: error });
  }
  try {
    return await change();
  } finally {
    rmSync(file, { force: true });
  }
}
