// Reads what the metrics need: issues and merged pull requests from GitHub, incident notes from docs/. Never writes.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { output, type GhRunner } from '../backlog/gh';
import type { Data, Issue, PullRequest } from './compute';

const ISSUES = `query($owner: String!, $name: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 100, after: $endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes { number body createdAt closedAt stateReason labels(first: 30) { nodes { name } } }
    }
  }
}`;

const PULL_REQUESTS = `query($owner: String!, $name: String!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, first: 50, after: $endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title body headRefName createdAt mergedAt
        commits(first: 1) { nodes { commit { authoredDate } } }
        files(first: 100) { totalCount nodes { path } }
        closingIssuesReferences(first: 20) { nodes { number repository { nameWithOwner } } }
      }
    }
  }
}`;

type IssueNode = { number: number; body: string | null; createdAt: string; closedAt: string | null; stateReason: string | null; labels: { nodes: { name: string }[] } };
type PullRequestNode = {
  number: number;
  title: string;
  body: string | null;
  headRefName: string;
  createdAt: string;
  mergedAt: string;
  commits: { nodes: { commit: { authoredDate: string } }[] };
  files: { totalCount: number; nodes: { path: string }[] } | null;
  closingIssuesReferences: { nodes: { number: number; repository: { nameWithOwner: string } }[] };
};

/** One node per line, over every page. */
async function nodes<T>(run: GhRunner, repo: string, query: string, field: string): Promise<T[]> {
  const [owner, name] = repo.split('/') as [string, string];
  const text = await output(run, [
    'api', 'graphql', '--paginate', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`,
    '--jq', `.data.repository.${field}.nodes[]`,
  ]);
  return text.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line) as T);
}

const toIssue = (node: IssueNode): Issue => ({
  number: node.number,
  labels: node.labels.nodes.map((l) => (l.name.startsWith('size:') ? `size:${l.name.slice(5).toUpperCase()}` : l.name.toLowerCase())),
  body: node.body ?? '',
  createdAt: node.createdAt,
  closedAt: node.closedAt,
  notPlanned: node.stateReason === 'NOT_PLANNED' || node.stateReason === 'DUPLICATE',
});

const toPullRequest = (repo: string) => (node: PullRequestNode): PullRequest => ({
  number: node.number,
  title: node.title,
  branch: node.headRefName,
  body: node.body ?? '',
  createdAt: node.createdAt,
  mergedAt: node.mergedAt,
  firstCommitAt: node.commits.nodes[0]?.commit.authoredDate ?? null,
  files: node.files?.nodes.map((f) => f.path) ?? [],
  filesTruncated: !node.files || node.files.totalCount > node.files.nodes.length,
  closes: node.closingIssuesReferences.nodes.filter((i) => i.repository.nameWithOwner.toLowerCase() === repo.toLowerCase()).map((i) => i.number),
});

const notes = (root: string, dir: string): string[] | null => {
  const path = join(root, dir);
  return existsSync(path) ? readdirSync(path).filter((name) => /^\d{4}-\d{2}-\d{2}.*\.md$/.test(name)) : null;
};

const APPROVED = /^[-*\s]*(Status|Trạng thái):[*\s]*(Approved|Đã duyệt)/im;

/** `root` is left out when the directory belongs to another repository than the one asked about. */
export async function collect(run: GhRunner, repo: string, root: string | undefined): Promise<Data> {
  const issues = (await nodes<IssueNode>(run, repo, ISSUES, 'issues')).map(toIssue);
  const prs = (await nodes<PullRequestNode>(run, repo, PULL_REQUESTS, 'pullRequests')).map(toPullRequest(repo));
  if (root === undefined) return { issues, prs, incidents: null, postmortems: null, notesOfOtherRepo: true };
  const postmortems = notes(root, 'docs/postmortems')?.map((name) => ({
    name,
    approved: APPROVED.test(readFileSync(join(root, 'docs/postmortems', name), 'utf8')),
  }));
  return { issues, prs, incidents: notes(root, 'docs/incidents'), postmortems: postmortems ?? null };
}
