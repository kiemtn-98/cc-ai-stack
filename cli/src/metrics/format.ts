// The table of `metrics`, in the language of the project.
import type { Lang } from '../catalog/catalog';
import { translate } from '../i18n/i18n';
import { SIZES, type Metric, type Metrics, type Spread } from './compute';

export function format(m: Metrics, repo: string, lang: Lang): string[] {
  const t = translate(lang);
  const n = (value: number) => String(value);
  const percent = (ratio: number) => `${Math.round(ratio * 100)}%`;
  const local = (text: string) => (lang === 'vi' ? text.replace('.', ',') : text);
  // "0.0 days" would read as nothing at all.
  const decimal = (value: number) => local(value > 0 && value < 0.05 ? '<0.1' : value.toFixed(1));
  const missing = (reason: string) => t('metrics.missing', { reason: t(`metrics.reason.${reason}`) });
  const show = <T>(metric: Metric<T>, line: (value: T) => string) => (metric.value === null ? missing(metric.reason!) : line(metric.value));
  const days = (spread: Spread) => t('metrics.days', { median: decimal(spread.median), p90: decimal(spread.p90) });
  // One line for several groups: name the reason once when no group has data.
  const grouped = (groups: [string, Metric<Spread>][]) =>
    groups.every(([, g]) => g.value === null)
      ? // A group that has tasks says more than one that has none.
        missing((groups.find(([, g]) => g.reason !== 'noSizedTasks') ?? groups[0]!)[1].reason!)
      : groups.map(([name, g]) => `${name} ${g.value ? days(g.value) : '—'}`).join(' · ');

  return [
    t('metrics.header', { repo, since: m.period.since, until: m.period.until }),
    t('metrics.tasks', { value: show(m.tasks, (v) => `${v.total} (S ${v.S} · M ${v.M} · L ${v.L})`) }),
    t('metrics.cycle', { value: grouped(SIZES.map((s) => [s, m.cycleDays[s]])) }),
    ...(m.tasksWithoutPr ? [t('metrics.withoutPr', { count: n(m.tasksWithoutPr) })] : []),
    t('metrics.prs', {
      value: show(m.pullRequests, (v) => `${v.total} (feat ${v.feat} · fix ${v.fix} · ${t('metrics.other')} ${v.other})`),
    }),
    ...(m.pullRequests.value && m.pullRequests.value.fixShare !== null ? [t('metrics.fixShare', { value: percent(m.pullRequests.value.fixShare) })] : []),
    ...(m.pullRequests.value?.withoutIssue ? [t('metrics.withoutIssue', { count: n(m.pullRequests.value.withoutIssue) })] : []),
    t('metrics.lead', { value: grouped([['feat', m.leadDays.feat], ['fix', m.leadDays.fix]]) }),
    t('metrics.review', { value: show(m.reviewDays, days) }),
    t('metrics.bugs', { value: show(m.bugs, (v) => t('metrics.bugsValue', { total: n(v.total), production: n(v.production) })) }),
    t('metrics.regressions', {
      value: show(m.regressions, (v) =>
        v.ratio === null ? n(v.count) : t('metrics.regressionsValue', { count: n(v.count), tasks: n(v.tasks), percent: percent(v.ratio) }),
      ),
    }),
    ...(m.regressions.value?.causes.length
      ? [t('metrics.causes', { list: m.regressions.value.causes.map((c) => `#${c.pr} (${c.count})`).join(', ') })]
      : []),
    t('metrics.tested', { value: show(m.bugsWithTest, (v) => `${v.withTest}/${v.total}`) }),
    t('metrics.incidents', { value: show(m.incidents, n) }),
    t('metrics.postmortems', { value: show(m.postmortems, (v) => t('metrics.postmortemsValue', { total: n(v.total), approved: n(v.approved) })) }),
  ];
}
