import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { add } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { remove } from '../../src/commands/remove';
import { update } from '../../src/commands/update';
import { hashOf } from '../../src/fs/writer';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { agentFiles } from '../../src/render/agents';
import { projectFiles } from '../../src/render/project';
import { ownershipOf } from '../../src/update/ownership';
import { tempDir } from './helpers';
import { asOlder, commit, git, gitEnv, has, managedOf, project, read, write } from './update-helpers';

const RULES = ['bugfix', 'deploy', 'implement', 'next-step', 'plan', 'review', 'test-matrix', 'ui', 'workflow'].map((n) => `docs/ai-rules/${n}.md`);
const cc = (dir: string, ext: string) => ['bugfix', 'deploy', 'implement', 'next-step', 'plan', 'review', 'test-matrix', 'ui', 'workflow'].map((n) => `${dir}/cc-${n}.${ext}`);

const guard = (agent: 'codex' | 'cursor') => [
  `.${agent}/hooks.json`,
  ...[`${agent}.mjs`, 'deny.mjs', 'guard.mjs', 'lib/hook.mjs', 'lib/shell.mjs', 'run.sh'].map((f) => `scripts/agent-guard/${f}`),
];

const manifestWith = (agents: Manifest['ai']['agents'], lang: 'en' | 'vi' = 'en'): Manifest => {
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang }) as Manifest;
  manifest.ai.agents = agents;
  return manifest;
};
const paths = (manifest: Manifest) => projectFiles(manifest).map((f) => f.path);
const agentPaths = (manifest: Manifest) => agentFiles(manifest).map((f) => f.path).sort();

describe('[C-AG-01] files per agent', () => {
  it.each([
    ['codex', ['AGENTS.md', ...RULES, ...guard('codex')]],
    ['cursor', ['AGENTS.md', ...RULES, ...cc('.cursor/rules', 'mdc'), ...guard('cursor')]],
    ['copilot', ['AGENTS.md', ...RULES, '.github/copilot-instructions.md']],
    ['gemini-cli', ['AGENTS.md', ...RULES, 'GEMINI.md']],
    ['windsurf', ['AGENTS.md', ...RULES, ...cc('.windsurf/rules', 'md')]],
  ] as const)('%s', (agent, expected) => {
    expect(agentPaths(manifestWith(['claude-code', agent]))).toEqual([...expected].sort());
    expect(agentPaths(manifestWith([agent]))).toEqual([...expected].sort());
  });

  it('codex + cursor share one docs/ai-rules and one AGENTS.md', () => {
    const list = paths(manifestWith(['claude-code', 'codex', 'cursor']));
    expect(list.filter((p) => p === 'AGENTS.md')).toHaveLength(1);
    expect(list.filter((p) => p.startsWith('docs/ai-rules/')).sort()).toEqual(RULES);
    expect(new Set(list).size).toBe(list.length);
    expect(list).toEqual(expect.arrayContaining(cc('.cursor/rules', 'mdc')));
  });

  it.each(['en', 'vi'] as const)('the pointer files match their snapshot (%s)', (lang) => {
    const files = agentFiles(manifestWith(['cursor', 'windsurf', 'copilot', 'gemini-cli'], lang)).filter(
      (f) => !f.path.startsWith('docs/ai-rules/') && !/(^|\/)(agent-guard\/|hooks\.json$)/.test(f.path) && f.path !== 'AGENTS.md' && !/cc-(?!workflow|plan)/.test(f.path),
    );
    expect(files.map((f) => `=== ${f.path}\n${f.content}`).join('\n')).toMatchSnapshot();
  });

  it('docs/ai-rules holds the rule files as they are in the assets', () => {
    const files = agentFiles(manifestWith(['claude-code', 'codex'], 'vi'));
    const workflow = files.find((f) => f.path === 'docs/ai-rules/workflow.md')!;
    expect(workflow.content).toBe(readFileSync(new URL('../../assets/agent-rules/vi/workflow.md', import.meta.url), 'utf8'));
    expect(files.find((f) => f.path === 'AGENTS.md')!.content).toContain('docs/ai-rules/');
  });
});

const NO_VOLUME_DELETE = {
  en: /Never delete a Docker volume or reset a local database unless the user agreed to that exact command/,
  vi: /Không xoá volume Docker hay reset database local khi người dùng chưa đồng ý cho đúng lệnh đó/,
};

describe('AGENTS.md forbids deleting local data without the user', () => {
  it.each(['en', 'vi'] as const)('[TC-03] init (%s)', (lang) => {
    const agents = agentFiles(manifestWith(['codex'], lang)).find((f) => f.path === 'AGENTS.md')!;
    expect(String(agents.content)).toMatch(NO_VOLUME_DELETE[lang]);
  });
});

describe('[C-AG-02] only Claude Code', () => {
  it('renders no file of another agent', () => {
    const list = paths(manifestWith(['claude-code']));
    expect(agentPaths(manifestWith(['claude-code']))).toEqual([]);
    expect(list.filter((p) => /^(AGENTS|GEMINI)\.md$|ai-rules|\.cursor|\.windsurf|copilot/.test(p))).toEqual([]);
  });
});

describe('[C-AG-06] frontmatter of the rule files', () => {
  const split = (content: string | Buffer) => String(content).split('---\n');

  it.each(['en', 'vi'] as const)('Cursor .mdc is valid YAML with description and alwaysApply (%s)', (lang) => {
    const files = agentFiles(manifestWith(['cursor'], lang)).filter((f) => f.path.endsWith('.mdc'));
    expect(files).toHaveLength(9);
    for (const { path, content } of files) {
      const data = parse(split(content)[1]!) as Record<string, unknown>;
      expect(Object.keys(data).sort(), path).toEqual(['alwaysApply', 'description']);
      expect(typeof data.description).toBe('string');
      expect(data.alwaysApply, path).toBe(path.endsWith('cc-workflow.mdc'));
      expect(split(content)[2], path).toContain(`docs/ai-rules/${path.match(/cc-(.+)\.mdc/)![1]}.md`);
    }
  });

  it('Windsurf rules are always_on for the workflow and model_decision with a description otherwise', () => {
    for (const { path, content } of agentFiles(manifestWith(['windsurf'])).filter((f) => f.path.startsWith('.windsurf/'))) {
      const data = parse(split(content)[1]!) as Record<string, string>;
      expect(data.trigger, path).toBe(path.endsWith('cc-workflow.md') ? 'always_on' : 'model_decision');
      expect(data.description!.length, path).toBeGreaterThan(20);
    }
  });

  it('Gemini imports AGENTS.md and Copilot points to the rules', () => {
    const files = agentFiles(manifestWith(['gemini-cli', 'copilot']));
    expect(String(files.find((f) => f.path === 'GEMINI.md')!.content)).toContain('\n@AGENTS.md\n');
    expect(String(files.find((f) => f.path === '.github/copilot-instructions.md')!.content)).toContain('docs/ai-rules/');
  });
});

describe('ownership', () => {
  it('tracks the rule files and keeps AGENTS.md and GEMINI.md as the user\'s', () => {
    for (const path of [...RULES, ...cc('.cursor/rules', 'mdc'), ...cc('.windsurf/rules', 'md'), '.github/copilot-instructions.md']) {
      expect(ownershipOf(path), path).toBe('tracked');
    }
    expect(ownershipOf('AGENTS.md')).toBe('seed');
    expect(ownershipOf('GEMINI.md')).toBe('seed');
    expect(ownershipOf('.cursor/rules/mine.mdc')).toBe('seed');
  });
});

let output: string[];
beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('[C-AG-03] add agent on a project of init', () => {
  it('adds the Cursor files without touching AGENTS.md or the rules', async () => {
    const root = await project({ manifest: manifestWith(['claude-code', 'codex']) });
    const before = Object.fromEntries(['AGENTS.md', ...RULES].map((p) => [p, read(root, p)]));
    expect(await add({ dir: root, lang: 'en', yes: true, module: 'agent', id: 'cursor' })).toBe(0);
    for (const path of cc('.cursor/rules', 'mdc')) expect(has(root, path), path).toBe(true);
    for (const [path, content] of Object.entries(before)) expect(read(root, path), path).toBe(content);
    expect(managedOf(root).files['.cursor/rules/cc-workflow.mdc']).toBe(hashOf(read(root, '.cursor/rules/cc-workflow.mdc')));
    commit(root);
    await remove({ dir: root, lang: 'en', yes: true });
    expect(has(root, '.cursor')).toBe(false);
  });
});

describe('[C-AG-04] adopt a repository with rules of the user', () => {
  const USER = { '.cursorrules': 'be nice\n', '.cursor/rules/x.mdc': '---\ndescription: mine\n---\nrule\n', 'GEMINI.md': '# Mine\n', '.github/copilot-instructions.md': '# Theirs\n' };

  it('adds cc-* files and blocks, keeps every byte of the user\'s, and remove restores them', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    for (const [path, content] of Object.entries(USER)) write(root, path, content);
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    const start = git(root, 'rev-parse', 'HEAD').trim();
    expect(await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true })).toBe(0);

    const manifest = parse(read(root, '.claude-stack/project.yaml')) as Manifest;
    expect(manifest.ai.agents).toEqual(expect.arrayContaining(['cursor']));
    for (const path of [...RULES, ...cc('.cursor/rules', 'mdc')]) expect(has(root, path), path).toBe(true);
    expect(read(root, '.cursorrules')).toBe(USER['.cursorrules']);
    expect(read(root, '.cursor/rules/x.mdc')).toBe(USER['.cursor/rules/x.mdc']);
    // Files that were already there get a marked block after the text of the user.
    expect(read(root, 'GEMINI.md')).toMatch(/^# Mine\n[\s\S]*cc-ai-stack:begin[\s\S]*@AGENTS\.md/);
    expect(read(root, '.github/copilot-instructions.md')).toMatch(/^# Theirs\n[\s\S]*cc-ai-stack:begin[\s\S]*docs\/ai-rules\//);

    commit(root);
    await remove({ dir: root, lang: 'en', yes: true });
    for (const [path, content] of Object.entries(USER)) expect(read(root, path), path).toBe(content);
    expect(has(root, 'docs/ai-rules')).toBe(false);
    expect(has(root, '.cursor/rules/cc-workflow.mdc')).toBe(false);
    commit(root);
    expect(git(root, 'diff', '--stat', start, 'HEAD')).toBe('');
  });

  it('add agent creates GEMINI.md and the Copilot file as blocks, and remove deletes them again', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    const start = git(root, 'rev-parse', 'HEAD').trim();
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    for (const id of ['copilot', 'gemini-cli']) {
      expect(await add({ dir: root, lang: 'en', yes: true, module: 'agent', id, noBranch: true })).toBe(0);
      commit(root);
    }
    expect(read(root, '.github/copilot-instructions.md')).toContain('docs/ai-rules/');
    expect(read(root, 'GEMINI.md')).toContain('@AGENTS.md');
    expect(has(root, 'AGENTS.md')).toBe(true);
    commit(root);
    await remove({ dir: root, lang: 'en', yes: true });
    for (const path of ['GEMINI.md', '.github/copilot-instructions.md', 'AGENTS.md', 'docs/ai-rules']) expect(has(root, path), path).toBe(false);
    commit(root);
    expect(git(root, 'diff', '--stat', start, 'HEAD')).toBe('');
  });
});

describe('[C-AG-05] update after the user edited a rule file', () => {
  it('merges the new version with the edit instead of losing it', async () => {
    const path = '.cursor/rules/cc-workflow.mdc';
    const root = await project({ manifest: manifestWith(['claude-code', 'cursor']) });
    const latest = read(root, path);
    asOlder(root, path, (c) => c.replace(/^description: .*$/m, 'description: "old"'));
    commit(root);
    write(root, path, `${read(root, path)}\nMy own rule.\n`);
    commit(root);
    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, path)).toBe(`${latest}\nMy own rule.\n`);
    expect(read(join(root), path)).not.toMatch(/<<<<<<<|old/);
  });
});

describe('AGENTS.md block of adopt forbids deleting local data without the user', () => {
  it.each(['en', 'vi'] as const)('[TC-04] adopt (%s)', async (lang) => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    write(root, '.cursorrules', 'x\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang, level: '1', yes: true, noBranch: true });
    expect(read(root, 'AGENTS.md')).toMatch(NO_VOLUME_DELETE[lang]);
  });
});

describe('[TC-06] update brings the data rule to edited rule files', () => {
  it('adds the new rule and keeps the edit of the user', async () => {
    const path = 'docs/ai-rules/workflow.md';
    const root = await project({ manifest: manifestWith(['claude-code', 'codex']) });
    asOlder(root, path, (c) => c.replace(/\n## Local data\n\n.*\n/, ''));
    expect(read(root, path)).not.toContain('Local data');
    commit(root);
    write(root, path, `${read(root, path)}\nMy own rule.\n`);
    commit(root);
    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(read(root, path)).toContain('Never delete a Docker volume');
    expect(read(root, path)).toContain('My own rule.');
    expect(read(root, path)).not.toContain('<<<<<<<');
  });
});

describe('update of an adopted project with agent files', () => {
  it('has nothing to do right after adopt (the rule files are not taken for the user\'s rules)', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    write(root, '.cursorrules', 'x\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    const agents = read(root, 'AGENTS.md');
    output = [];
    expect(await update({ dir: root, lang: 'en', yes: true, noBranch: true })).toBe(0);
    expect(output.join('\n')).toContain('up to date');
    expect(read(root, 'AGENTS.md')).toBe(agents);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });
});

describe('rule files in a project adopted before they existed, or that already has one', () => {
  const adoptRepo = async (files: Record<string, string>) => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    for (const [path, content] of Object.entries(files)) write(root, path, content);
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    return root;
  };

  it('update creates the files that an older adopt did not write, and keeps one the user deleted deleted', async () => {
    const root = await adoptRepo({ '.cursorrules': 'x\n' });
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    // As the version before this one left it: no rule files recorded.
    const managed = managedOf(root);
    for (const path of Object.keys(managed.files).filter((p) => p.startsWith('docs/ai-rules/') || p.includes('/cc-'))) {
      delete managed.files[path];
      rmSync(join(root, path));
    }
    write(root, '.claude-stack/managed.json', JSON.stringify(managed));
    commit(root);

    expect(await update({ dir: root, lang: 'en', yes: true, noBranch: true })).toBe(0);
    for (const path of [...RULES, ...cc('.cursor/rules', 'mdc')]) expect(has(root, path), path).toBe(true);
    expect(managedOf(root).files['docs/ai-rules/plan.md']).toBe(hashOf(read(root, 'docs/ai-rules/plan.md')));

    commit(root);
    rmSync(join(root, 'docs/ai-rules/plan.md'));
    commit(root);
    expect(await update({ dir: root, lang: 'en', yes: true, noBranch: true })).toBe(0);
    expect(has(root, 'docs/ai-rules/plan.md')).toBe(false);
  });

  it('adopt says when a file of the user has the name of one of the tool', async () => {
    const root = await adoptRepo({ '.cursorrules': 'x\n', '.cursor/rules/cc-workflow.mdc': 'mine\n' });
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    expect(read(root, '.cursor/rules/cc-workflow.mdc')).toBe('mine\n');
    expect(output.join('\n')).toContain('.cursor/rules/cc-workflow.mdc already exists and is yours');
    expect(has(root, '.cursor/rules/cc-plan.mdc')).toBe(true);
  });
});
