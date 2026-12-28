import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execa } from 'execa';
import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cliVersion } from '../../src/assets-dir';
import { statusline, statuslineState } from '../../src/commands/statusline';
import { tempDir } from '../unit/helpers';

const bin = fileURLToPath(new URL('../../dist/index.js', import.meta.url));
const pluginDir = fileURLToPath(new URL('../../../plugins/cc/', import.meta.url));
const assetDir = fileURLToPath(new URL('../../assets/statusline/', import.meta.url));

let home: string;
let output: string[];
const settingsPath = () => join(home, '.claude', 'settings.json');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const writeSettings = (text: string) => {
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(settingsPath(), text);
};
const run = (action: string, options: Record<string, unknown> = {}) => statusline({ action, home, yes: true, lang: 'en', ...options });
const backups = () => {
  const dir = join(home, '.claude', 'cc-ai-stack', 'backup');
  return existsSync(dir) ? readdirSync(dir) : [];
};

beforeEach(() => {
  home = tempDir();
  output = [];
  vi.spyOn(console, 'log').mockImplementation((...args) => void output.push(args.join(' ')));
});
afterEach(() => vi.restoreAllMocks());

const OTHER = { type: 'command', command: 'my-own-line.sh', padding: 1 };

describe('statusline install', () => {
  it('[C-SLI-01] writes the entry, keeps other keys and indentation, backs up', async () => {
    writeSettings('{\n    "theme": "dark",\n    "env": { "A": "1" }\n}\n');
    expect(await run('install')).toBe(0);
    const text = readFileSync(settingsPath(), 'utf8');
    expect(text).toContain('\n    "theme": "dark"');
    const settings = JSON.parse(text);
    expect(settings.theme).toBe('dark');
    expect(settings.env).toEqual({ A: '1' });
    expect(settings.statusLine.type).toBe('command');
    expect(settings.statusLine.command).toContain('cc-ai-stack/statusline/hooks/scripts/run.sh');
    expect(backups()).toHaveLength(1);
    const script = join(home, '.claude/cc-ai-stack/statusline/statusline/statusline.mjs');
    expect(existsSync(script)).toBe(true);
    expect(readFileSync(join(home, '.claude/cc-ai-stack/statusline/VERSION'), 'utf8').trim()).toBe(cliVersion());
  });

  it('creates settings.json when there is none, without a backup', async () => {
    expect(await run('install')).toBe(0);
    expect(readJson(settingsPath()).statusLine).toBeDefined();
    expect(backups()).toHaveLength(0);
  });

  it('[C-SLI-02] refuses to replace another status line; --force replaces and remembers it', async () => {
    writeSettings(JSON.stringify({ statusLine: OTHER }, null, 2));
    expect(await run('install')).toBe(1);
    expect(readJson(settingsPath()).statusLine).toEqual(OTHER);
    expect(output.join('\n')).toContain('my-own-line.sh');
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline'))).toBe(false);

    expect(await run('install', { force: true })).toBe(0);
    expect(readJson(settingsPath()).statusLine.command).toContain('cc-ai-stack/statusline/');
    expect(backups()).toHaveLength(1);
  });

  it('[SL-01/02] a command of the user that wraps our script is theirs', async () => {
    await run('install');
    const ours = readJson(settingsPath()).statusLine.command as string;
    const wrapper = { type: 'command', command: `echo "me: $(${ours})"` };
    writeSettings(JSON.stringify({ statusLine: wrapper }, null, 2));

    expect(await run('install')).toBe(1);
    expect(readJson(settingsPath()).statusLine).toEqual(wrapper);
    expect(await run('uninstall')).toBe(1);
    expect(readJson(settingsPath()).statusLine).toEqual(wrapper);
  });

  it.each(['linux', 'win32'] as const)('[SL-03] recognises the command it writes on %s', async (platform) => {
    writeSettings('{}\n');
    await run('install', { platform });
    expect(await run('install', { platform })).toBe(0);
    expect(await run('uninstall', { platform })).toBe(0);
    expect(readJson(settingsPath()).statusLine).toBeUndefined();
  });

  it('[C-SLI-03] a second install changes no settings but refreshes the scripts', async () => {
    await run('install');
    const before = readFileSync(settingsPath(), 'utf8');
    const script = join(home, '.claude/cc-ai-stack/statusline/statusline/statusline.mjs');
    writeFileSync(script, '// stale');
    output = [];
    expect(await run('install')).toBe(0);
    expect(readFileSync(settingsPath(), 'utf8')).toBe(before);
    expect(readFileSync(script, 'utf8')).not.toBe('// stale');
    expect(output.join('\n')).toContain('only the scripts are updated');
    expect(backups()).toHaveLength(0);
  });

  it('[C-SLI-06] --project writes .claude/settings.local.json and leaves the user settings alone', async () => {
    const project = tempDir();
    writeSettings('{"theme":"dark"}');
    expect(await run('install', { project: true, dir: project })).toBe(0);
    expect(readJson(join(project, '.claude/settings.local.json')).statusLine).toBeDefined();
    expect(readFileSync(settingsPath(), 'utf8')).toBe('{"theme":"dark"}');
    expect(await run('uninstall', { project: true, dir: project })).toBe(0);
    expect(existsSync(join(project, '.claude/settings.local.json'))).toBe(false);
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline'))).toBe(false);
  });

  it('[C-SLI-07] --dry-run writes nothing', async () => {
    writeSettings('{"a":1}');
    expect(await run('install', { dryRun: true })).toBe(0);
    expect(readFileSync(settingsPath(), 'utf8')).toBe('{"a":1}');
    expect(existsSync(join(home, '.claude/cc-ai-stack'))).toBe(false);
    expect(output.join('\n')).toContain('+');
  });

  it.each([['{ // comment\n "a": 1 }'], ['{"a": '], ['[]'], ['null']])('[C-SLI-08] stops on settings it cannot parse: %j', async (text) => {
    writeSettings(text);
    await expect(run('install')).rejects.toThrow(/not valid JSON/);
    expect(readFileSync(settingsPath(), 'utf8')).toBe(text);
    expect(existsSync(join(home, '.claude/cc-ai-stack'))).toBe(false);
  });

  it('asks nothing it cannot ask: without a terminal and without --yes it stops', async () => {
    await expect(statusline({ action: 'install', home, lang: 'en' })).rejects.toThrow(/--yes/);
    expect(existsSync(settingsPath())).toBe(false);
  });

  it('uses node directly on Windows', async () => {
    await run('install', { platform: 'win32' });
    expect(readJson(settingsPath()).statusLine.command).toMatch(/^node ".*statusline\.mjs"$/);
    expect(output.join('\n')).toContain('Windows');
  });

  it('rejects an unknown action', async () => {
    await expect(statusline({ action: 'bogus' })).rejects.toThrow(/Usage/);
  });
});

describe('statusline uninstall', () => {
  it('[C-SLI-04] puts the previous status line back after install --force', async () => {
    writeSettings(JSON.stringify({ model: 'x', statusLine: OTHER }, null, 2));
    await run('install', { force: true });
    expect(await run('uninstall')).toBe(0);
    expect(readJson(settingsPath())).toEqual({ model: 'x', statusLine: OTHER });
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline'))).toBe(false);
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline-state.json'))).toBe(false);
  });

  it('removes the key when there was nothing before, keeping the other keys', async () => {
    writeSettings('{"theme":"dark"}\n');
    await run('install');
    expect(await run('uninstall')).toBe(0);
    expect(readJson(settingsPath())).toEqual({ theme: 'dark' });
  });

  it('[C-SLI-05] leaves a status line the user changed since', async () => {
    await run('install');
    writeSettings(JSON.stringify({ statusLine: { type: 'command', command: 'mine.sh' } }));
    expect(await run('uninstall')).toBe(1);
    expect(readJson(settingsPath()).statusLine.command).toBe('mine.sh');
    expect(output.join('\n')).toContain('left alone');
  });

  it('says so when nothing is installed', async () => {
    expect(await run('uninstall')).toBe(0);
    expect(output.join('\n')).toContain('nothing to remove');
  });

  it('keeps the scripts while another scope still uses them', async () => {
    const project = tempDir();
    await run('install');
    await run('install', { project: true, dir: project });
    await run('uninstall', { project: true, dir: project });
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline'))).toBe(true);
    await run('uninstall');
    expect(existsSync(join(home, '.claude/cc-ai-stack/statusline'))).toBe(false);
  });
});

describe('statusline safety', () => {
  it('[C-SLI-04b] restores a non-canonical settings file byte for byte', async () => {
    const original = '{\r\n\t"env": { "A": "\u00e9" },\r\n\t"statusLine": {"type":"command","command":"mine.sh"}\r\n}';
    writeSettings(original);
    await run('install', { force: true });
    expect(readFileSync(settingsPath(), 'utf8')).not.toBe(original);
    await run('uninstall');
    expect(readFileSync(settingsPath(), 'utf8')).toBe(original);
  });

  it('keeps a symlinked settings file a link and its mode', async () => {
    const target = join(tempDir(), 'dotfiles-settings.json');
    writeFileSync(target, '{"a":1}', { mode: 0o600 });
    mkdirSync(join(home, '.claude'), { recursive: true });
    symlinkSync(target, settingsPath());
    await run('install');
    expect(lstatSync(settingsPath()).isSymbolicLink()).toBe(true);
    expect(JSON.parse(readFileSync(target, 'utf8')).statusLine).toBeDefined();
    expect(lstatSync(target).mode & 0o777).toBe(0o600);
  });

  it('points at the backups when the record of the old status line is lost', async () => {
    writeSettings(JSON.stringify({ statusLine: OTHER }));
    await run('install', { force: true });
    rmSync(join(home, '.claude/cc-ai-stack/statusline-state.json'));
    await run('install');
    output = [];
    expect(await run('uninstall')).toBe(0);
    expect(output.join('\n')).toContain('backups');
    expect(JSON.parse(readFileSync(join(home, '.claude/cc-ai-stack/backup', backups()[0]!), 'utf8')).statusLine).toEqual(OTHER);
  });

  it('--project from a subdirectory writes at the project root', async () => {
    const project = tempDir();
    mkdirSync(join(project, '.git'));
    mkdirSync(join(project, 'src/deep'), { recursive: true });
    await run('install', { project: true, dir: join(project, 'src/deep') });
    expect(existsSync(join(project, '.claude/settings.local.json'))).toBe(true);
    expect(existsSync(join(project, 'src/deep/.claude'))).toBe(false);
  });
});

describe('statusline status', () => {
  it('reports not installed, then a working install', async () => {
    expect(await run('status')).toBe(0);
    expect(output.join('\n')).toContain('Not installed');
    expect(statuslineState({ home }).installed).toBe(false);
    await run('install');
    output = [];
    expect(await run('status')).toBe(0);
    expect(output.join('\n')).toMatch(/Works\./);
    expect(statuslineState({ home })).toMatchObject({ installed: true, scriptVersion: cliVersion() });
  });

  it('flags scripts from another version', async () => {
    await run('install');
    writeFileSync(join(home, '.claude/cc-ai-stack/statusline/VERSION'), '0.0.1\n');
    output = [];
    await run('status');
    expect(output.join('\n')).toContain('run "statusline install" again');
  });

  it('reports a broken command', async () => {
    await run('install');
    rmSyncScript();
    output = [];
    expect(await run('status')).toBe(1);
    expect(output.join('\n')).toContain('failed');
  });

  it('treats unreadable settings as not installed', () => {
    writeSettings('{ broken');
    expect(statuslineState({ home }).installed).toBe(false);
  });
});

function rmSyncScript() {
  writeFileSync(join(home, '.claude/cc-ai-stack/statusline/hooks/scripts/run.sh'), 'exit 3\n');
}

describe('bundled scripts', () => {
  it('[C-SLI-09] are byte for byte the plugin files', () => {
    const files = ['statusline/statusline.mjs', 'statusline/steps.json', 'hooks/scripts/run.sh', 'hooks/scripts/lib/manifest.mjs', 'hooks/scripts/lib/project.mjs'];
    for (const file of files) expect(readFileSync(join(assetDir, file), 'utf8')).toBe(readFileSync(join(pluginDir, file), 'utf8'));
  });

  it('every relative import of the script is bundled', () => {
    const source = readFileSync(join(assetDir, 'statusline/statusline.mjs'), 'utf8');
    for (const [, spec] of source.matchAll(/from '(\.[^']+)'/g)) expect(existsSync(join(assetDir, 'statusline', spec!)), spec).toBe(true);
  });
});

describe('the binary', () => {
  it('installs into HOME, shows a line, and uninstalls', async () => {
    const env = { HOME: home, PATH: process.env.PATH ?? '' };
    const cli = (...args: string[]) => execa(process.execPath, [bin, ...args], { env, extendEnv: false, reject: false, cwd: tempDir() });
    expect((await cli('statusline', 'install', '--yes', '--lang', 'en')).exitCode).toBe(0);
    const command = readJson(settingsPath()).statusLine.command as string;
    const project = tempDir();
    mkdirSync(join(project, '.claude-stack'));
    writeFileSync(join(project, '.claude-stack/project.yaml'), 'schemaVersion: 1\nai:\n  lang: en\n');
    const shown = await execa(command, { shell: true, env, extendEnv: false, input: JSON.stringify({ model: { id: 'claude-opus-5-5' }, workspace: { project_dir: project } }) });
    expect(shown.stdout).toMatch(/^cc · → \/cc:next/);
    expect((await cli('doctor')).stdout).toContain('statusline');
    expect((await cli('statusline', 'uninstall', '--lang', 'en')).exitCode).toBe(0);
    expect((await cli('statusline', 'bogus')).exitCode).toBe(1);
  });

  it('doctor sees a status line installed for the project only', async () => {
    const env = { HOME: home, PATH: process.env.PATH ?? '' };
    const project = tempDir();
    mkdirSync(join(project, '.git'));
    const cli = (...args: string[]) => execa(process.execPath, [bin, ...args], { env, extendEnv: false, reject: false, cwd: project });
    expect((await cli('doctor')).stdout).toMatch(/! statusline\s+optional/);
    expect((await cli('statusline', 'install', '--project', '--yes', '--lang', 'en')).exitCode).toBe(0);
    expect(existsSync(join(project, '.claude/settings.local.json'))).toBe(true);
    expect((await cli('doctor')).stdout).toMatch(/✔ statusline\s+installed/);
  });
});
