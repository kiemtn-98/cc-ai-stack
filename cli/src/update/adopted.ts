// The parts "adopt" added inside files of the user: marked blocks and settings entries.
import { isDeepStrictEqual } from 'node:util';
import { blockHash, planAdoption } from '../adopt/plan';
import { readAsset } from '../assets-dir';
import { readText, type Managed } from '../fs/writer';
import { keyName, mergeJson, parseObject, unmergeJson, type JsonPatch } from '../merge/json';
import { findBlock } from '../merge/markdown-block';
import type { Manifest } from '../manifest/schema';
import { agentExtraFiles, BLOCK_FILES } from '../render/agents';
import type { Item } from './plan';

export const SETTINGS = '.claude/settings.json';
const BLOCKS = ['CLAUDE.md', ...BLOCK_FILES];

export type Note = { key: string; values: Record<string, string> };
type Result = { items: Item[]; notes: Note[] };

/** A file of "update.keep": handed over, not written and not recorded. */
const kept = (path: string, before: string | undefined, after: string): Item => ({
  path, status: 'kept', before: before === undefined ? undefined : Buffer.from(before), after: Buffer.from(after),
});

function item(path: string, before: string, after: string): Item {
  return { path, status: 'replace', before: Buffer.from(before), after: Buffer.from(after) };
}

/** Updates `managed` in place for what it returns. */
export function planBlocks(root: string, managed: Managed, manifest: Manifest | undefined, existingAgents: string[]): Result {
  const keep = manifest?.update?.keep ?? [];
  const items: Item[] = [];
  const notes: Note[] = [];
  const paths = BLOCKS.filter((path) => managed.blocks?.[path]);
  if (!paths.length) return { items, notes };
  // Level 0 of "adopt" writes no manifest, so there is nothing to render the block from.
  if (!manifest) return { items, notes: [{ key: 'update.noManifestBlock', values: {} }] };

  const level = managed.blocks!['AGENTS.md'] ? 1 : 0;
  const plan = planAdoption({ root, manifest, level, existingAgents, ignoresLocalSettings: true });
  for (const path of paths) {
    const record = managed.blocks![path]!;
    const text = readText(root, path);
    const block = text === undefined ? undefined : findBlock(text, record.style);
    if (block === undefined) {
      notes.push({ key: 'update.blockRemoved', values: { path } });
      continue;
    }
    const change = plan.changes.find((c) => c.path === path);
    if (change && keep.includes(path)) items.push(kept(path, change.before, change.after));
    else if (change) {
      items.push(item(path, change.before!, change.after));
      managed.blocks![path] = plan.managed.blocks![path]!;
    } else if (blockHash(block) !== record.hash) notes.push({ key: 'adopt.edited', values: { path } });
  }
  // Rule files of the agents that this version has and the project lacks (an older adopt did not write them,
  // or a workflow was added). One the tool wrote and the user deleted stays deleted.
  const wanted = new Set(agentExtraFiles(manifest).map((f) => f.path).filter((p) => !BLOCK_FILES.includes(p)));
  for (const { path, before, after } of plan.changes) {
    if (!wanted.has(path) || before !== undefined || managed.files[path] !== undefined) continue;
    if (keep.includes(path)) {
      items.push(kept(path, before, after));
      continue;
    }
    items.push({ path, status: 'create', after: Buffer.from(after) });
    managed.files[path] = plan.managed.files[path]!;
  }
  // A hooks.json of the user stays theirs; say so for as long as it leaves the guard out.
  for (const path of wanted) {
    if (!path.endsWith('/hooks.json') || managed.files[path] !== undefined) continue;
    const text = readText(root, path);
    if (text !== undefined && !text.includes('agent-guard/run.sh')) notes.push({ key: 'adopt.guardKept', values: { path } });
  }
  return { items, notes };
}

export function planSettings(root: string, managed: Managed, keep: readonly string[] = []): Result {
  const items: Item[] = [];
  const notes: Note[] = [];
  const record = managed.json?.[SETTINGS];
  const text = record && readText(root, SETTINGS);
  if (!record || text === undefined) return { items, notes };

  const data = parseObject(text) as Record<string, Record<string, unknown> | undefined>;
  const patch = JSON.parse(readAsset('templates/common/claude/settings.json')) as JsonPatch;
  // Entries the user took out stay out.
  const removed = new Set<string>();
  const outdated = record.keys.filter(({ path: [top, key], value }) => {
    if (!data[top] || !Object.hasOwn(data[top], key)) {
      removed.add(keyName([top, key]));
      return false;
    }
    const wanted = patch[top]?.[key];
    return wanted !== undefined && !isDeepStrictEqual(wanted, value) && isDeepStrictEqual(data[top][key], value);
  });
  for (const [top, entries] of Object.entries(patch)) {
    for (const key of Object.keys(entries)) if (removed.has(keyName([top, key]))) delete entries[key];
    if (!Object.keys(entries).length) delete patch[top];
  }

  const unmerged = outdated.length ? unmergeJson(text, outdated, [], undefined, record.blanks).text : text;
  const merged = mergeJson(unmerged, patch);
  notes.push(...merged.conflicts.map((key) => ({ key: 'adopt.conflict', values: { path: SETTINGS, key } })));
  if (merged.text === text) return { items, notes };
  if (keep.includes(SETTINGS)) return { items: [kept(SETTINGS, text, merged.text)], notes };

  const added = new Set(merged.added.map((e) => keyName(e.path)));
  managed.json![SETTINGS] = {
    ...record,
    keys: [...record.keys.filter((e) => !added.has(keyName(e.path))), ...merged.added],
    parents: [...new Set([...record.parents, ...merged.parents])],
    blanks: { ...merged.blanks, ...record.blanks },
  };
  items.push(item(SETTINGS, text, merged.text));
  return { items, notes };
}
