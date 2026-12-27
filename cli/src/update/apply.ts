import { mkdirSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { resolveTarget, saveManaged, stamped, statOrNull } from '../fs/writer';
import { BASE_DIR, PENDING_DIR, readBytes, type UpdatePlan } from './plan';

/** True when the plan changes something that is committed with the project. */
export const changesProject = ({ items }: UpdatePlan): boolean =>
  // A kept file without a base (a block, a package.json) leaves no record: it is handed over on every run that wants it changed.
  items.some(({ status, base }) => ['create', 'replace', 'merge', 'conflict', 'delete', 'record'].includes(status) || (status === 'kept' && base !== undefined));

function put(root: string, path: string, content: Buffer | string): void {
  const target = resolveTarget(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

/** Removes a file and the directories that it leaves empty. */
export function drop(root: string, path: string): void {
  rmSync(resolveTarget(root, path), { force: true });
  for (let dir = dirname(path); dir !== '.'; dir = dirname(dir)) {
    const target = resolveTarget(root, dir);
    if (!statOrNull(target) || readdirSync(target).length) return;
    rmdirSync(target);
  }
}

/**
 * "stamp: false" keeps the recorded version: "add" does not bring the other files up to date, and "update"
 * still has to show the notes of the releases in between.
 */
export function applyUpdate(root: string, plan: UpdatePlan, { stamp = true, keep = [] }: { stamp?: boolean; keep?: readonly string[] } = {}): void {
  // A kept file is announced once, so its new version stays here until a newer one replaces it.
  const unread = keep.flatMap((path) => {
    const content = readBytes(root, `${PENDING_DIR}/${path}`);
    return content ? [{ path, content }] : [];
  });
  // Otherwise only holds what the last run could not apply.
  rmSync(resolveTarget(root, PENDING_DIR), { recursive: true, force: true });
  // The folder ignores itself, so it neither dirties the tree nor gets committed.
  const handOver = (path: string, content: Buffer) => {
    put(root, `${PENDING_DIR}/.gitignore`, '*\n');
    put(root, `${PENDING_DIR}/${path}`, content);
  };
  for (const { path, content } of unread) handOver(path, content);
  for (const { path, status, after, base } of plan.items) {
    const handedOver = status === 'pending' || status === 'kept';
    if (handedOver) handOver(path, after!);
    if (status === 'delete') drop(root, path);
    else if (after && !handedOver) put(root, path, after);
    if (base) put(root, `${BASE_DIR}/${path}`, base);
    else if (base === null) drop(root, `${BASE_DIR}/${path}`);
  }
  if (changesProject(plan)) saveManaged(root, stamp ? stamped(plan.managed) : plan.managed);
}
