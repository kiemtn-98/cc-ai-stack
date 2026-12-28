// A Gradle build file that uses a version catalog names "libs.x" instead of the coordinates the rules look for.
// The coordinates of the aliases a file uses are appended to it, so that rules see them in the module using them.
import type { RepoView } from './repo';

const BUILD_FILE = /(^|\/)build\.gradle(\.kts)?$/;
const MAX_LINE = 500;

/** Accessor as written after "libs." ("boot.web", "plugins.spring.boot", "bundles.db") to the coordinates behind it. */
function parseCatalog(toml: string): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const bundles: [string, string][] = [];
  const accessor = (alias: string) => alias.replace(/[-_]/g, '.');
  let section = '';
  let open: string | undefined;
  for (const raw of toml.split('\n')) {
    const line = raw.trim();
    if (line.length > MAX_LINE || line.startsWith('#')) continue;
    if (open !== undefined) {
      bundles.push([open, line]);
      if (line.includes(']')) open = undefined;
      continue;
    }
    const header = line.match(/^\[([\w-]{1,50})\]/);
    if (header) {
      section = header[1]!;
      continue;
    }
    const entry = line.match(/^([\w.-]{1,100})[ \t]{0,10}=[ \t]{0,10}(.+)$/);
    if (!entry) continue;
    const [, alias, value] = entry as unknown as [string, string, string];
    const field = (name: string) => value.match(new RegExp(`\\b${name}[ \\t]{0,10}=[ \\t]{0,10}["']([^"']{1,200})["']`))?.[1];
    const plain = value.match(/^["']([^"']{1,300})["']/)?.[1];
    if (section === 'libraries') {
      const group = field('group');
      const name = field('name');
      const module = plain ?? field('module') ?? (group && name ? `${group}:${name}` : undefined);
      if (module) found.set(accessor(alias), [module]);
    } else if (section === 'plugins') {
      const id = plain?.split(':')[0] ?? field('id');
      if (id) found.set(`plugins.${accessor(alias)}`, [id]);
    } else if (section === 'bundles') {
      bundles.push([accessor(alias), value]);
      if (!value.includes(']')) open = accessor(alias);
    }
  }
  for (const [bundle, text] of bundles) {
    const key = `bundles.${bundle}`;
    const members = [...text.matchAll(/["']([\w.-]{1,100})["']/g)].flatMap((m) => found.get(accessor(m[1]!)) ?? []);
    found.set(key, [...(found.get(key) ?? []), ...members]);
  }
  return found;
}

export function withVersionCatalog(repo: RepoView): RepoView {
  const catalogs = new Map<string, Map<string, string[]>>();
  // The catalog of the closest directory above the build file that has one.
  const catalogFor = (path: string): Map<string, string[]> | undefined => {
    const parts = path.split('/').slice(0, -1);
    for (;;) {
      const file = [...parts, 'gradle', 'libs.versions.toml'].join('/');
      if (repo.files.includes(file)) {
        if (!catalogs.has(file)) catalogs.set(file, parseCatalog(repo.read(file) ?? ''));
        return catalogs.get(file);
      }
      if (!parts.length) return undefined;
      parts.pop();
    }
  };
  const read = (path: string): string | undefined => {
    const content = repo.read(path);
    if (content === undefined || !BUILD_FILE.test(path)) return content;
    const catalog = catalogFor(path);
    if (!catalog) return content;
    const used = [...content.matchAll(/\blibs\.([A-Za-z][\w.]{0,100})/g)]
      .flatMap((m) => catalog.get(m[1]!.replace(/\.(get|asProvider)$/, '')) ?? []);
    return used.length ? `${content}\n// ${used.join('\n// ')}\n` : content;
  };
  return { ...repo, read };
}
