import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { clip, documentKind, render, shortStatus, widthOf } from '../../statusline/statusline.mjs';
import { openDocuments, readBranch } from '../scripts/lib/project.mjs';

const temp = [];
after(() => temp.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const MANIFEST = '.claude-stack/project.yaml';
const manifest = (lang = 'en') => `schemaVersion: 1\nname: x\nai:\n  lang: ${lang}\n`;

function project(files = {}, { lang = 'en', git = 'ref: refs/heads/feat/x\n' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cc-sl-'));
  temp.push(root);
  const all = { [MANIFEST]: manifest(lang), ...(git === null ? {} : { '.git/HEAD': git }), ...files };
  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

const doc = (status, label = 'Status') => `# T\n\n- **${label}:** ${status}\n`;
const run = (root, model = 'claude-sonnet-5-5', env = {}) =>
  render({ model: { id: model, display_name: 'M' }, workspace: { project_dir: root } }, { COLUMNS: '200', ...env });

describe('statusline: next step', () => {
  it('[C-SL-01] a draft plan newest', () => {
    const root = project({ 'docs/plan-x.md': doc('Draft') }, { lang: 'en' });
    assert.equal(run(root, 'claude-opus-5-5'), 'cc · plan-x (Draft) → approve the plan · opus · feat/x');
  });

  it('[C-SL-02] approved plan while on opus warns', () => {
    const root = project({ 'docs/plan-x.md': doc('Đã duyệt 2026-12-14 (Q1–Q6)', 'Trạng thái') }, { lang: 'vi' });
    assert.equal(run(root, 'claude-opus-5-5'), 'cc · plan-x (Đã duyệt) → triển khai · sonnet ⚠ đang opus · feat/x');
  });

  it('[C-SL-03] no warning when the model matches', () => {
    const root = project({ 'docs/plan-x.md': doc('Approved') });
    assert.ok(!run(root, 'claude-sonnet-5-5').includes('⚠'));
  });

  it('[C-SL-04] picks the newest file and skips unfilled templates', () => {
    const root = project({
      'docs/prd.md': doc('Approved'),
      'docs/plan-old.md': doc('Draft'),
      'docs/plan-template.md': doc('Draft | Approved'),
    });
    utimesSync(join(root, 'docs/plan-old.md'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    utimesSync(join(root, 'docs/prd.md'), new Date(2021, 1, 1), new Date(2021, 1, 1));
    assert.match(run(root), /^cc · prd \(Approved\) → architecture · opus/);
  });

  it('[C-SL-05] no documents', () => {
    assert.equal(run(project()), 'cc · → /cc:next · feat/x');
  });

  it('[C-SL-06] pending files win', () => {
    const root = project({ 'docs/plan-x.md': doc('Draft'), '.claude-stack/pending/a.md': 'x' });
    assert.match(run(root, 'claude-sonnet-5-5'), /→ resolve update\/add conflicts · sonnet/);
  });

  it('[C-SL-07] labels follow ai.lang and Vietnamese statuses are NFC', () => {
    const decomposed = 'Đã duyệt'.normalize('NFD');
    const vi = project({ 'docs/prd.md': doc(decomposed, 'Trạng thái') }, { lang: 'vi' });
    assert.match(run(vi), /prd \(Đã duyệt\) → kiến trúc · opus/);
    assert.ok(run(vi).includes('Đã duyệt'.normalize('NFC')));
    assert.match(run(project({ 'docs/prd.md': doc('Approved') })), /→ architecture · opus/);
  });

  it('maps every document kind and status class', () => {
    assert.equal(documentKind('docs/adr/0001-x.md'), 'adr');
    assert.equal(documentKind('docs/test-matrix-a.md'), 'test-matrix');
    assert.equal(documentKind('docs/infra.md'), 'infra');
    assert.match(run(project({ 'docs/infra.md': doc('Approved') })), /→ scaffold · sonnet/);
    assert.match(run(project({ 'docs/backlog.md': doc('Synced') })), /→ first task · opus/);
    assert.match(run(project({ 'docs/plan-x.md': doc('Implemented') })), /→ review \+ PR · sonnet/);
    // No row for a superseded plan: fall back to /cc:next.
    assert.match(run(project({ 'docs/plan-x.md': doc('Superseded by plan-y') })), /→ \/cc:next/);
  });

  it('shortens a status', () => {
    assert.equal(shortStatus('Đã duyệt 2026-12-14 (Q1–Q6 theo đề xuất). Chưa triển khai'), 'Đã duyệt');
    assert.equal(shortStatus('**Draft**, waiting'), 'Draft');
  });
});

describe('statusline: outside a project and bad input', () => {
  it('[C-SL-08] model and branch outside a cc-ai-stack project', () => {
    const root = project({}, { git: 'ref: refs/heads/main\n' });
    rmSync(join(root, MANIFEST));
    const input = { model: { id: 'claude-opus-5-5', display_name: 'Opus 5.5' }, workspace: { project_dir: root } };
    assert.equal(render(input, { COLUMNS: '80' }), 'Opus 5.5 · main');
  });

  it('[C-SL-11] empty, broken or partial input still prints', () => {
    const script = fileURLToPath(new URL('../../statusline/statusline.mjs', import.meta.url));
    for (const input of ['', '{not json', '{}', 'null', '[1]']) {
      const result = spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
      assert.equal(result.status, 0);
      assert.ok(result.stdout.trim().length > 0, `empty output for ${JSON.stringify(input)}`);
    }
    const root = project({ 'docs/plan-x.md': doc('Draft') });
    assert.match(render({ workspace: { project_dir: root } }, {}), /^cc · plan-x \(Draft\)/);
  });

  it('[C-SL-12] broken manifest and unreadable docs do not throw', () => {
    const broken = project({ [MANIFEST]: '::: not yaml' });
    assert.match(render({ workspace: { project_dir: broken }, model: { display_name: 'Opus' } }, {}), /^Opus/);
    const noDocs = project({ 'docs': 'a file, not a directory' });
    assert.equal(run(noDocs), 'cc · → /cc:next · feat/x');
  });
});

describe('statusline: branch', () => {
  it('[C-SL-09] regular, detached, worktree and no repository', () => {
    assert.equal(readBranch(project()), 'feat/x');
    assert.equal(readBranch(project({}, { git: '0123456789abcdef0123456789abcdef01234567\n' })), '0123456');
    const main = project();
    const worktree = project({ '.git': 'gitdir: ../wt-git\n' }, { git: null });
    mkdirSync(join(worktree, '../wt-git'), { recursive: true });
    writeFileSync(join(worktree, '../wt-git/HEAD'), 'ref: refs/heads/side\n');
    temp.push(join(worktree, '../wt-git'));
    assert.equal(readBranch(worktree), 'side');
    assert.equal(readBranch(join(main, 'docs')), 'feat/x');
  });

  it('[RT-01] shows no branch for a reftable repository rather than its placeholder', () => {
    assert.equal(readBranch(project({}, { git: 'ref: refs/heads/.invalid\n' })), '');
  });

  it('a broken .git file gives no branch', () => {
    assert.equal(readBranch(project({ '.git': 'nonsense' }, { git: null })), '');
  });
});

describe('statusline: width', () => {
  it('[C-SL-10] never exceeds COLUMNS and drops the branch first', () => {
    const root = project({ 'docs/plan-a-very-long-document-name-that-keeps-going-and-going-forever.md': doc('Approved') });
    for (const columns of [40, 80, 200]) {
      const line = run(root, 'claude-opus-5-5', { COLUMNS: String(columns) });
      assert.ok(line.length <= columns, `${columns}: ${line.length} ${line}`);
    }
    const mid = run(root, 'claude-opus-5-5', { COLUMNS: '110' });
    assert.ok(!mid.includes('feat/x'));
    assert.ok(mid.includes('⚠'));
    assert.ok(run(root, 'claude-opus-5-5', { COLUMNS: '200' }).endsWith('feat/x'));
  });
});

describe('statusline: width in terminal columns', () => {
  it('counts CJK and emoji as two columns and combining marks as none', () => {
    assert.equal(widthOf('abc'), 3);
    assert.equal(widthOf('日本語'), 6);
    assert.equal(widthOf('🚀'), 2);
    assert.equal(widthOf('e\u0301'), 1);
    assert.equal(widthOf('đang thực hiện'), 14);
  });

  it('clips by columns and never splits a wide character', () => {
    assert.equal(clip('abcdef', 4), 'abc…');
    assert.equal(clip('日本語日本語', 7), '日本語…');
    assert.equal(clip('日本語日本語', 6), '日本…');
    assert.equal(clip('abc', 0), '');
    assert.equal(clip('日本', 4), '日本');
  });

  it('[C-SL-10] a CJK document name does not push the line past COLUMNS', () => {
    const root = project({ 'docs/plan-日本語日本語日本語日本語日本語日本語.md': doc('Approved') });
    for (const columns of [40, 60, 80, 200]) {
      const line = run(root, 'claude-opus-5-5', { COLUMNS: String(columns) });
      assert.ok(widthOf(line) <= columns, `${columns}: ${widthOf(line)} ${line}`);
    }
  });
});

describe('steps.json follows transitions.md', () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const rows = read('../../skills/next/references/transitions.md')
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()));
  const steps = JSON.parse(read('../../statusline/steps.json'));
  const entries = [steps.pending, ...Object.values(steps.documents).flatMap((byStatus) => Object.values(byStatus))];

  it('[C-SL-13] each entry has a row with the same trigger, command and model', () => {
    for (const entry of entries) {
      const row = rows.find((cells) => cells[0].startsWith(entry.from));
      assert.ok(row, `no transitions.md row starts with "${entry.from}"`);
      assert.ok(row[2].split(/\s/)[0] === entry.model, `${entry.from}: model ${row[2]} != ${entry.model}`);
      if (entry.command) assert.ok(row[4].includes(entry.command), `${entry.from}: command ${row[4]} lacks ${entry.command}`);
      assert.ok(entry.label.en && entry.label.vi);
    }
  });
});

describe('incidents', () => {
  it('[C-HOOK-01] an open incident is an open document, a closed one is not', () => {
    const root = project({ 'docs/incidents/2026-12-14-login.md': doc('Đang xử lý', 'Trạng thái'), 'docs/incidents/old.md': doc('Closed') });
    utimesSync(join(root, 'docs/incidents/old.md'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    assert.deepEqual(openDocuments(root).map((d) => d.name), ['docs/incidents/2026-12-14-login.md']);
    assert.match(run(root), /→ contain and restore · opus/);
  });

  it('a stable incident points at the postmortem and stays open', () => {
    const root = project({ 'docs/incidents/x.md': doc('Stable') });
    assert.equal(openDocuments(root).length, 1);
    assert.match(run(root, 'claude-opus-5-5'), /→ postmortem · opus/);
    assert.match(run(project({ 'docs/incidents/x.md': doc('Đã đóng', 'Trạng thái') })), /→ \/cc:next/);
  });
});

describe('incidents and postmortems stay visible', () => {
  it('an open incident wins over a document edited later', () => {
    const root = project({ 'docs/incidents/x.md': doc('In progress'), 'docs/plan-x.md': doc('Draft') });
    utimesSync(join(root, 'docs/incidents/x.md'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    assert.match(run(root, 'claude-opus-5-5'), /^cc · x \(In progress\) → contain and restore · opus/);
    writeFileSync(join(root, 'docs/incidents/x.md'), doc('Closed'));
    utimesSync(join(root, 'docs/incidents/x.md'), new Date(2020, 1, 1), new Date(2020, 1, 1));
    assert.match(run(root, 'claude-opus-5-5'), /^cc · plan-x/);
  });

  it('a postmortem is open until approved', () => {
    const root = project({ 'docs/postmortems/a.md': doc('Draft'), 'docs/postmortems/b.md': doc('Đã duyệt', 'Trạng thái') });
    assert.deepEqual(openDocuments(root).map((d) => d.name), ['docs/postmortems/a.md']);
  });
});

describe('session-start still sees open documents', () => {
  it('[C-SLI-10] skips finished documents and templates, newest first', () => {
    const root = project({ 'docs/plan-a.md': doc('Draft'), 'docs/plan-b.md': doc('Approved'), 'docs/plan-c.md': doc('A | B'), 'docs/infra.md': doc('Draft') });
    assert.deepEqual(openDocuments(root).map((d) => d.name), ['docs/plan-a.md']);
  });
});

describe('statusline performance', () => {
  it('[C-SL-14] 50 documents render in well under 100 ms (in process)', () => {
    const files = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`docs/plan-${i}.md`, doc('Approved')]));
    const root = project(files);
    run(root);
    const times = Array.from({ length: 200 }, () => {
      const start = process.hrtime.bigint();
      run(root);
      return Number(process.hrtime.bigint() - start) / 1e6;
    }).sort((a, b) => a - b);
    assert.ok(times[Math.floor(times.length * 0.95)] < 20, `p95 ${times[190]} ms`);
  });
});
