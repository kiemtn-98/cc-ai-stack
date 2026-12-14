#!/usr/bin/env node
// Claude Code status line: where the project stands, the model that suits the next step, the branch.
// Reads files only: no child process, no network. Never fails: a status line must not break the screen.
import { readFileSync, realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProjectRoot, readManifest } from '../hooks/scripts/lib/manifest.mjs';
import { hasPending, latestDocument, openIncident, readBranch } from '../hooks/scripts/lib/project.mjs';

const STEPS = JSON.parse(readFileSync(new URL('./steps.json', import.meta.url), 'utf8'));
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];
const TEXT = {
  en: { using: 'now', none: '/cc:next' },
  vi: { using: 'đang', none: '/cc:next' },
};
const STATUS_CLASSES = [
  ['superseded', /^(superseded|thay bằng)/i],
  ['closed', /^(closed|đã đóng)/i],
  ['stable', /^(stable|đã ổn định)/i],
  ['synced', /^(synced|đã đồng bộ)/i],
  ['implemented', /^(implemented|done|completed|đã triển khai|đã xong|hoàn thành)/i],
  ['approved', /^(approved|đã duyệt)/i],
];

const WIDE = [[0x1100, 0x115f], [0x2e80, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1faff], [0x20000, 0x3fffd]];

/** Terminal columns of one character: 0 for a combining mark, 2 for CJK and emoji, else 1. */
const cells = (char) => {
  const code = char.codePointAt(0);
  if (/^\p{M}$/u.test(char) || code === 0x200d || (code >= 0xfe00 && code <= 0xfe0f)) return 0;
  return WIDE.some(([from, to]) => code >= from && code <= to) ? 2 : 1;
};

/** Width in terminal columns, not in UTF-16 code units. */
export const widthOf = (text) => Array.from(text).reduce((sum, char) => sum + cells(char), 0);

/** Cut to at most `max` columns, ending with an ellipsis when something was cut. */
export const clip = (text, max) => {
  if (max <= 0) return '';
  if (widthOf(text) <= max) return text;
  let out = '';
  let used = 0;
  for (const char of Array.from(text)) {
    const w = cells(char);
    if (used + w > max - 1) break;
    out += char;
    used += w;
  }
  return `${out}…`;
};

export const statusClass = (status) => STATUS_CLASSES.find(([, pattern]) => pattern.test(status))?.[0] ?? 'draft';

export function documentKind(name) {
  const file = name.replaceAll('\\', '/');
  if (file.startsWith('docs/adr/')) return 'adr';
  if (file.startsWith('docs/incidents/')) return 'incident';
  return file.replace(/^docs\//, '').replace(/\.md$/, '').replace(/^(plan|test-matrix)-.*$/, '$1');
}

/** "Đã duyệt 2026-12-14 (Q1-Q6, ...)" -> "Đã duyệt" */
export function shortStatus(status) {
  return status
    .replace(/\*\*|`/g, '')
    .replace(/\d{4}-\d{2}-\d{2}/g, '')
    .split(/\s*(?:\(|,|;|—|–| - |\.\s)/)[0]
    .trim();
}

export const family = (model) => FAMILIES.find((name) => model?.toLowerCase().includes(name));

function nextStep(root, document) {
  if (hasPending(root)) return STEPS.pending;
  if (!document) return undefined;
  const kind = documentKind(document.name);
  const klass = statusClass(document.status);
  return STEPS.documents[kind]?.[klass];
}

function projectLine(root, lang, input, branch, width) {
  const text = TEXT[lang];
  const document = openIncident(root) ?? latestDocument(root);
  const step = nextStep(root, document);
  const current = family(input.model?.id) ?? family(input.model?.display_name);
  const next = step ? `${step.label[lang]}${step.model ? ` · ${step.model}` : ''}` : text.none;
  const warning = step?.model && current && current !== step.model ? ` ⚠ ${text.using} ${current}` : '';
  const doc = (limit) => (document ? `${clip(basename(document.name, '.md'), limit)} (${clip(shortStatus(document.status), 24)}) ` : '');
  const build = (docLimit, withBranch) =>
    ['cc', `${doc(docLimit)}→ ${next}${warning}`, ...(withBranch && branch ? [branch] : [])].join(' · ');

  for (const [limit, withBranch] of [[60, true], [60, false], [30, false], [12, false]]) {
    const line = build(limit, withBranch);
    if (widthOf(line) <= width) return line;
  }
  return clip(`cc · → ${next}${warning}`, width);
}

/** The status line text for the given input from Claude Code. */
export function render(input = {}, env = process.env) {
  const width = Number.parseInt(env.COLUMNS ?? '', 10) > 0 ? Number.parseInt(env.COLUMNS, 10) : 200;
  const dirs = [input.workspace?.project_dir, input.workspace?.current_dir, input.cwd, process.cwd()].filter((d) => typeof d === 'string' && d);
  let root;
  let manifest;
  for (const dir of dirs) {
    root = findProjectRoot(dir);
    manifest = root && readManifest(root);
    if (manifest) break;
  }
  const branch = readBranch(dirs[0] ?? process.cwd());
  if (manifest) return projectLine(root, manifest.lang, input, branch, width);
  const model = input.model?.display_name ?? input.model?.id;
  return clip([model, branch].filter(Boolean).join(' · ') || 'Claude', width);
}

const isEntry = () => {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
};

if (isEntry()) {
  let input = {};
  try {
    // Run by hand in a terminal there is no input and reading stdin would wait for ever.
    if (!process.stdin.isTTY) input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    // Empty or broken input: show what can be shown without it.
  }
  try {
    process.stdout.write(`${render(input && typeof input === 'object' ? input : {})}\n`);
  } catch {
    process.stdout.write('cc\n');
  }
}
