import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isReady, realGh, type GhRunner } from '../backlog/gh';
import { detectLang, translate } from '../i18n/i18n';
import { loadManifest, MANIFEST_PATH } from '../manifest/io';
import { collect } from '../metrics/collect';
import { compute } from '../metrics/compute';
import { format } from '../metrics/format';
import { remoteRepo } from './backlog';

export type MetricsOptions = { dir?: string; lang?: string; repo?: string; since?: string; until?: string; json?: boolean; gh?: GhRunner; today?: string };

const DEFAULT_DAYS = 90;

const pad = (n: number) => String(n).padStart(2, '0');
const localDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && localDay(new Date(`${text}T12:00:00`)) === text;

export async function metrics(options: MetricsOptions): Promise<number> {
  const root = resolve(options.dir ?? '.');
  const manifestFile = join(root, MANIFEST_PATH);
  const manifest = existsSync(manifestFile) ? loadManifest(manifestFile) : undefined;
  const lang = detectLang(options.lang, {}) ?? manifest?.ai.lang ?? detectLang(undefined, process.env) ?? 'en';
  const t = translate(lang);

  const until = options.until ?? options.today ?? localDay(new Date());
  if (!isDay(until)) throw new Error(t('metrics.badDate', { value: until }));
  const start = new Date(`${until}T12:00:00`);
  start.setDate(start.getDate() - (DEFAULT_DAYS - 1));
  const since = options.since ?? localDay(start);
  if (!isDay(since)) throw new Error(t('metrics.badDate', { value: since }));
  if (since > until) throw new Error(t('metrics.badPeriod', { since, until }));

  const remote = await remoteRepo(root);
  const repo = options.repo ?? remote;
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(t('metrics.noRepo'));
  const gh = options.gh ?? realGh;
  if (!(await isReady(gh))) throw new Error(t('metrics.noGh'));

  const result = compute(await collect(gh, repo, remote && remote.toLowerCase() !== repo.toLowerCase() ? undefined : root), { since, until });
  console.log(options.json ? JSON.stringify({ repo, ...result }, null, 2) : format(result, repo, lang).join('\n'));
  return 0;
}
