// Turns issues and merged pull requests into the process metrics. Pure: no GitHub, no disk.

export type Issue = { number: number; labels: string[]; body: string; createdAt: string; closedAt: string | null; notPlanned: boolean };
export type PullRequest = {
  number: number;
  title: string;
  branch: string;
  body: string;
  createdAt: string;
  mergedAt: string;
  firstCommitAt: string | null;
  files: string[];
  filesTruncated: boolean;
  /** Issues GitHub itself links as closed by this pull request. */
  closes: number[];
};
export type Data = {
  issues: Issue[];
  prs: PullRequest[];
  /** File names under docs/incidents and docs/postmortems, which start with their date; null when they are not there to read. */
  incidents: string[] | null;
  postmortems: { name: string; approved: boolean }[] | null;
  /** Why the notes are null. */
  notesOfOtherRepo?: boolean;
};
export type Period = { since: string; until: string };

export type Reason = 'noSizedTasks' | 'noLinkedPr' | 'noPrs' | 'noBugLabel' | 'noRegressionLabel' | 'noFixedBugs' | 'tooManyFiles'
  | 'noIncidentNotes' | 'noPostmortemNotes' | 'otherRepo';
export type Metric<T> = { value: T; reason: null } | { value: null; reason: Reason };
export type Spread = { median: number; p90: number; count: number };

export const SIZES = ['S', 'M', 'L'] as const;
export type Size = (typeof SIZES)[number];
type Kind = 'feat' | 'fix' | 'other';

export type Metrics = {
  period: Period;
  tasks: Metric<{ total: number; S: number; M: number; L: number }>;
  cycleDays: Record<Size, Metric<Spread>>;
  tasksWithoutPr: number;
  reviewDays: Metric<Spread>;
  pullRequests: Metric<{ total: number; feat: number; fix: number; other: number; fixShare: number | null; withoutIssue: number }>;
  leadDays: Record<'feat' | 'fix', Metric<Spread>>;
  bugs: Metric<{ total: number; production: number }>;
  regressions: Metric<{ count: number; tasks: number; ratio: number | null; causes: { pr: number; count: number }[] }>;
  bugsWithTest: Metric<{ withTest: number; total: number }>;
  incidents: Metric<number>;
  postmortems: Metric<{ total: number; approved: number }>;
};

const DAY = 86_400_000;
const has = <T>(value: T): Metric<T> => ({ value, reason: null });
const lacks = (reason: Reason): { value: null; reason: Reason } => ({ value: null, reason });
const round = (n: number): number => Math.round(n * 10_000) / 10_000;

function spread(days: number[], reason: Reason): Metric<Spread> {
  if (!days.length) return lacks(reason);
  const sorted = [...days].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(middle)]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
  return has({ median: round(median), p90: round(sorted[Math.ceil(sorted.length * 0.9) - 1]!), count: sorted.length });
}

const between = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / DAY;

const TEST_FILE = [
  /(^|\/)(test|tests|__tests__|e2e|spec)\//,
  /\.(test|spec|e2e-spec)\.[a-z]+$/,
  /_test\.(go|py)$/,
  /(^|\/)test_[^/]+\.py$/,
  /[a-z0-9](Test|Tests|IT)\.(java|kt)$/,
  /(^|\/)[A-Z]+IT\.(java|kt)$/,
];
const isTest = (file: string): boolean => TEST_FILE.some((pattern) => pattern.test(file));

function kindOf(pr: PullRequest): Kind {
  const prefix = pr.branch.match(/^([a-z]+)\//)?.[1];
  // A conventional title only counts when the branch says nothing.
  const word = ['feat', 'feature', 'fix', 'bugfix', 'hotfix', 'chore', 'docs', 'ci', 'test', 'refactor'].includes(prefix ?? '')
    ? prefix
    : pr.title.match(/^(feat|fix)(\([^)]*\))?!?:/i)?.[1]?.toLowerCase();
  if (word === 'feat' || word === 'feature') return 'feat';
  return word === 'fix' || word === 'bugfix' || word === 'hotfix' ? 'fix' : 'other';
}

/** GitHub only links pull requests into the default branch, so the closing keywords of the body count too. */
function closedBy(pr: PullRequest): Set<number> {
  const body = pr.body.replace(/<!--[\s\S]*?-->/g, '');
  const written = [...body.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)/gi)].map((m) => Number(m[1]));
  return new Set([...pr.closes, ...written]);
}

/** The period covers both days entirely, in the local time of whoever runs the command. */
function range({ since, until }: Period): (iso: string | null) => boolean {
  const from = new Date(`${since}T00:00:00`).getTime();
  const end = new Date(`${until}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return (iso) => iso !== null && Date.parse(iso) >= from && Date.parse(iso) < end.getTime();
}

export function compute(data: Data, period: Period): Metrics {
  const inPeriod = range(period);
  const dated = (name: string) => name.slice(0, 10) >= period.since && name.slice(0, 10) <= period.until;
  const closed = data.issues.filter((i) => !i.notPlanned && inPeriod(i.closedAt));
  const merged = data.prs.filter((p) => inPeriod(p.mergedAt));

  // A task may have been finished by a pull request merged outside the period, so all of them count.
  const prsOf = new Map<number, PullRequest[]>();
  for (const pr of data.prs) for (const issue of closedBy(pr)) prsOf.set(issue, [...(prsOf.get(issue) ?? []), pr]);

  const tasks = closed.flatMap((issue) => {
    const size = SIZES.find((s) => issue.labels.includes(`size:${s}`));
    return size ? [{ size, prs: prsOf.get(issue.number) ?? [] }] : [];
  });
  const count = (size: Size) => tasks.filter((t) => t.size === size).length;
  const cycle = (size: Size) =>
    spread(
      tasks
        .filter((t) => t.size === size && t.prs.length)
        .map((t) => {
          const start = Math.min(...t.prs.map((p) => Date.parse(p.firstCommitAt ?? p.createdAt)));
          const end = Math.max(...t.prs.map((p) => Date.parse(p.mergedAt)));
          return (end - start) / DAY;
        }),
      tasks.some((t) => t.size === size) ? 'noLinkedPr' : 'noSizedTasks',
    );

  const kinds = merged.map((pr) => ({ pr, kind: kindOf(pr) }));
  const ofKind = (kind: Kind) => kinds.filter((k) => k.kind === kind);
  const lead = (kind: Kind) =>
    spread(ofKind(kind).map(({ pr }) => between(pr.firstCommitAt ?? pr.createdAt, pr.mergedAt)), 'noPrs');

  const isBug = (i: Issue) => i.labels.includes('bug') || i.labels.includes('type:bug');
  // A label that exists but was never put on an issue (GitHub ships `bug`, backlog sync creates the others) records nothing.
  const bugsAreLabelled = data.issues.some(isBug);
  const regressionsAreLabelled = data.issues.some((i) => i.labels.includes('regression'));
  const newBugs = data.issues.filter((i) => isBug(i) && !i.notPlanned && inPeriod(i.createdAt));

  const regressed = data.issues.filter((i) => i.labels.includes('regression') && !i.notPlanned && inPeriod(i.createdAt));
  const causes = new Map<number, number>();
  for (const issue of regressed) {
    for (const match of issue.body.matchAll(/^\s*regressed-by:\s*#(\d+)/gim)) causes.set(Number(match[1]), (causes.get(Number(match[1])) ?? 0) + 1);
  }

  const withPr = closed.filter(isBug).map((issue) => prsOf.get(issue.number) ?? []).filter((prs) => prs.length);
  const fixed = withPr.flatMap((prs) => {
    const tested = prs.some((p) => p.files.some(isTest));
    // With more files than were read, "no test" would be a guess.
    return tested || !prs.some((p) => p.filesTruncated) ? [tested] : [];
  });

  return {
    period,
    tasks: tasks.length ? has({ total: tasks.length, S: count('S'), M: count('M'), L: count('L') }) : lacks('noSizedTasks'),
    cycleDays: { S: cycle('S'), M: cycle('M'), L: cycle('L') },
    tasksWithoutPr: tasks.filter((t) => !t.prs.length).length,
    reviewDays: spread(merged.map((p) => between(p.createdAt, p.mergedAt)), 'noPrs'),
    pullRequests: merged.length
      ? has({
          total: merged.length,
          feat: ofKind('feat').length,
          fix: ofKind('fix').length,
          other: ofKind('other').length,
          // Without a single feat or fix there is no naming to go by.
          fixShare: ofKind('feat').length + ofKind('fix').length ? round(ofKind('fix').length / merged.length) : null,
          withoutIssue: merged.filter((p) => !closedBy(p).size).length,
        })
      : lacks('noPrs'),
    leadDays: { feat: lead('feat'), fix: lead('fix') },
    bugs: bugsAreLabelled ? has({ total: newBugs.length, production: newBugs.filter((i) => i.labels.includes('prod')).length }) : lacks('noBugLabel'),
    regressions: regressionsAreLabelled
      ? has({
          count: regressed.length,
          tasks: tasks.length,
          ratio: tasks.length ? round(regressed.length / tasks.length) : null,
          causes: [...causes].map(([pr, n]) => ({ pr, count: n })).sort((a, b) => b.count - a.count || a.pr - b.pr).slice(0, 5),
        })
      : lacks('noRegressionLabel'),
    bugsWithTest: fixed.length ? has({ withTest: fixed.filter(Boolean).length, total: fixed.length }) : lacks(withPr.length ? 'tooManyFiles' : 'noFixedBugs'),
    incidents: data.incidents ? has(data.incidents.filter(dated).length) : lacks(data.notesOfOtherRepo ? 'otherRepo' : 'noIncidentNotes'),
    postmortems: data.postmortems
      ? has({ total: data.postmortems.filter((p) => dated(p.name)).length, approved: data.postmortems.filter((p) => p.approved && dated(p.name)).length })
      : lacks(data.notesOfOtherRepo ? 'otherRepo' : 'noPostmortemNotes'),
  };
}
