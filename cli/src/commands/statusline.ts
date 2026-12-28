// Installs the Claude Code status line (current step and suggested model) into the user's settings.
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import * as clack from '@clack/prompts';
import { createPatch } from 'diff';
import { assetUrl, cliVersion } from '../assets-dir';
import { detectLang, translate } from '../i18n/i18n';

export type StatuslineOptions = {
  action?: string;
  dir?: string;
  lang?: string;
  project?: boolean;
  force?: boolean;
  dryRun?: boolean;
  yes?: boolean;
  /** For tests: stands in for the user's home directory and the platform. */
  home?: string;
  platform?: NodeJS.Platform;
};

type StatusLine = { type?: string; command?: string; [key: string]: unknown };
type Scope = {
  hadPrevious: boolean;
  previous?: unknown;
  createdFile: boolean;
  backup?: string;
  /** The settings text before and after our change: when the file is still as we wrote it, uninstall restores it byte for byte. */
  original?: string;
  written?: string;
  /** The first install was lost (state file gone): the old status line can only be found in the backups. */
  unknownPrevious?: boolean;
};
type State = { version: 1; scopes: Record<string, Scope> };

/** The two commands this tool writes (see commandFor). A command of the user that wraps or extends one of them is theirs. */
const OURS = [
  /^sh "[^"]*cc-ai-stack\/statusline\/hooks\/scripts\/run\.sh" \.\.\/\.\.\/statusline\/statusline\.mjs$/,
  /^node "[^"]*cc-ai-stack\/statusline\/statusline\/statusline\.mjs"$/,
];
const ENTRY = '../../statusline/statusline.mjs';

const paths = (home: string) => {
  const tool = join(home, '.claude', 'cc-ai-stack');
  return { tool, root: join(tool, 'statusline'), backups: join(tool, 'backup'), state: join(tool, 'statusline-state.json') };
};

const commandFor = (root: string, platform: NodeJS.Platform): string =>
  // Windows has no sh: run Node directly, so the search for node that run.sh does is skipped there.
  platform === 'win32' ? `node "${join(root, 'statusline', 'statusline.mjs')}"` : `sh "${join(root, 'hooks', 'scripts', 'run.sh')}" ${ENTRY}`;

const isOurs = (value: unknown): boolean => {
  const command = (value as StatusLine | undefined)?.command;
  return typeof command === 'string' && OURS.some((pattern) => pattern.test(command.replaceAll('\\', '/')));
};

type Settings = { object: Record<string, unknown>; indent: string; newline: boolean; text: string | undefined };

function readSettings(file: string, badMessage: string): Settings {
  if (!existsSync(file)) return { object: {}, indent: '  ', newline: true, text: undefined };
  const text = readFileSync(file, 'utf8');
  let object: unknown;
  try {
    object = JSON.parse(text);
  } catch {
    throw new Error(badMessage);
  }
  if (typeof object !== 'object' || object === null || Array.isArray(object)) throw new Error(badMessage);
  return { object: object as Record<string, unknown>, indent: text.match(/^([ \t]+)"/m)?.[1] ?? '  ', newline: text.endsWith('\n') || !text.trim(), text };
}

const serialise = (settings: Settings, object: Record<string, unknown>): string => `${JSON.stringify(object, null, settings.indent)}${settings.newline ? '\n' : ''}`;

// Written to a temporary file first, so an interruption cannot leave half a settings file.
function writeAtomic(link: string, text: string): void {
  mkdirSync(dirname(link), { recursive: true });
  // A symlinked settings file (dotfile managers) stays a link: the real file is replaced, with its mode.
  const file = existsSync(link) ? realpathSync(link) : link;
  const temp = `${file}.cc-ai-stack-${process.pid}.tmp`;
  writeFileSync(temp, text);
  if (existsSync(file)) chmodSync(temp, statSync(file).mode & 0o777);
  renameSync(temp, file);
}

const readState = (file: string): State => {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as State;
    if (data.version === 1 && data.scopes) return data;
  } catch {
    // No usable state: start again.
  }
  return { version: 1, scopes: {} };
};

const copyScripts = (root: string): void => {
  // Built next to the target and swapped in, so a running session never finds a half-copied directory.
  const fresh = `${root}.new`;
  rmSync(fresh, { recursive: true, force: true });
  cpSync(assetUrl('statusline'), fresh, { recursive: true });
  writeFileSync(join(fresh, 'VERSION'), `${cliVersion()}\n`);
  rmSync(root, { recursive: true, force: true });
  renameSync(fresh, root);
};

const timestamp = (): string => new Date().toISOString().replace(/[:.]/g, '-');

// Claude Code reads .claude/ at the project root, so look upwards for it from a subdirectory.
function projectRoot(start: string): string {
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.claude-stack', 'project.yaml')) || existsSync(join(dir, '.git'))) return dir;
    if (dir === dirname(dir)) return start;
  }
}

function settingsFile(options: StatuslineOptions, home: string): string {
  return options.project ? join(projectRoot(resolve(options.dir ?? '.')), '.claude', 'settings.local.json') : join(home, '.claude', 'settings.json');
}

const showDiff = (file: string, before: string, after: string): string =>
  createPatch(file, before, after, '', '', { context: 2 }).split('\n').slice(4).join('\n').trimEnd();

async function install(options: StatuslineOptions): Promise<number> {
  const t = translate(detectLang(options.lang, process.env) ?? 'en');
  const home = options.home ?? homedir();
  const platform = options.platform ?? process.platform;
  const { root, backups, state: stateFile } = paths(home);
  const file = settingsFile(options, home);
  const settings = readSettings(file, t('statusline.badSettings', { path: file }));
  const existing = settings.object.statusLine;
  const ours = isOurs(existing);

  if (existing !== undefined && !ours && !options.force) {
    console.log(t('statusline.exists', { path: file, command: String((existing as StatusLine).command ?? JSON.stringify(existing)) }));
    console.log(t('statusline.existsHint'));
    return 1;
  }

  const next = { ...settings.object, statusLine: { type: 'command', command: commandFor(root, platform) } };
  const text = serialise(settings, next);
  const changed = text !== settings.text;
  console.log(t('statusline.plan', { path: file, root }));
  if (changed) console.log(showDiff(file, settings.text ?? '', text));
  else console.log(t('statusline.unchanged'));
  if (options.dryRun) {
    console.log(t('adopt.dryRun'));
    return 0;
  }
  if (!options.yes) {
    if (!(process.stdin.isTTY && process.stdout.isTTY)) throw new Error(t('statusline.noTty'));
    const answer = await clack.confirm({ message: t('statusline.confirm'), active: t('yes'), inactive: t('no') });
    if (clack.isCancel(answer) || !answer) {
      console.log(t('cancelled'));
      return 1;
    }
  }

  const state = readState(stateFile);
  let backup: string | undefined;
  if (changed && settings.text !== undefined) {
    backup = join(backups, `settings-${timestamp()}.json`);
    mkdirSync(backups, { recursive: true });
    writeFileSync(backup, settings.text);
    console.log(t('statusline.backup', { path: backup }));
  }
  copyScripts(root);
  // Reinstalling over our own entry keeps what the first install remembered about the original.
  if (!ours) {
    state.scopes[file] = {
      hadPrevious: existing !== undefined && !ours,
      ...(existing !== undefined && !ours ? { previous: existing } : {}),
      createdFile: settings.text === undefined,
      ...(backup ? { backup } : {}),
      ...(settings.text !== undefined ? { original: settings.text } : {}),
      written: text,
    };
  } else if (!state.scopes[file]) {
    state.scopes[file] = { hadPrevious: false, createdFile: false, unknownPrevious: true };
  }
  // The state goes first: if the settings write fails, nothing points to scripts we cannot undo.
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
  if (changed) writeAtomic(file, text);
  console.log(t('statusline.installed', { path: file }));
  if (platform === 'win32') console.log(t('statusline.windows'));
  return 0;
}

function uninstall(options: StatuslineOptions): number {
  const t = translate(detectLang(options.lang, process.env) ?? 'en');
  const home = options.home ?? homedir();
  const { root, backups, state: stateFile } = paths(home);
  const file = settingsFile(options, home);
  const settings = readSettings(file, t('statusline.badSettings', { path: file }));
  const existing = settings.object.statusLine;

  if (existing === undefined) {
    console.log(t('statusline.notInstalled', { path: file }));
    return 0;
  }
  if (!isOurs(existing)) {
    console.log(t('statusline.notOurs', { path: file }));
    return 1;
  }

  const state = readState(stateFile);
  const scope = state.scopes[file];
  const next = { ...settings.object };
  if (scope?.hadPrevious) next.statusLine = scope.previous;
  else delete next.statusLine;

  if (settings.text !== undefined) {
    mkdirSync(backups, { recursive: true });
    writeFileSync(join(backups, `settings-${timestamp()}.json`), settings.text);
  }
  if (scope?.written !== undefined && settings.text === scope.written) {
    // Still exactly as we wrote it: put the original text back, byte for byte.
    if (scope.original === undefined) rmSync(file, { force: true });
    else writeAtomic(file, scope.original);
  } else if (scope?.createdFile && !Object.keys(next).length) rmSync(file, { force: true });
  else writeAtomic(file, serialise(settings, next));
  delete state.scopes[file];
  if (Object.keys(state.scopes).length) writeFileSync(stateFile, `${JSON.stringify(state, null, 2)}\n`);
  else {
    rmSync(root, { recursive: true, force: true });
    rmSync(stateFile, { force: true });
  }
  console.log(t(scope?.hadPrevious ? 'statusline.restored' : 'statusline.removed', { path: file }));
  if (scope?.unknownPrevious) console.log(t('statusline.lostPrevious', { dir: backups }));
  return 0;
}

export type StatuslineState = { installed: boolean; scriptVersion?: string; settings: string };

/** What is installed, without changing anything. Used by "status" and "doctor". */
export function statuslineState(options: StatuslineOptions = {}): StatuslineState {
  const home = options.home ?? homedir();
  const file = settingsFile(options, home);
  let installed = false;
  try {
    installed = isOurs((readSettings(file, '').object as { statusLine?: unknown }).statusLine);
  } catch {
    // An unreadable settings file means not installed as far as we can tell.
  }
  const versionFile = join(paths(home).root, 'VERSION');
  return { installed, settings: file, ...(installed && existsSync(versionFile) ? { scriptVersion: readFileSync(versionFile, 'utf8').trim() } : {}) };
}

function status(options: StatuslineOptions): number {
  const t = translate(detectLang(options.lang, process.env) ?? 'en');
  const home = options.home ?? homedir();
  const state = statuslineState(options);
  if (!state.installed) {
    console.log(t('statusline.status.no', { path: state.settings }));
    return 0;
  }
  console.log(t('statusline.status.yes', { path: state.settings }));
  const current = cliVersion();
  console.log(t(state.scriptVersion === current ? 'statusline.status.version' : 'statusline.status.stale', { script: state.scriptVersion ?? '?', cli: current }));
  const command = ((readSettings(state.settings, '').object.statusLine as StatusLine).command ?? '');
  const run = spawnSync(command, { shell: true, input: '{}', encoding: 'utf8', timeout: 5000, cwd: home });
  if (run.status === 0 && run.stdout.trim()) console.log(t('statusline.status.works', { output: run.stdout.trim() }));
  else console.log(t('statusline.status.broken', { reason: (run.stderr || run.error?.message || `exit ${run.status}`).trim() }));
  return run.status === 0 ? 0 : 1;
}

export async function statusline(options: StatuslineOptions): Promise<number> {
  if (options.action === 'install') return install(options);
  if (options.action === 'uninstall') return uninstall(options);
  if (options.action === 'status') return status(options);
  throw new Error('Usage: cc-ai-stack statusline <install|uninstall|status>');
}
