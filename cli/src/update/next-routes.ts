// "add i18n" on Next.js: every route moves under app/[locale]/. The files are the user's, so they are moved
// as they are, merged with what the language pack changes, and the imports the move breaks are rewritten.
import { existsSync } from 'node:fs';
import { join, posix } from 'node:path';
import { cliVersion } from '../assets-dir';
import { hashOf, type Managed } from '../fs/writer';
import { listFiles } from '../scaffold/overlay';
import { mergeText } from './merge';
import { readBytes, type Item } from './plan';

const SRC = 'apps/web/src/';
const APP = `${SRC}app/`;
const LOCALE = 'app/[locale]/';
// Served once for every language, from the root of "app".
const STAYS = /^(global-error(\.test)?\.[jt]sx?|(favicon|icon|apple-icon|opengraph-image|twitter-image|robots|sitemap|manifest)\d*(\.alt)?\.\w+)$|^[^/]+\.css$|(^|\/)route\.[jt]s$|^api\//;
const SOURCE = /\.[cm]?[jt]sx?$/;

const filesOf = (root: string, dir: string): string[] =>
  existsSync(join(root, dir)) ? listFiles(join(root, dir)).map((path) => path.replaceAll('\\', '/')) : [];

/** What makes moving the routes by machine unsafe. */
export function routeObstacles(root: string): string[] {
  const own = ['', 'src/'].flatMap((dir) => ['middleware.ts', 'middleware.js', 'proxy.ts', 'proxy.js'].map((name) => `apps/web/${dir}${name}`));
  const found = [...own, 'apps/web/pages', 'apps/web/src/pages', 'apps/web/app', `${APP}[locale]`].filter((path) => existsSync(join(root, path)));
  // Route groups and parallel routes change what a folder means; a catch-all at the root collides with the one of the pack.
  const special = filesOf(root, APP).filter((path) => /(^|\/)[(@][^/]*\//.test(path) || /^\[\[?\.\.\./.test(path));
  return [...found, ...special.map((path) => `${APP}${path}`)];
}

const IMPORT = /((?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bvi\.(?:mock|doMock|importActual)(?:<[^()]*>)?\(\s*)(['"]))((?:\.{1,2}\/|@\/)[^'"]*)\2/g;

/**
 * The text with its relative and "@/" imports pointing where the files are after the move.
 * `file` and the keys of `moved` are paths below "src".
 */
export function rewriteImports(text: string, file: string, moved: ReadonlyMap<string, string>): string {
  const destination = moved.get(file) ?? file;
  const targetOf = (path: string): string => {
    for (const end of ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx']) {
      const to = moved.get(`${path}${end}`);
      if (to) return end ? to.slice(0, -end.length) : to;
    }
    return path;
  };
  return text.replace(IMPORT, (whole, head: string, quote: string, specifier: string) => {
    const alias = specifier.startsWith('@/');
    const path = alias ? specifier.slice(2) : posix.join(posix.dirname(file), specifier);
    const target = targetOf(path);
    if (alias) return target === path ? whole : `${head}@/${target}${quote}`;
    let relative = posix.relative(posix.dirname(destination), target);
    if (!relative.startsWith('.')) relative = `./${relative}`;
    // The same words written another way are left as the user wrote them.
    return posix.normalize(relative) === posix.normalize(specifier) ? whole : `${head}${relative}${quote}`;
  });
}

export type Routes = { items: Item[]; managed: Managed; links: string[] };

/**
 * `items` and `managed` are the plan of the module so far; `previous` and `next` what this version renders
 * without and with the language.
 */
export async function moveRoutes(
  root: string,
  input: { items: Item[]; managed: Managed; recorded: Managed; previous: Map<string, Buffer>; next: Map<string, Buffer> },
): Promise<Routes> {
  const { recorded, previous, next } = input;
  const managed = structuredClone(input.managed);
  const routes = filesOf(root, APP).filter((path) => !STAYS.test(path));
  const moved = new Map(routes.map((path) => [`app/${path}`, `${LOCALE}${path}`]));
  const rewrite = (content: Buffer, file: string): Buffer =>
    SOURCE.test(file) ? Buffer.from(rewriteImports(content.toString(), file, moved)) : content;

  const made: Item[] = [];
  const replaced = new Set<string>();
  for (const [from, to] of moved) {
    const [old, path] = [`${SRC}${from}`, `${SRC}${to}`];
    const current = readBytes(root, old)!;
    const [base, template] = [previous.get(old), next.get(path)];
    const unedited = base !== undefined && current.equals(base);
    let content = rewrite(current, from);
    let status: Item['status'] = 'create';
    if (template && unedited) content = template;
    else if (template && base) {
      const merged = await mergeText(content, rewrite(base, from), template, cliVersion());
      if (merged) [content, status] = [merged.content, merged.conflict ? 'conflict' : 'create'];
    }
    made.push({ path, status, after: content }, { path: old, status: 'delete', before: current });
    replaced.add(path).add(old);
    if (recorded.files[old] !== undefined) {
      // An edited file is recorded with what the tool would have written, so it still reads as edited.
      managed.files[path] = hashOf(unedited ? content : (template ?? base ?? content));
      delete managed.files[old];
    }
  }
  // A page the user deleted does not come back at its new place.
  for (const old of previous.keys()) {
    const path = old.replace(APP, `${SRC}${LOCALE}`);
    if (old.startsWith(APP) && path !== old && recorded.files[old] !== undefined && readBytes(root, old) === undefined) {
      replaced.add(path);
      delete managed.files[path];
    }
  }

  const items = [...input.items.filter((item) => !replaced.has(item.path)), ...made];
  // The files that stay but import a moved one.
  const links: string[] = [];
  const sources = new Set([...filesOf(root, SRC), ...items.filter((i) => i.after && i.path.startsWith(SRC)).map((i) => i.path.slice(SRC.length))]);
  for (const file of sources) {
    const path = `${SRC}${file}`;
    if (!SOURCE.test(file) || moved.has(file)) continue;
    const item = items.find((i) => i.path === path);
    if (item && (!item.after || item.status === 'pending' || item.status === 'kept')) continue;
    const current = item?.after ?? readBytes(root, path)!;
    if (!file.startsWith('i18n/') && /from ['"]next\/link['"]/.test(current.toString())) links.push(path);
    // Files the module writes already point to the new places.
    if (item || !moved.size) continue;
    const after = rewrite(current, file);
    if (after.equals(current)) continue;
    if (managed.files[path] === hashOf(current)) managed.files[path] = hashOf(after);
    items.push({ path, status: 'replace', before: current, after });
  }
  return { items, managed, links };
}
