// Reads project state (document headers, git branch) without starting any process.
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

export const FINISHED = /^(approved|done|synced|implemented|superseded|completed|closed|đã duyệt|đã đóng|đã triển khai|đã đồng bộ|đã xong|hoàn thành|thay bằng)/i;

const list = (dir) => {
  try {
    return readdirSync(dir).map((name) => join(dir, name));
  } catch {
    return [];
  }
};

/** The "Status" value of a document header. Only the first 4 KB are read, so large documents are cheap. */
export function readStatus(file) {
  const buffer = Buffer.alloc(4096);
  const handle = openSync(file, 'r');
  try {
    const head = buffer.toString('utf8', 0, readSync(handle, buffer, 0, buffer.length, 0)).normalize('NFC').split('\n').slice(0, 10);
    for (const line of head) {
      const match = line.match(/^[-*\s]*(?:\*\*)?(?:Status|Trạng thái)(?:\*\*)?\s*:(?:\*\*)?\s*(.+)$/i);
      if (match) return match[1].trim();
    }
    return undefined;
  } finally {
    closeSync(handle);
  }
}

/** Candidate document files under docs/, newest first. `infra` also counts docs/infra.md. */
export function documentFiles(root, { infra = false } = {}) {
  const docs = join(root, 'docs');
  const pattern = infra
    ? /\/(prd|architecture|infra|adoption-report|backlog|plan-[^/]*|test-matrix-[^/]*)\.md$/
    : /\/(prd|architecture|adoption-report|backlog|plan-[^/]*|test-matrix-[^/]*)\.md$/;
  return [
    ...list(docs).filter((f) => pattern.test(f)),
    ...list(join(docs, 'adr')).filter((f) => f.endsWith('.md') && !f.endsWith('0000-template.md')),
    // An incident stays open until its postmortem is approved (status Closed).
    ...list(join(docs, 'incidents')).filter((f) => f.endsWith('.md')),
    // A postmortem is open until it is approved.
    ...list(join(docs, 'postmortems')).filter((f) => f.endsWith('.md')),
  ].flatMap((file) => {
    try {
      return [{ file, time: statSync(file).mtimeMs }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.time - a.time);
}

/** Documents with a filled-in status that are not finished, newest first. */
export function openDocuments(root) {
  return documentFiles(root).flatMap(({ file, time }) => {
    try {
      const value = readStatus(file);
      // A value with "|" is an unfilled template.
      if (!value || value.includes('|') || FINISHED.test(value)) return [];
      return [{ name: file.slice(root.length + 1), status: value, time }];
    } catch {
      return [];
    }
  });
}

/** The most recently edited document with a filled-in status, finished or not; reads at most `limit` files. */
export function latestDocument(root, limit = 50) {
  for (const { file, time } of documentFiles(root, { infra: true }).slice(0, limit)) {
    try {
      const value = readStatus(file);
      if (value && !value.includes('|')) return { name: file.slice(root.length + 1), status: value, time };
    } catch {
      // Unreadable: try the next one.
    }
  }
  return undefined;
}

/** The newest incident that is not closed yet, so a live incident is not hidden by a document edited later. */
export function openIncident(root) {
  const dir = join(root, 'docs', 'incidents');
  return list(dir)
    .filter((file) => file.endsWith('.md'))
    .flatMap((file) => {
      try {
        const status = readStatus(file);
        if (!status || status.includes('|') || FINISHED.test(status)) return [];
        return [{ name: file.slice(root.length + 1), status, time: statSync(file).mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.time - a.time)[0];
}

/** True when `.claude-stack/pending/` holds files left by "update" or "add". */
export function hasPending(root) {
  return list(join(root, '.claude-stack', 'pending')).length > 0;
}

/** Branch name, a short commit for a detached HEAD, or '' outside a repository. Reads .git directly. */
export function readBranch(start) {
  try {
    for (let dir = resolve(start); ; dir = dirname(dir)) {
      const dot = join(dir, '.git');
      if (existsSync(dot)) {
        let gitDir = dot;
        if (statSync(dot).isFile()) {
          // A worktree or submodule: ".git" is a file saying "gitdir: <path>".
          const target = readFileSync(dot, 'utf8').match(/^gitdir:\s*(.+)$/m)?.[1]?.trim();
          if (!target) return '';
          gitDir = isAbsolute(target) ? target : resolve(dir, target);
        }
        const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
        const ref = head.match(/^ref:\s*refs\/heads\/(.+)$/);
        // A reftable repository keeps this placeholder in HEAD; the real branch is in binary tables, not read here.
        if (ref) return ref[1] === '.invalid' ? '' : ref[1];
        return /^[0-9a-f]{7,}$/i.test(head) ? head.slice(0, 7) : '';
      }
      if (dir === dirname(dir)) return '';
    }
  } catch {
    return '';
  }
}
