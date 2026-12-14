#!/usr/bin/env node
// SessionStart: say where the project stands in at most three lines.
import { execFileSync } from 'node:child_process';
import { runHook } from './lib/hook.mjs';
import { findProjectRoot, readManifest } from './lib/manifest.mjs';
import { openDocuments } from './lib/project.mjs';

const MAX_CHARS = 400;
const TEXT = {
  en: { branch: 'branch', open: 'Open', none: 'no document is waiting', hint: 'Run /cc:next for the next step.' },
  vi: { branch: 'nhánh', open: 'Đang dở', none: 'không có tài liệu nào đang chờ', hint: 'Chạy /cc:next để biết bước tiếp theo.' },
};

function currentBranch(root) {
  try {
    return execFileSync('git', ['branch', '--show-current'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim();
  } catch {
    return '';
  }
}

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function message(cwd) {
  const root = findProjectRoot(cwd);
  const manifest = root && readManifest(root);
  if (!manifest) return undefined;
  const text = TEXT[manifest.lang];
  const branch = currentBranch(root);
  const [first, ...others] = openDocuments(root);
  const open = first
    ? `${text.open}: ${first.name} (${clip(first.status, 60)})${others.length ? ` +${others.length}` : ''}`
    : `${text.open}: ${text.none}`;
  const head = branch ? `cc-ai-stack · ${text.branch} ${clip(branch, 60)}` : 'cc-ai-stack';
  return clip([head, clip(open, 200), text.hint].join('\n'), MAX_CHARS);
}

await runHook(import.meta.url, (input) => message(input.cwd ?? process.cwd()));
