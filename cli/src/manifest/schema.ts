import { z } from 'zod';
import { IDS } from '../catalog/ids';

// A selectable field also accepts "auto" (let the AI decide), "none" and "other" (described in `notes`).
const pick = <const T extends readonly string[]>(ids: T) => z.enum([...ids, 'auto', 'none', 'other']);

const pickMany = <const T extends readonly string[]>(ids: T) =>
  z
    .array(pick(ids))
    .refine((v) => v.length < 2 || !v.some((x) => x === 'auto' || x === 'none'), {
      message: '"auto" and "none" cannot be combined with other values',
    });

const locale = z.enum(IDS.locale);

/** Absent means an app in English only; a CLI that does not know the field still reads such a manifest. */
const i18n = z
  .strictObject({
    locales: z
      .array(locale)
      .min(1)
      .refine((list) => new Set(list).size === list.length, { message: 'a language is listed twice' }),
    defaultLocale: locale,
  })
  .refine(({ locales, defaultLocale }) => locales.includes(defaultLocale), { message: 'must be one of "locales"', path: ['defaultLocale'] });

/** An exact path from the root of the project. The files of the tool itself are not the project's to keep. */
const projectPath = z.string().refine((path) => !/^[a-z]:|^\.claude-stack\/|\\/i.test(path) && !path.split('/').some((part) => ['', '.', '..'].includes(part)), {
  // Compared as text with the paths this tool writes, so another spelling of the same file would not protect it.
  message: 'must be a path like "scripts/deploy.sh": inside the project, with "/", without "." or ".." parts, and outside .claude-stack/',
});

const schema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().regex(/^[a-z0-9][a-z0-9._-]*$/, 'use lowercase letters, digits, ".", "_" or "-"'),
  description: z.string().optional(),
  // "adopt" marks an existing codebase: it is never scaffolded. Absent means "init".
  origin: z.enum(['init', 'adopt']).optional(),
  type: pick(IDS.type),
  layout: z.strictObject({
    kind: pick(IDS.layoutKind),
    tool: pick(IDS.layoutTool),
    packageManager: pick(IDS.packageManager),
  }),
  language: pick(IDS.language),
  backend: z.strictObject({ framework: pick(IDS.backend), api: pickMany(IDS.api) }),
  frontend: z.strictObject({ framework: pick(IDS.frontend), ui: pickMany(IDS.ui), state: pickMany(IDS.state), forms: pick(IDS.forms).default('none') }),
  mobile: pick(IDS.mobile),
  i18n: i18n.optional(),
  data: z.strictObject({
    db: pick(IDS.db),
    orm: pick(IDS.orm),
    cache: pick(IDS.cache),
    queue: pick(IDS.queue),
    search: pick(IDS.search).default('none'),
    storage: pick(IDS.storage),
  }),
  auth: pick(IDS.auth),
  aiFeatures: pick(IDS.aiFeatures),
  infra: z
    .strictObject({
      target: pick(IDS.infraTarget),
      iac: pick(IDS.iac),
      envs: z.array(z.enum(IDS.env)).min(1),
      // The environments deploy.yml may deploy. Absent means all of "envs"; read it with pipelineEnvs().
      pipelineEnvs: z.array(z.enum(IDS.env)).min(1).optional(),
      observability: pick(IDS.observability),
    })
    .superRefine(({ envs, pipelineEnvs }, context) => {
      const unknown = pipelineEnvs?.filter((env) => !envs.includes(env)) ?? [];
      if (unknown.length) {
        context.addIssue({ code: 'custom', path: ['pipelineEnvs'], message: `must be a part of "infra.envs", which lacks: ${unknown.join(', ')}` });
      }
    }),
  workflow: z.strictObject({
    git: pick(IDS.git),
    ci: pick(IDS.ci),
    tasks: pick(IDS.tasks),
    unit: pick(IDS.unit),
    e2e: pick(IDS.e2e),
    coverage: z.int().min(0).max(100),
    lint: pick(IDS.lint),
    loadTest: pick(IDS.loadTest).default('none'),
    commitHooks: pick(IDS.commitHooks).default('none'),
    dependencyBot: pick(IDS.dependencyBot).default('none'),
  }),
  ai: z.strictObject({
    agents: z.array(z.enum(IDS.agent)).min(1),
    lang: z.enum(IDS.lang),
    // Plugin hook switches. Formatting defaults to on for "init" projects and off for adopted ones.
    hooks: z.strictObject({ format: z.boolean().optional() }).optional(),
  }),
  // Files the project has made its own: "update" and "add" hand over new versions instead of writing them.
  update: z.strictObject({ keep: z.array(projectPath).default([]) }).optional(),
  // Free text keyed by field path, e.g. { "backend.framework": "Phoenix" }.
  notes: z.record(z.string(), z.string().min(1)).default({}),
});

export type Manifest = z.infer<typeof schema>;

/** The environments GitHub deploys. The others of "infra.envs" exist too, but a person deploys them. */
export const pipelineEnvs = ({ infra }: Manifest): Manifest['infra']['envs'] => infra.pipelineEnvs ?? infra.envs;

export type ParseResult = { ok: true; manifest: Manifest } | { ok: false; errors: string[] };

const otherPaths = (value: unknown, path: string[] = []): string[] => {
  if (value === 'other' || (Array.isArray(value) && value.includes('other'))) return [path.join('.')];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => otherPaths(child, [...path, key]));
};

export function parseManifest(input: unknown): ParseResult {
  const result = schema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
    return { ok: false, errors };
  }
  const { notes, ...fields } = result.data;
  const errors = otherPaths(fields)
    .filter((path) => !notes[path])
    .map((path) => `notes.${path}: describe the "other" choice for ${path}`);
  return errors.length ? { ok: false, errors } : { ok: true, manifest: result.data };
}
