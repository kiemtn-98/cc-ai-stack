// A module brings a migration numbered for a new project. A project with migrations of its own gets it after them.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OutputFile } from '../fs/writer';
import type { Migration } from '../scaffold/stacks';

const filesIn = (root: string, directory: string): string[] => (existsSync(join(root, directory)) ? readdirSync(join(root, directory)) : []);

/** The numbers of the files whose name starts with one, such as "V7_1__more.sql" and "00002_notes.sql". */
const numbers = (names: string[], pattern: RegExp): number[] => names.flatMap((name) => pattern.exec(name)?.[1] ?? []).map(Number);

/** The revisions of Alembic nothing follows. More than one means "alembic upgrade head" no longer knows where to go. */
export function alembicHeads(root: string, { directory, file }: Migration): string[] {
  const revisions: string[] = [];
  const followed = new Set<string>();
  for (const name of filesIn(root, directory).filter((entry) => entry.endsWith('.py') && entry !== file)) {
    const text = readFileSync(join(root, directory, name), 'utf8');
    const revision = /^revision\b[^=\n]*=\s*["']([^"']+)["']/m.exec(text)?.[1];
    if (!revision) continue;
    revisions.push(revision);
    // A merge revision names several, in a tuple that may take several lines.
    const down = /^down_revision\b[^=\n]*=\s*(\([^)]*\)|\[[^\]]*\]|.*)$/m.exec(text)?.[1] ?? '';
    for (const [, id] of down.matchAll(/["']([^"']+)["']/g)) followed.add(id!);
  }
  return revisions.filter((revision) => !followed.has(revision)).sort();
}

/** The migration of the module among the rendered files, renamed or relinked to come after those of the project. */
export function placeMigration<T extends OutputFile>(root: string, migration: Migration, files: T[]): T[] {
  const { kind, directory, file } = migration;
  const path = `${directory}/${file}`;
  return files.map((entry) => {
    if (entry.path !== path) return entry;
    if (kind === 'alembic') {
      const [head] = alembicHeads(root, migration);
      return head === undefined ? entry : { ...entry, content: String(entry.content).replace(/^down_revision = .*$/m, `down_revision = "${head}"`) };
    }
    const pattern = kind === 'flyway' ? /^V(\d+)[\d._]*__.*\.sql$/ : /^(\d+)_.*\.sql$/;
    const own = numbers(filesIn(root, directory), pattern);
    const next = Math.max(0, ...own) + 1;
    const planned = numbers([file], pattern)[0]!;
    if (next <= planned) return entry;
    const renamed = kind === 'flyway' ? file.replace(/^V\d+/, `V${next}`) : file.replace(/^\d+/, String(next).padStart(5, '0'));
    return { ...entry, path: `${directory}/${renamed}` };
  });
}
