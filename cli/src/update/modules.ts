// The modules "add" knows: each one is a change of the manifest, with its conditions.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDS } from '../catalog/ids';
import type { Manifest } from '../manifest/schema';
import { dependencyBotFiles } from '../render/github';
import { listFiles } from '../scaffold/overlay';
import { planScaffold } from '../scaffold/plan';
import { BACKENDS, MOBILES, WEBS } from '../scaffold/stacks';
import { missingSeam, ownLibraries } from './i18n';
import { alembicHeads } from './migrations';
import { routeObstacles } from './next-routes';

export const MODULES: Record<string, readonly string[]> = {
  sentry: [],
  mobile: ['expo'],
  deploy: ['aws-ecs'],
  agent: IDS.agent,
  'dependency-bot': IDS.dependencyBot,
  auth: ['self-jwt'],
  slots: [],
  i18n: ['vi'],
};

export const usage = (): string[] =>
  Object.entries(MODULES).map(([name, ids]) => (ids.length ? `${name} <${ids.join('|')}>` : name));

export type Project = { root: string; manifest: Manifest; adopted: boolean; code: boolean; built: string[] };

export type Change =
  | { kind: 'already' }
  /** Why the module cannot be added, as a message key. */
  | { kind: 'refused'; key: string; values?: Record<string, string> }
  | {
      kind: 'change';
      /** Part of the branch name. */
      slug: string;
      manifest: Manifest;
      /** The modules built into the code once this one is added. */
      built: string[];
      /** The one field to write into project.yaml; none when the manifest already says it. */
      edit?: { path: string[]; value: unknown; append?: boolean; /** Fields written together with it. */ also?: { path: string[]; value: string }[] };
    };

const refused = (key: string, values?: Record<string, string>): Change => ({ kind: 'refused', key, values });

function change({ manifest, built }: Project, slug: string, path: string[], value: string, append = false): Change {
  const next = structuredClone(manifest);
  const parent = path.slice(0, -1).reduce<Record<string, unknown>>((o, key) => o[key] as Record<string, unknown>, next);
  const key = path.at(-1)!;
  parent[key] = append ? [...(parent[key] as string[]), value] : value;
  return { kind: 'change', slug, manifest: next, built, edit: { path, value, append } };
}

/** For modules that change code: only a project "scaffold" built from tested packs can take them. */
function codeChange(project: Project, result: Change): Change {
  if (project.adopted) return refused('add.adopted');
  if (!project.code) return refused('add.notScaffolded');
  if (result.kind !== 'change') return result;
  const unsupported = [
    ...new Set([
      ...planScaffold(project.manifest, { built: project.built }).unsupported,
      ...planScaffold(result.manifest, { built: result.built }).unsupported,
    ]),
  ];
  return unsupported.length ? refused('add.unsupported', { fields: unsupported.join('; ') }) : result;
}

const readIfThere = (root: string, path: string): string | undefined =>
  existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined;

/** What shows that the project has its own authentication; writing over it would break it. */
function ownAuth({ root, manifest }: Project): string[] {
  const own = BACKENDS[manifest.backend.framework]?.auth?.own;
  if (!own) return [];
  const directory = join(root, own.directory);
  const [emptyPath, stillEmpty] = own.empty ?? [];
  const place = emptyPath === undefined ? undefined : readIfThere(root, emptyPath);
  const found = existsSync(directory)
    ? listFiles(directory)
        .filter((name) => !name.includes('__pycache__') && !own.files.includes(name))
        .map((name) => `${own.directory}/${name}`)
    : [];
  // A missing place is a missing foundation, reported on its own.
  if (place !== undefined && !stillEmpty!.test(place)) found.push(emptyPath!);
  if (own.dependencies.test(readIfThere(root, own.manifest) ?? '')) found.push(own.manifest);
  for (const directory of [own.models.directory].flat()) {
    const models = join(root, directory);
    for (const name of existsSync(models) ? listFiles(models) : []) {
      const path = `${directory}/${name}`;
      if (name.endsWith(own.models.extension) && !found.includes(path) && own.models.pattern.test(readIfThere(root, path) ?? '')) found.push(path);
    }
  }
  return found;
}

/** The empty places the auth packs replace; projects generated before they existed do not have them. */
function missingFoundation({ root, manifest }: Project): string[] {
  const parts = [BACKENDS[manifest.backend.framework]?.auth, WEBS[manifest.frontend.framework]?.auth, MOBILES[manifest.mobile]?.auth];
  return parts
    .flatMap((part) => part?.foundation ?? [])
    .filter(([path, mention]) => {
      const text = readIfThere(root, path);
      return text === undefined || (mention !== undefined && !text.includes(mention));
    })
    .map(([path]) => path);
}

function authChange(project: Project): Change {
  const { manifest, built } = project;
  if (built.includes('auth')) return { kind: 'already' };
  if (!['self-jwt', 'none', 'auto'].includes(manifest.auth)) return refused('add.taken', { field: 'auth', value: manifest.auth });
  const declared = manifest.auth === 'self-jwt';
  const next: Change = {
    kind: 'change',
    slug: 'auth-self-jwt',
    manifest: { ...structuredClone(manifest), auth: 'self-jwt' },
    built: [...built, 'auth'],
    edit: declared ? undefined : { path: ['auth'], value: 'self-jwt' },
  };
  const result = codeChange(project, next);
  if (result.kind !== 'change') return result;
  const own = ownAuth(project);
  if (own.length) return refused('add.authExists', { found: own.join(', ') });
  const missing = missingFoundation(project);
  if (missing.length) return refused('add.authFoundation', { files: missing.join(', ') });
  const migration = BACKENDS[manifest.backend.framework]?.auth?.migration;
  const heads = migration?.kind === 'alembic' ? alembicHeads(project.root, migration) : [];
  return heads.length > 1 ? refused('add.migrationHeads', { heads: heads.join(', ') }) : result;
}

/** A second language next to English, which stays the default: the addresses and texts there are now are English. */
function i18nChange(project: Project, id: 'vi'): Change {
  const { manifest, root, built } = project;
  const locales = manifest.i18n?.locales ?? [];
  if (locales.includes(id)) return { kind: 'already' };
  if (locales.some((locale) => locale !== 'en')) return refused('add.taken', { field: 'i18n.locales', value: locales.join(', ') });
  const i18n: Manifest['i18n'] = { locales: ['en', id], defaultLocale: 'en' };
  const result = codeChange(project, {
    kind: 'change',
    slug: `i18n-${id}`,
    manifest: { ...structuredClone(manifest), i18n },
    built,
    edit: { path: ['i18n'], value: i18n },
  });
  if (result.kind !== 'change') return result;
  const missing = missingSeam(root, manifest);
  if (missing.length) return refused('add.i18nSeam', { files: missing.join(', ') });
  const own = ownLibraries(root, manifest);
  if (own.length) return refused('add.i18nOwn', { found: own.join(', ') });
  const obstacles = manifest.frontend.framework === 'nextjs' ? routeObstacles(root) : [];
  return obstacles.length ? refused('add.i18nRoutes', { found: obstacles.join(', ') }) : result;
}

/** `id` has been checked against MODULES. */
export function moduleChange(name: string, id: string, project: Project): Change {
  const { manifest, root } = project;
  const { workflow, infra, ai } = manifest;

  if (name === 'auth') return authChange(project);
  if (name === 'i18n') return i18nChange(project, id as 'vi');

  // Ports and databases per worktree: files only, the manifest does not change.
  if (name === 'slots') {
    if (project.built.includes('slots')) return { kind: 'already' };
    return codeChange(project, { kind: 'change', slug: 'slots', manifest, built: [...project.built, 'slots'] });
  }

  if (name === 'sentry') {
    if (infra.observability === 'sentry') return { kind: 'already' };
    if (!['none', 'auto'].includes(infra.observability)) {
      return refused('add.taken', { field: 'infra.observability', value: infra.observability });
    }
    return codeChange(project, change(project, 'sentry', ['infra', 'observability'], 'sentry'));
  }

  if (name === 'mobile') {
    const exists = existsSync(join(root, 'apps/mobile'));
    if (manifest.mobile === id) return { kind: 'already' };
    if (!['none', 'auto'].includes(manifest.mobile)) return refused('add.taken', { field: 'mobile', value: manifest.mobile });
    if (exists) return refused('add.mobileExists');
    return codeChange(project, change(project, `mobile-${id}`, ['mobile'], id));
  }

  if (name === 'deploy') {
    if (infra.target === id) return { kind: 'already' };
    if (!['none', 'auto'].includes(infra.target)) return refused('add.taken', { field: 'infra.target', value: infra.target });
    if (!['none', 'auto', 'terraform'].includes(infra.iac)) return refused('add.taken', { field: 'infra.iac', value: infra.iac });
    const result = change(project, `deploy-${id}`, ['infra', 'target'], id);
    if (result.kind === 'change') {
      result.manifest.infra.iac = 'terraform';
      result.edit!.also = [{ path: ['infra', 'iac'], value: 'terraform' }];
    }
    return codeChange(project, result);
  }

  if (name === 'agent') {
    if ((ai.agents as string[]).includes(id)) return { kind: 'already' };
    return change(project, `agent-${id}`, ['ai', 'agents'], id, true);
  }

  if (workflow.dependencyBot === id) return { kind: 'already' };
  if (!['none', 'auto'].includes(workflow.dependencyBot)) {
    return refused('add.taken', { field: 'workflow.dependencyBot', value: workflow.dependencyBot });
  }
  if (workflow.git !== 'github') return refused('add.notGithub', { git: workflow.git });
  const result = change(project, `dependency-bot-${id}`, ['workflow', 'dependencyBot'], id);
  if (result.kind === 'change' && !dependencyBotFiles(result.manifest).length) {
    return refused('add.noBotConfig', { language: manifest.language });
  }
  return result;
}
