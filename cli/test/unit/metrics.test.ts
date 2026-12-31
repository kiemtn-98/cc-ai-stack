import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GhRunner } from '../../src/backlog/gh';
import { metrics } from '../../src/commands/metrics';
import { compute, type Data, type Issue, type PullRequest } from '../../src/metrics/compute';
import en from '../../src/i18n/en.json';
import vi_ from '../../src/i18n/vi.json';
import { tempDir } from './helpers';

/** Local time, like the dates the user types. */
const at = (day: number, hour = 12, month = 12) => new Date(2026, month - 1, day, hour).toISOString();
const PERIOD = { since: '2026-12-01', until: '2026-12-31' };

const issue = (number: number, labels: string[], extra: Partial<Issue> = {}): Issue => ({
  number, labels, body: '', createdAt: at(1), closedAt: at(20), notPlanned: false, ...extra,
});
const pr = (number: number, extra: Partial<PullRequest> = {}): PullRequest => ({
  number, title: `PR ${number}`, branch: `feat/x-${number}`, body: '', createdAt: at(10), mergedAt: at(11),
  firstCommitAt: at(9), files: [], filesTruncated: false, closes: [], ...extra,
});
const data = (extra: Partial<Data> = {}): Data => ({
  issues: [], prs: [], incidents: [], postmortems: [], ...extra,
});

describe('metrics compute', () => {
  it('[C-MET-01] counts done tasks by size and measures cycle, review and lead time', () => {
    const result = compute(
      data({
        issues: [issue(1, ['size:S']), issue(2, ['size:M']), issue(3, ['size:M']), issue(4, ['size:L']), issue(5, ['size:S'], { notPlanned: true }), issue(6, ['size:S'], { closedAt: null })],
        prs: [
          pr(11, { closes: [1], firstCommitAt: at(10), createdAt: at(10), mergedAt: at(11) }),
          pr(12, { closes: [2], firstCommitAt: at(10), createdAt: at(11), mergedAt: at(12) }),
          pr(13, { body: 'Closes #3', branch: 'fix/y', firstCommitAt: at(10), createdAt: at(12), mergedAt: at(14) }),
          // Two PRs for one task: from the first commit of the earliest to the merge of the last.
          pr(14, { closes: [4], firstCommitAt: at(2), createdAt: at(2), mergedAt: at(3) }),
          pr(15, { body: 'fixes: #4', firstCommitAt: at(5), createdAt: at(5), mergedAt: at(12) }),
        ],
      }),
      PERIOD,
    );
    expect(result.tasks.value).toEqual({ total: 4, S: 1, M: 2, L: 1 });
    expect(result.cycleDays.S.value).toEqual({ median: 1, p90: 1, count: 1 });
    expect(result.cycleDays.M.value).toEqual({ median: 3, p90: 4, count: 2 });
    expect(result.cycleDays.L.value).toEqual({ median: 10, p90: 10, count: 1 });
    expect(result.reviewDays.value).toEqual({ median: 1, p90: 7, count: 5 });
    expect(result.pullRequests.value).toMatchObject({ total: 5, feat: 4, fix: 1, other: 0, fixShare: 0.2 });
  });

  it('[C-MET-02] a task without a linked PR and a PR without an issue are reported, not guessed', () => {
    const result = compute(data({ issues: [issue(1, ['size:S'])], prs: [pr(11), pr(12, { body: '<!-- Closes #1 -->' })] }), PERIOD);
    expect(result.cycleDays.S).toEqual({ value: null, reason: 'noLinkedPr' });
    expect(result.tasksWithoutPr).toBe(1);
    expect(result.pullRequests.value?.withoutIssue).toBe(2);
  });

  it('[C-MET-03] a label no issue ever carried gives no figure, not 0', () => {
    const tasks = [issue(1, ['size:S'])];
    const unused = compute(data({ issues: tasks }), PERIOD);
    expect(unused.regressions).toEqual({ value: null, reason: 'noRegressionLabel' });
    expect(unused.bugs).toEqual({ value: null, reason: 'noBugLabel' });
    // Used before the period: none in it is a real zero.
    const old = issue(2, ['bug', 'regression'], { createdAt: at(1, 12, 1), closedAt: null });
    expect(compute(data({ issues: [...tasks, old] }), PERIOD).regressions.value).toMatchObject({ count: 0, ratio: 0 });
    expect(compute(data({ issues: [old] }), PERIOD).regressions.value).toMatchObject({ count: 0, ratio: null });
    expect(compute(data({ issues: [old] }), PERIOD).bugs.value).toEqual({ total: 0, production: 0 });
  });

  it('[C-MET-16] each missing figure gives its own true reason', () => {
    const none = compute(data(), PERIOD);
    expect(none.cycleDays.S).toEqual({ value: null, reason: 'noSizedTasks' });
    const large = compute(data({ issues: [issue(1, ['size:L'])] }), PERIOD);
    expect([large.cycleDays.S.reason, large.cycleDays.L.reason]).toEqual(['noSizedTasks', 'noLinkedPr']);
    const truncated = compute(data({ issues: [issue(7, ['bug'])], prs: [pr(1, { closes: [7], filesTruncated: true })] }), PERIOD);
    expect(truncated.bugsWithTest).toEqual({ value: null, reason: 'tooManyFiles' });
    const noNotes = compute(data({ incidents: null, postmortems: null }), PERIOD);
    expect([noNotes.incidents, noNotes.postmortems]).toEqual([{ value: null, reason: 'noIncidentNotes' }, { value: null, reason: 'noPostmortemNotes' }]);
  });

  it('[C-MET-17] a few minutes are not zero days', () => {
    const quick = pr(1, { firstCommitAt: at(10), createdAt: at(10), mergedAt: new Date(2026, 11, 10, 12, 5).toISOString() });
    const result = compute(data({ prs: [quick] }), PERIOD);
    expect(result.reviewDays.value?.median).toBeGreaterThan(0);
  });

  it('[C-MET-04] the period includes the whole first and last day, in local time', () => {
    const inside = [new Date(2026, 11, 1, 0, 0), new Date(2026, 11, 31, 23, 59, 59)];
    const outside = [new Date(2026, 10, 30, 23, 59, 59), new Date(2027, 0, 1, 0, 0)];
    const issues = [...inside, ...outside].map((d, i) => issue(i + 1, ['size:S'], { closedAt: d.toISOString() }));
    const result = compute(data({ issues, incidents: ['2026-12-01-a', '2026-12-31-b', '2026-11-30-c', '2027-01-01-d'] }), PERIOD);
    expect(result.tasks.value?.total).toBe(2);
    expect(result.incidents.value).toBe(2);
  });

  it('[C-MET-11] counts bugs, their cause and whether the fix came with a test', () => {
    const result = compute(
      data({
        issues: [
          issue(1, ['size:S']),
          issue(2, ['size:M']),
          issue(7, ['bug', 'prod']),
          issue(8, ['type:bug', 'regression'], { body: 'Regressed-by: #11' }),
          issue(9, ['bug', 'regression'], { body: 'regressed-by: #11' }),
        ],
        prs: [
          pr(21, { branch: 'fix/a', closes: [7], files: ['src/a.ts', 'src/a.test.ts'] }),
          pr(22, { branch: 'fix/b', closes: [8], files: ['api/routes.go'] }),
          // Too many files to have seen them all: unknown, not "no test".
          pr(23, { branch: 'fix/c', closes: [9], files: ['src/b.ts'], filesTruncated: true }),
        ],
      }),
      PERIOD,
    );
    expect(result.bugs.value).toEqual({ total: 3, production: 1 });
    expect(result.regressions.value).toEqual({ count: 2, tasks: 2, ratio: 1, causes: [{ pr: 11, count: 2 }] });
    expect(result.bugsWithTest.value).toEqual({ withTest: 1, total: 2 });
  });

  it('[C-MET-12] recognises test files of every supported stack', () => {
    const files = ['apps/web/e2e/a.spec.ts', 'apps/api/test/a.e2e-spec.ts', 'internal/a_test.go', 'tests/test_a.py', 'src/test/java/ATest.java', 'src/AIT.java', 'src/__tests__/a.tsx'];
    for (const file of files) {
      const result = compute(data({ issues: [issue(7, ['bug'])], prs: [pr(1, { closes: [7], files: [file] })] }), PERIOD);
      expect(result.bugsWithTest.value, file).toEqual({ withTest: 1, total: 1 });
    }
    for (const file of ['src/contest.ts', 'src/latest/a.ts', 'docs/test-plan.md', 'src/Commit.java']) {
      const result = compute(data({ issues: [issue(7, ['bug'])], prs: [pr(1, { closes: [7], files: [file] })] }), PERIOD);
      expect(result.bugsWithTest.value, file).toEqual({ withTest: 0, total: 1 });
    }
  });

  it('[C-MET-13] the kind of a PR comes from the branch, else from the title', () => {
    const prs = [
      pr(1, { branch: 'feature/a' }),
      pr(2, { branch: 'hotfix/b' }),
      pr(3, { branch: 'patch-1', title: 'fix(api)!: x' }),
      pr(4, { branch: 'docs/c', title: 'feat: ignored' }),
    ];
    const result = compute(data({ prs }), PERIOD);
    expect(result.pullRequests.value).toMatchObject({ feat: 1, fix: 2, other: 1, fixShare: 0.5 });
    expect(compute(data({ prs: [pr(1, { branch: 'patch-1' })] }), PERIOD).pullRequests.value?.fixShare).toBeNull();
    expect(compute(data(), PERIOD).pullRequests).toEqual({ value: null, reason: 'noPrs' });
    expect(compute(data(), PERIOD).reviewDays).toEqual({ value: null, reason: 'noPrs' });
    expect(compute(data(), PERIOD).tasks).toEqual({ value: null, reason: 'noSizedTasks' });
  });
});

type Fake = { calls: string[][]; run: GhRunner };
function fakeGh({ ready = true, issues = [] as object[], prs = [] as object[] } = {}): Fake {
  const calls: string[][] = [];
  const out = (stdout: string) => ({ stdout, stderr: '', exitCode: 0 });
  return {
    calls,
    run: async (args) => {
      calls.push(args);
      if (args[0] === 'auth') return { stdout: '', stderr: '', exitCode: ready ? 0 : 1 };
      const query = args.find((a) => a.startsWith('query=')) ?? '';
      return out((query.includes('pullRequests(') ? prs : issues).map((n) => JSON.stringify(n)).join('\n'));
    },
  };
}
const ISSUE = { number: 1, body: null, createdAt: at(1), closedAt: at(20), stateReason: 'COMPLETED', labels: { nodes: [{ name: 'size:S' }] } };
const PR = {
  number: 11, title: 'feat: a', body: '', headRefName: 'feat/a', createdAt: at(10), mergedAt: at(11),
  commits: { nodes: [{ commit: { authoredDate: at(9) } }] },
  files: { totalCount: 1, nodes: [{ path: 'a.ts' }] },
  closingIssuesReferences: { nodes: [{ number: 1, repository: { nameWithOwner: 'Acme/App' } }, { number: 99, repository: { nameWithOwner: 'other/repo' } }] },
};

describe('metrics command', () => {
  let output: string[] = [];
  beforeEach(() => {
    output = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
  });
  afterEach(() => vi.restoreAllMocks());

  const run = (gh: Fake, extra: object = {}) => metrics({ dir: tempDir(), repo: 'acme/app', lang: 'en', today: '2026-12-31', gh: gh.run, ...extra });

  it('[C-MET-07] --json has a stable shape and covers the last 90 days', async () => {
    expect(await run(fakeGh({ issues: [ISSUE], prs: [PR] }), { json: true })).toBe(0);
    expect(JSON.parse(output.join('\n'))).toMatchSnapshot();
  });

  it('[C-MET-08] prints the table in English and Vietnamese, with the same message keys', async () => {
    await run(fakeGh({ issues: [ISSUE], prs: [PR] }));
    expect(output.join('\n')).toContain('Tasks done: 1 (S 1 · M 0 · L 0)');
    expect(output.join('\n')).toContain('S 2.0 days');
    output = [];
    await run(fakeGh({ issues: [ISSUE], prs: [PR] }), { lang: 'vi' });
    expect(output.join('\n')).toContain('Task đã xong: 1 (S 1 · M 0 · L 0)');
    expect(output.join('\n')).toContain('S 2,0 ngày');
    output = [];
    await run(fakeGh(), { lang: 'vi' });
    expect(output.join('\n')).toContain('không đủ dữ liệu');
    expect(output.join('\n')).not.toContain('metrics.');
    const keys = (messages: object) => Object.keys(messages).filter((k) => k.startsWith('metrics.')).sort();
    expect(keys(vi_)).toEqual(keys(en));
  });

  it('[C-MET-05] says what to do when gh is missing or not logged in', async () => {
    await expect(run(fakeGh({ ready: false }))).rejects.toThrow(/gh auth login/);
  });

  it('[C-MET-09] only reads: no gh write and no file in the project', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'docs/incidents'), { recursive: true });
    mkdirSync(join(dir, 'docs/postmortems'), { recursive: true });
    writeFileSync(join(dir, 'docs/incidents/2026-12-05-down.md'), '# x\n');
    writeFileSync(join(dir, 'docs/postmortems/2026-12-06-down.md'), '# x\n\n- **Trạng thái:** Đã duyệt\n');
    writeFileSync(join(dir, 'docs/postmortems/2026-12-07-b.md'), '# x\n\n- **Status:** Draft\n');
    const before = readdirSync(dir, { recursive: true }).sort();
    const gh = fakeGh();
    await run(gh, { dir, json: true });
    expect(readdirSync(dir, { recursive: true }).sort()).toEqual(before);
    expect(gh.calls.map((c) => c.slice(0, 2).join(' '))).toEqual(['auth status', 'api graphql', 'api graphql']);
    expect(gh.calls.flat().join(' ')).not.toContain('mutation');
    expect(JSON.parse(output.join('\n'))).toMatchObject({ incidents: { value: 1 }, postmortems: { value: { total: 2, approved: 1 } } });
  });

  it('[C-MET-06] follows every page, so large repositories are not cut off', async () => {
    const gh = fakeGh();
    await run(gh);
    for (const call of gh.calls.filter((c) => c[0] === 'api')) {
      expect(call).toContain('--paginate');
      // gh can only page when the query takes the cursor and reports it.
      expect(call.join(' ')).toContain('after: $endCursor');
      expect(call.join(' ')).toContain('pageInfo { hasNextPage endCursor }');
    }
  });

  it('[C-MET-18] does not mix the local incident notes into another repository', async () => {
    const dir = tempDir();
    mkdirSync(join(dir, 'docs/incidents'), { recursive: true });
    writeFileSync(join(dir, 'docs/incidents/2026-12-05-down.md'), '# x\n');
    await execa('git', ['init', '-q'], { cwd: dir });
    await execa('git', ['remote', 'add', 'origin', 'git@github.com:Acme/App.git'], { cwd: dir });
    await run(fakeGh(), { dir, json: true });
    expect(JSON.parse(output.join('\n')).incidents).toEqual({ value: 1, reason: null });
    output = [];
    await run(fakeGh(), { dir, json: true, repo: 'other/x' });
    expect(JSON.parse(output.join('\n')).incidents).toEqual({ value: null, reason: 'otherRepo' });
    output = [];
    // Without --repo, the remote decides.
    await run(fakeGh(), { dir, json: true, repo: undefined });
    expect(JSON.parse(output.join('\n')).repo).toBe('Acme/App');
  });

  it('[C-MET-14] rejects a bad period or repository', async () => {
    await expect(run(fakeGh(), { since: '12/01/2026' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(run(fakeGh(), { since: '2026-02-30' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(run(fakeGh(), { since: '2026-12-31', until: '2026-12-01' })).rejects.toThrow(/after/);
    await expect(run(fakeGh(), { repo: 'nope' })).rejects.toThrow(/--repo/);
  });
});
