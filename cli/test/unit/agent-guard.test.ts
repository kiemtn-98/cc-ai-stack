import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { add } from '../../src/commands/add';
import { adopt } from '../../src/commands/adopt';
import { update } from '../../src/commands/update';
import { runDoctor, formatReport } from '../../src/commands/doctor';
import { agentFiles } from '../../src/render/agents';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { tempDir } from './helpers';
import { commit, git, gitEnv, has, project, read, write } from './update-helpers';

type Agent = 'codex' | 'cursor';

const manifestWith = (agents: Manifest['ai']['agents']): Manifest => {
  const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' }) as Manifest;
  manifest.ai.agents = agents;
  return manifest;
};

// A path with a space, as on many desktops.
const root = mkdtempSync(join(tmpdir(), 'guard project '));

beforeAll(() => {
  for (const { path, content } of agentFiles(manifestWith(['codex', 'cursor']))) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  execFileSync('git', ['init', '-q'], { cwd: root });
  mkdirSync(join(root, 'apps/api'), { recursive: true });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

const hookCommand = (agent: Agent): string => {
  const { hooks } = JSON.parse(readFileSync(join(root, `.${agent}/hooks.json`), 'utf8'));
  return agent === 'codex' ? hooks.PreToolUse[0].hooks[0].command : hooks.beforeShellExecution[0].command;
};

const payload = (agent: Agent, command: string, cwd: string) =>
  agent === 'codex'
    ? { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd }
    : { hook_event_name: 'beforeShellExecution', command, workspace_roots: [root] };

/** Runs the hook exactly as registered, from a folder below the root. */
function hook(agent: Agent, input: unknown, env: Record<string, string> = {}) {
  const result = spawnSync('sh', ['-c', hookCommand(agent)], {
    cwd: join(root, 'apps/api'),
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, CC_AI_STACK_GUARD: '', ...env },
  });
  return { status: result.status, output: result.stdout ? JSON.parse(result.stdout) : undefined };
}

type Output = { permission?: string; hookSpecificOutput?: { permissionDecision: string } } | undefined;
const decisionOf = (agent: Agent, output: Output): string =>
  (agent === 'codex' ? output?.hookSpecificOutput?.permissionDecision : output?.permission) ?? 'allow';
function run(agent: Agent, command: string, env?: Record<string, string>): string {
  const { status, output } = hook(agent, payload(agent, command, join(root, 'apps/api')), env);
  // Exit code 2 means "block" to these agents, and a crashed hook prints nothing: neither may pass for "allowed".
  expect(status).toBe(0);
  return decisionOf(agent, output);
}

describe.each(['codex', 'cursor'] as const)('command guard of %s', (agent) => {
  it.each([
    'docker compose down -v',
    'docker volume rm app_db-data',
    'pnpm prisma migrate reset --force',
    'git push --force origin main',
    'git reset --hard',
    'rm -rf ~',
    'cp .env.example .env && docker compose down --volumes',
  ])('[AG-01] [AG-08] denies %s', (command) => {
    expect(run(agent, command)).toBe('deny');
  });

  it.each(['ls -la', 'docker compose --profile test rm -sf db-test', 'docker compose down'])('[AG-02] allows %s', (command) => {
    expect(run(agent, command)).toBe('allow');
  });

  it.each(['cp .env.example .env', 'cat .env'])('[AG-03] leaves %s alone', (command) => {
    expect(run(agent, command)).toBe('allow');
  });

  it.each(['not json', '{}', '{"tool_name":"Bash","tool_input":{}}', 'null'])('[AG-04] does not block or fail on %s', (input) => {
    const { status, output } = hook(agent, input);
    expect(status).toBe(0);
    expect(decisionOf(agent, output)).toBe('allow');
  });

  it('[AG-01] tells the agent to hand the command to the user', () => {
    const { output } = hook(agent, payload(agent, 'docker compose down -v', root));
    const reason = agent === 'codex' ? output.hookSpecificOutput.permissionDecisionReason : output.agent_message;
    expect(reason).toMatch(/volumes.*CC_AI_STACK_GUARD=off.*ask the user to run it in their own terminal/);
  });

  it('[AG-04] lets the command run when the script of the hook is gone', () => {
    const bare = mkdtempSync(join(tmpdir(), 'no guard '));
    const result = spawnSync('sh', ['-c', hookCommand(agent)], { cwd: bare, input: '{}', encoding: 'utf8' });
    rmSync(bare, { recursive: true, force: true });
    expect(result).toMatchObject({ status: 0, stdout: '' });
  });

  it('[AG-08] finds the guard of a project that sits below the git root', () => {
    const repo = mkdtempSync(join(tmpdir(), 'mono repo '));
    cpSync(root, join(repo, 'packages/app'), { recursive: true });
    rmSync(join(repo, 'packages/app/.git'), { recursive: true, force: true });
    execFileSync('git', ['init', '-q'], { cwd: repo });
    const cwd = join(repo, 'packages/app/apps/api');
    const result = spawnSync('sh', ['-c', hookCommand(agent)], {
      cwd, input: JSON.stringify(payload(agent, 'docker compose down -v', cwd)), encoding: 'utf8', env: { ...process.env, CC_AI_STACK_GUARD: '' },
    });
    rmSync(repo, { recursive: true, force: true });
    expect(result.status).toBe(0);
    expect(decisionOf(agent, JSON.parse(result.stdout))).toBe('deny');
  });

  it('can be turned off in the environment of the app', () => {
    expect(run(agent, 'docker compose down -v', { CC_AI_STACK_GUARD: 'off' })).toBe('allow');
  });
});

describe('[AG-06] files of the guard', () => {
  const guardPaths = (agents: Manifest['ai']['agents']) =>
    agentFiles(manifestWith(agents)).map((f) => f.path).filter((p) => p.startsWith('scripts/') || p.endsWith('hooks.json')).sort();
  const shared = ['deny.mjs', 'guard.mjs', 'lib/hook.mjs', 'lib/shell.mjs', 'run.sh'].map((f) => `scripts/agent-guard/${f}`);

  it.each(['codex', 'cursor'] as const)('writes only what %s needs', (agent) => {
    expect(guardPaths(['claude-code', agent])).toEqual([`.${agent}/hooks.json`, `scripts/agent-guard/${agent}.mjs`, ...shared].sort());
  });

  it.each(['claude-code', 'windsurf', 'copilot', 'gemini-cli'] as const)('writes nothing for %s', (agent) => {
    expect(guardPaths([agent])).toEqual([]);
  });

  it.each(['guard.mjs', 'run.sh', 'lib/hook.mjs', 'lib/shell.mjs'])('ships %s exactly as the plugin has it', (file) => {
    expect(readFileSync(new URL(`../../assets/agent-guard/${file}`, import.meta.url))).toEqual(
      readFileSync(new URL(`../../../plugins/cc/hooks/scripts/${file}`, import.meta.url)),
    );
  });
});

/** Makes the project look like one made before the guard existed. */
function forgetGuard(root: string): void {
  const managed = JSON.parse(read(root, '.claude-stack/managed.json'));
  for (const path of Object.keys(managed.files).filter((p) => p.startsWith('scripts/agent-guard/') || /^\.(codex|cursor)\/hooks\.json$/.test(p))) {
    delete managed.files[path];
    rmSync(join(root, path));
  }
  write(root, '.claude-stack/managed.json', `${JSON.stringify(managed, null, 2)}\n`);
  commit(root);
}

describe('projects that already exist', () => {
  let output: string[];
  beforeEach(() => {
    output = [];
    vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(line));
    for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('[AG-06] add agent codex writes the guard and says how to approve it', async () => {
    const root = await project({ manifest: manifestWith(['claude-code']) });
    expect(await add({ dir: root, lang: 'en', yes: true, module: 'agent', id: 'codex' })).toBe(0);
    for (const path of ['.codex/hooks.json', 'scripts/agent-guard/codex.mjs', 'scripts/agent-guard/guard.mjs']) expect(has(root, path), path).toBe(true);
    expect(has(root, 'scripts/agent-guard/cursor.mjs')).toBe(false);
    expect(output.join('\n')).toContain('/hooks');
  });

  it.each([['cursor', 'codex'], ['codex', 'cursor']] as const)('[AG-06] add agent on a project that has %s but no guard yet writes all of it', async (has_, added) => {
    const root = await project({ manifest: manifestWith(['claude-code', has_]) });
    forgetGuard(root);
    expect(await add({ dir: root, lang: 'en', yes: true, module: 'agent', id: added })).toBe(0);
    for (const file of ['run.sh', 'guard.mjs', 'deny.mjs', 'lib/shell.mjs', `${added}.mjs`]) expect(has(root, `scripts/agent-guard/${file}`), file).toBe(true);
  });

  it('[AG-07] update of an adopted project says its hooks.json leaves the guard out, until the hook is in it', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    write(root, '.cursorrules', 'x\n');
    write(root, '.cursor/hooks.json', '{"version":1,"hooks":{}}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    commit(root);
    output = [];
    await update({ dir: root, lang: 'en', yes: true, noBranch: true });
    expect(output.join('\n')).toContain('the command guard is not active there');
    write(root, '.cursor/hooks.json', readFileSync(new URL('../../assets/agent-guard/hooks/cursor.json', import.meta.url), 'utf8'));
    commit(root);
    output = [];
    await update({ dir: root, lang: 'en', yes: true, noBranch: true });
    expect(output.join('\n')).not.toContain('the command guard is not active there');
  });

  it('[AG-07] add agent keeps a hooks.json of the user and puts a proposal next to it', async () => {
    const root = await project({ manifest: manifestWith(['claude-code']) });
    const mine = '{"version":1,"hooks":{"stop":[{"command":"mine"}]}}\n';
    write(root, '.cursor/hooks.json', mine);
    commit(root);
    await add({ dir: root, lang: 'en', yes: true, module: 'agent', id: 'cursor' });
    expect(read(root, '.cursor/hooks.json')).toBe(mine);
    expect(read(root, '.claude-stack/pending/.cursor/hooks.json')).toContain('agent-guard/run.sh');
  });

  it('[AG-06] update brings the guard to a project that was made before it', async () => {
    const root = await project({ manifest: manifestWith(['claude-code', 'codex']) });
    forgetGuard(root);
    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    expect(has(root, '.codex/hooks.json')).toBe(true);
    expect(has(root, 'scripts/agent-guard/run.sh')).toBe(true);
  });

  it('[AG-07] adopt keeps a hooks.json of the user and says the guard is not active', async () => {
    const root = tempDir();
    write(root, 'package.json', '{"name":"theirs"}\n');
    write(root, '.cursorrules', 'x\n');
    write(root, '.cursor/hooks.json', '{"version":1,"hooks":{}}\n');
    git(root, 'init', '-q', '-b', 'main');
    commit(root);
    await adopt({ dir: root, lang: 'en', level: '1', yes: true, noBranch: true });
    expect(read(root, '.cursor/hooks.json')).toBe('{"version":1,"hooks":{}}\n');
    expect(has(root, 'scripts/agent-guard/cursor.mjs')).toBe(true);
    expect(output.join('\n')).toContain('the command guard is not active there');
  });

  it('doctor reminds to approve the Codex hook, without failing', async () => {
    const report = await runDoctor({ runner: async () => ({ ok: true, output: '1.0.0' }), manifest: manifestWith(['codex']) });
    expect(report.checks.find((c) => c.name === 'codex hook')).toMatchObject({ ok: true, required: false });
    expect(formatReport(report)).toContain('run /hooks in Codex once');
  });
});
