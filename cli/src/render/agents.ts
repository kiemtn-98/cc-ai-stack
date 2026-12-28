// Files for coding agents other than Claude Code. The workflow lives once in docs/ai-rules/ (written from
// assets/agent-rules); each agent only gets the small file that makes it read those rules.
import { readAsset } from '../assets-dir';
import type { OutputFile } from '../fs/writer';
import type { Manifest } from '../manifest/schema';
import { render } from './render';

export const RULES_DIR = 'docs/ai-rules';
export const AGENTS_FILE = 'AGENTS.md';
export const GEMINI_FILE = 'GEMINI.md';
export const COPILOT_FILE = '.github/copilot-instructions.md';
/** Files that may already belong to the user, so "adopt" writes a marked block instead of a file. */
export const BLOCK_FILES = [AGENTS_FILE, GEMINI_FILE, COPILOT_FILE];

type Lang = Manifest['ai']['lang'];
type Index = { files: Record<string, Record<Lang, string>> };

const GUARD_DIR = 'scripts/agent-guard';
const GUARD_SCRIPTS = ['run.sh', 'guard.mjs', 'deny.mjs', 'lib/hook.mjs', 'lib/shell.mjs'];
/** Agents whose shell commands a hook of theirs can stop, and the file that registers it. */
const GUARDED = { codex: '.codex/hooks.json', cursor: '.cursor/hooks.json' } as const;

function guardFiles(agents: Manifest['ai']['agents']): OutputFile[] {
  const guarded = (Object.keys(GUARDED) as (keyof typeof GUARDED)[]).filter((agent) => agents.includes(agent));
  if (!guarded.length) return [];
  return [
    ...[...GUARD_SCRIPTS, ...guarded.map((agent) => `${agent}.mjs`)].map((file) => ({ path: `${GUARD_DIR}/${file}`, content: readAsset(`agent-guard/${file}`) })),
    ...guarded.map((agent) => ({ path: GUARDED[agent], content: readAsset(`agent-guard/hooks/${agent}.json`) })),
  ];
}

const index = (): Index => JSON.parse(readAsset('agent-rules/index.json')) as Index;
const ALWAYS = 'workflow';

const TEXT = {
  en: {
    follow: (path: string) => `Read and follow \`${path}\`.`,
    copilot: `Follow \`AGENTS.md\` and the rules in \`${RULES_DIR}/\`: start with \`workflow.md\`, then read the file for the step you are on before you begin it.`,
    gemini: 'Rules for this repository are in `AGENTS.md`.',
  },
  vi: {
    follow: (path: string) => `Đọc và làm theo \`${path}\`.`,
    copilot: `Tuân theo \`AGENTS.md\` và các quy tắc trong \`${RULES_DIR}/\`: bắt đầu từ \`workflow.md\`, rồi đọc file của bước đang làm trước khi bắt đầu bước đó.`,
    gemini: 'Quy tắc của repo này nằm trong `AGENTS.md`.',
  },
} satisfies Record<Lang, unknown>;

/** The content a block of a file of the user holds (no title: the file has its own). */
export const copilotBody = (lang: Lang): string => TEXT[lang].copilot;
export const geminiBody = (lang: Lang): string => `${TEXT[lang].gemini}\n\n@AGENTS.md`;

const frontmatter = (fields: [string, string | boolean][]): string =>
  `---\n${fields.map(([key, value]) => `${key}: ${key === 'description' ? JSON.stringify(value) : value}`).join('\n')}\n---\n`;

/** One rule file per workflow step, in the format of the agent. */
function ruleFiles(manifest: Manifest, dir: string, extension: string, header: (always: boolean, description: string) => string): OutputFile[] {
  const { lang } = manifest.ai;
  return Object.entries(index().files).map(([name, descriptions]) => ({
    path: `${dir}/cc-${name}.${extension}`,
    content: `${header(name === ALWAYS, descriptions[lang])}\n${TEXT[lang].follow(`${RULES_DIR}/${name}.md`)}\n`,
  }));
}

/** Everything except AGENTS.md itself, which "adopt" may have to merge into a file of the user. */
export function agentExtraFiles(manifest: Manifest): OutputFile[] {
  const { agents, lang } = manifest.ai;
  const others = agents.filter((a) => a !== 'claude-code');
  if (!others.length) return [];
  const files: OutputFile[] = Object.keys(index().files).map((name) => ({
    path: `${RULES_DIR}/${name}.md`,
    content: readAsset(`agent-rules/${lang}/${name}.md`),
  }));
  if (others.includes('cursor')) {
    files.push(...ruleFiles(manifest, '.cursor/rules', 'mdc', (always, description) =>
      frontmatter([['description', description], ['alwaysApply', always]])));
  }
  if (others.includes('windsurf')) {
    files.push(...ruleFiles(manifest, '.windsurf/rules', 'md', (always, description) =>
      frontmatter([['trigger', always ? 'always_on' : 'model_decision'], ['description', description]])));
  }
  if (others.includes('copilot')) files.push({ path: COPILOT_FILE, content: `# Copilot\n\n${copilotBody(lang)}\n` });
  if (others.includes('gemini-cli')) files.push({ path: GEMINI_FILE, content: `# Gemini CLI\n\n${geminiBody(lang)}\n` });
  return [...files, ...guardFiles(others)];
}

export function agentFiles(manifest: Manifest): OutputFile[] {
  const extra = agentExtraFiles(manifest);
  if (!extra.length) return [];
  const data = { ...manifest, description: manifest.description ?? '' };
  return [{ path: AGENTS_FILE, content: render(readAsset(`templates/${manifest.ai.lang}/${AGENTS_FILE}`), data) }, ...extra];
}
