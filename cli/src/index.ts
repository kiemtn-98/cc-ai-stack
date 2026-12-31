#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { add } from './commands/add';
import { adopt } from './commands/adopt';
import { backlogSync } from './commands/backlog';
import { formatReport, runDoctor } from './commands/doctor';
import { detectCommand } from './commands/detect';
import { init } from './commands/init';
import { metrics } from './commands/metrics';
import { remove } from './commands/remove';
import { scaffold } from './commands/scaffold';
import { statusline, statuslineState } from './commands/statusline';
import { update } from './commands/update';
import { worktree } from './commands/worktree';
import { detectLang } from './i18n/i18n';
import { loadManifest, MANIFEST_PATH } from './manifest/io';

const HELP = `Usage: cc-ai-stack <command> [options]

Commands:
  init [dir]              Set up a project by answering questions
    --preset <name>         nest-next-pg | nest-react-pg | nest-vue-pg | nest-nuxt-pg
                            | fastapi-next-pg | spring-next-pg | gin-next-pg
                            | nest-next-expo-pg | nest-next-aws
    --config <file>         Use an existing project.yaml
    --yes                   Do not ask anything
    --force                 Add missing files to a non-empty directory
  scaffold [--dir <path>] Generate the base code for a recommended stack
    --dry-run               Only list what would run
  detect [dir]            Show the stack of an existing project (writes nothing)
    --json                  Machine-readable output
  adopt [dir]             Add the AI setup to an existing git project
    --level <0|1|2>         0: rules block + plugin, 1: also manifest and templates (default), 2: also onboarding
    --yes                   Do not ask anything
    --no-branch             Write on the current branch and do not commit
    --dry-run               Only show what would change
  update [dir]            Bring the files this tool manages up to this version
    --yes                   Do not ask anything
    --no-branch             Write on the current branch instead of a new one
    --dry-run               Only show what would change
                            Exit code 2: some files have conflicts to resolve
  add [module] [id]       Add a part to an existing project; without a module, list them
                            sentry | mobile expo | agent <id> | dependency-bot <renovate|dependabot> | deploy aws-ecs | auth self-jwt | slots | i18n vi
    --dir <path>            Project directory (default: the current one)
    --yes, --dry-run, --no-branch   As for update
  remove [dir]            Undo what init or adopt added
    --yes                   Do not ask; keep anything you have edited
    --dry-run               Only show what would be removed
  backlog sync [dir]      Create GitHub issues from docs/backlog.md (dry run unless --apply)
    --apply                 Create labels, milestones and issues for real
    --repo <owner/name>     Repository (default: from the backlog or the git remote)
  metrics [dir]           Show task, pull request and bug figures from GitHub (reads only)
    --since <date>          First day, YYYY-MM-DD (default: 90 days up to --until)
    --until <date>          Last day (default: today)
    --json                  Machine-readable output
    --repo <owner/name>     Repository (default: from the git remote)
  worktree <new|adopt|list|remove> [name]
                          Run several sessions at once: each worktree gets its own ports and databases
    --from <ref>            new: where the branch starts (default: HEAD)
    --branch <name>         new: the branch (default: feat/<name>)
    --force                 remove: also with uncommitted changes, or when Docker fails
    --yes                   remove: do not ask before deleting the databases of the worktree
  statusline <install|uninstall|status>
                          Show the current step and suggested model in the Claude Code status bar
    --project               Only for this project (.claude/settings.local.json), not for you everywhere
    --force                 Replace a status line you already have (uninstall puts it back)
    --yes, --dry-run        As for update
  doctor [--dir <path>]   Check the tools a project needs

Options:
  --lang <en|vi>          Language (default: from the locale)
  -h, --help              Show this help
  -v, --version           Show the version`;

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      dir: { type: 'string' },
      lang: { type: 'string' },
      preset: { type: 'string' },
      config: { type: 'string' },
      yes: { type: 'boolean', short: 'y' },
      force: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      json: { type: 'boolean' },
      level: { type: 'string' },
      'no-branch': { type: 'boolean' },
      apply: { type: 'boolean' },
      repo: { type: 'string' },
      since: { type: 'string' },
      until: { type: 'string' },
      project: { type: 'boolean' },
      from: { type: 'string' },
      branch: { type: 'string' },
    },
  });

  if (values.version) {
    console.log((createRequire(import.meta.url)('../package.json') as { version: string }).version);
    return 0;
  }
  if (values.help || positionals.length === 0) {
    console.log(HELP);
    return 0;
  }
  if (positionals[0] === 'init' && positionals.length <= 2) {
    return init({ ...values, dir: positionals[1] });
  }
  if (positionals[0] === 'detect' && positionals.length <= 2) {
    return detectCommand({ dir: positionals[1] ?? values.dir, json: values.json, lang: values.lang });
  }
  if (positionals[0] === 'adopt' && positionals.length <= 2) {
    return adopt({
      dir: positionals[1] ?? values.dir,
      lang: values.lang,
      level: values.level,
      yes: values.yes,
      dryRun: values['dry-run'],
      noBranch: values['no-branch'],
    });
  }
  if (positionals[0] === 'update' && positionals.length <= 2) {
    return update({
      dir: positionals[1] ?? values.dir,
      lang: values.lang,
      yes: values.yes,
      dryRun: values['dry-run'],
      noBranch: values['no-branch'],
    });
  }
  if (positionals[0] === 'add' && positionals.length <= 3) {
    return add({
      module: positionals[1],
      id: positionals[2],
      dir: values.dir,
      lang: values.lang,
      yes: values.yes,
      dryRun: values['dry-run'],
      noBranch: values['no-branch'],
    });
  }
  if (positionals[0] === 'remove' && positionals.length <= 2) {
    return remove({ dir: positionals[1] ?? values.dir, lang: values.lang, yes: values.yes, dryRun: values['dry-run'] });
  }
  if (positionals[0] === 'backlog' && positionals[1] === 'sync' && positionals.length <= 3) {
    return backlogSync({ dir: positionals[2] ?? values.dir, lang: values.lang, repo: values.repo, apply: values.apply });
  }
  if (positionals[0] === 'metrics' && positionals.length <= 2) {
    return metrics({ dir: positionals[1] ?? values.dir, lang: values.lang, repo: values.repo, since: values.since, until: values.until, json: values.json });
  }
  if (positionals[0] === 'worktree' && positionals.length >= 2 && positionals.length <= 3) {
    return worktree({
      action: positionals[1],
      name: positionals[2],
      dir: values.dir,
      lang: values.lang,
      from: values.from,
      branch: values.branch,
      force: values.force,
      yes: values.yes,
    });
  }
  if (positionals[0] === 'statusline' && positionals.length === 2) {
    return statusline({
      action: positionals[1],
      dir: values.dir,
      lang: values.lang,
      project: values.project,
      force: values.force,
      dryRun: values['dry-run'],
      yes: values.yes,
    });
  }
  if (positionals[0] === 'scaffold' && positionals.length === 1) {
    return scaffold({ dir: values.dir, dryRun: values['dry-run'], lang: values.lang });
  }
  if (positionals[0] !== 'doctor' || positionals.length > 1) {
    throw new Error(`Unknown command: ${positionals.join(' ')}. See: cc-ai-stack --help`);
  }

  const file = join(resolve(values.dir ?? '.'), MANIFEST_PATH);
  const report = await runDoctor({ manifest: existsSync(file) ? loadManifest(file) : undefined, statusline: statuslineState().installed || statuslineState({ project: true, dir: values.dir }).installed });
  console.log(formatReport(report, detectLang(values.lang, process.env) ?? 'en'));
  return report.ok ? 0 : 1;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: Error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);
