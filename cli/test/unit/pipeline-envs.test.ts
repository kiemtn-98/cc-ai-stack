import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { parseManifest, type Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { renderManaged } from '../../src/update/render';
import { tempDir, validManifest } from './helpers';

type Env = Manifest['infra']['envs'][number];

const DEPLOY_YML = '.github/workflows/deploy.yml';
const RUNBOOK = 'docs/runbook-deploy.md';
const TARGETS = [['vps-compose', 'nest-next-pg'], ['aws-ecs', 'nest-next-aws']] as const;

const manifestWith = (preset: string, envs: Env[], lang: 'en' | 'vi' = 'en', pipelineEnvs?: Env[]): Manifest => {
  const manifest = loadPreset(preset, { name: 'demo', lang });
  manifest.infra.envs = envs;
  if (pipelineEnvs) manifest.infra.pipelineEnvs = pipelineEnvs;
  return manifest;
};
const rendered = (manifest: Manifest): Map<string, string> =>
  new Map(renderManaged(manifest, { code: true, built: ['auth', 'slots'] }).map(({ path, content }) => [path, String(content)]));

// Recorded before the templates could leave prod out: a project that declares nothing gets the same bytes.
describe('[DO-01] a project that does not declare pipelineEnvs', () => {
  const cases = TARGETS.flatMap(([target, preset]) =>
    ([['dev', 'prod'], ['dev', 'staging', 'prod']] as Env[][]).flatMap((envs) => (['en', 'vi'] as const).map((lang) => [target, envs.join('+'), lang, preset, envs] as const)),
  );
  it.each(cases)('%s, %s, %s: same deploy.yml and runbook', (_target, _envs, lang, preset, envs) => {
    const files = rendered(manifestWith(preset, [...envs], lang));
    const hash = (path: string) => createHash('sha256').update(files.get(path)!).digest('hex');
    expect({ [DEPLOY_YML]: hash(DEPLOY_YML), [RUNBOOK]: hash(RUNBOOK) }).toMatchSnapshot();
  });
});

type Workflow = {
  on: { push: { branches: string[]; tags?: string[] }; workflow_dispatch: { inputs: { environment: { options: string[]; default: string } } } };
  concurrency?: { group: string };
  jobs: Record<string, { steps: { id?: string; run?: string; env?: Record<string, string> }[] }>;
};

/** Runs the "plan" step of deploy.yml the way a runner would. */
const runPlan = (yml: string, event: 'push' | 'workflow_dispatch', ref: string, input = '', prodDeploy = 'github') => {
  const steps = Object.values((parseYaml(yml) as Workflow).jobs).flatMap((job) => job.steps);
  const root = tempDir();
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('init', '-q');
  git('-c', 'user.email=t@example.invalid', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'x');
  const output = join(root, 'output');
  writeFileSync(output, '');
  const { status, stderr } = spawnSync('bash', ['-c', steps.find((step) => step.id === 'plan')!.run!], {
    cwd: root, encoding: 'utf8',
    // The switch is on by default: a pipeline without prod must not read it.
    env: { PATH: process.env.PATH!, HOME: root, GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_OUTPUT: output, REPOSITORY: 'o/r', INPUT_ENVIRONMENT: input, PROD_DEPLOY: prodDeploy },
  });
  return { status, stderr, environment: /^environment=(.*)$/m.exec(readFileSync(output, 'utf8'))?.[1] };
};

// Declared (prod is deployed by hand), and a project without prod at all.
const WITHOUT_PROD: [string, Env[], Env[] | undefined][] = [
  ['[dev, prod] with pipelineEnvs [dev]', ['dev', 'prod'], ['dev']],
  ['[dev]', ['dev'], undefined],
];

describe.each(TARGETS)('a pipeline without prod: %s', (_target, preset) => {
  describe.each(WITHOUT_PROD)('%s', (_name, envs, pipelineEnvs) => {
    const yml = () => rendered(manifestWith(preset, envs, 'en', pipelineEnvs)).get(DEPLOY_YML)!;

    it('[DO-02][DO-04] deploy.yml has no trace of prod and stays valid', () => {
      const text = yml();
      const workflow = parseYaml(text) as Workflow;
      expect(text).not.toMatch(/prod\b|PROD_DEPLOY|refs\/tags|required reviewers|v\*|__[A-Z]/);
      expect(workflow.on.push).toEqual({ branches: ['main'] });
      expect(workflow.on.workflow_dispatch.inputs.environment).toMatchObject({ options: ['dev'], default: 'dev' });
      if (workflow.concurrency) expect(workflow.concurrency.group).toBe("deploy-${{ github.event_name == 'workflow_dispatch' && inputs.environment || 'dev' }}");
      expect(text).toContain('never redirected to another one');
    });

    it('[DO-03] deploys dev from main and never prod', () => {
      expect(runPlan(yml(), 'push', 'refs/heads/main')).toMatchObject({ status: 0, environment: 'dev' });
      expect(runPlan(yml(), 'workflow_dispatch', 'refs/heads/main', 'dev')).toMatchObject({ status: 0, environment: 'dev' });
      expect(runPlan(yml(), 'workflow_dispatch', 'refs/heads/main', 'prod')).toMatchObject({ status: 0, environment: '' });
    });
  });

  it('[DO-07] envs [prod] keeps the tag and the switch', () => {
    const text = rendered(manifestWith(preset, ['prod'])).get(DEPLOY_YML)!;
    expect((parseYaml(text) as Workflow).on.push.tags).toEqual(['v*']);
    expect(runPlan(text, 'push', 'refs/heads/main').environment).toBe('');
    expect(runPlan(text, 'push', 'refs/tags/v1.0.0').environment).toBe('prod');
    expect(runPlan(text, 'workflow_dispatch', 'refs/heads/main', 'prod').environment).toBe('prod');
    expect(runPlan(text, 'push', 'refs/tags/v1.0.0', '', '')).toMatchObject({ status: 0, environment: '' });
    expect(runPlan(text, 'workflow_dispatch', 'refs/heads/main', 'prod', '').status).toBe(1);
  });
});

describe('[DO-06] pipelineEnvs in the manifest', () => {
  const parse = (pipelineEnvs: unknown) => {
    const input = validManifest();
    input.infra.envs = ['dev', 'prod'];
    input.infra.pipelineEnvs = pipelineEnvs;
    return parseManifest(input);
  };
  it('accepts a part of envs', () => expect(parse(['dev'])).toMatchObject({ ok: true }));
  it.each([[['dev', 'staging'], 'staging'], [[], ''], [['nowhere'], '']])('refuses %j, naming the field', (value, name) => {
    const result = parse(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join('\n')).toMatch(new RegExp(`infra\\.pipelineEnvs.*${name}`));
  });
});

describe('[DO-14] update.keep in the manifest', () => {
  const parse = (path: string) => parseManifest({ ...validManifest(), update: { keep: [path] } });
  it.each(['.github/workflows/deploy.yml', 'apps/web/src/app/[locale]/page.tsx', 'docs/a..b.md'])('accepts %s', (path) => expect(parse(path).ok).toBe(true));
  it.each(['/etc/passwd', 'C:\\x', '../x', 'a/../b', 'a\\..\\b', '.github\\deploy.yml', './.github/workflows/deploy.yml', 'a/./b', '', '.claude-stack/project.yaml'])('refuses "%s", naming the field', (path) => {
    const result = parse(path);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.join()).toContain('update.keep');
  });
});

it('[DO-08] Terraform still has every environment of the project', () => {
  const paths = [...rendered(manifestWith('nest-next-aws', ['dev', 'prod'], 'en', ['dev'])).keys()];
  for (const env of ['dev', 'prod']) expect(paths.some((path) => path.startsWith(`infra/terraform/envs/${env}/`))).toBe(true);
});

const HEADINGS = {
  en: { who: '## Who can deploy `prod` from GitHub', byHand: '### `prod` by hand', reference: 'see "`prod` by hand"', above: '(above)' },
  vi: { who: '## Ai deploy được `prod` từ GitHub', byHand: '### `prod` bằng tay', reference: 'xem "`prod` bằng tay"', above: '(mục trên)' },
};

describe.each(TARGETS)('the deploy runbook: %s', (target, preset) => {
  describe.each(['en', 'vi'] as const)('%s', (lang) => {
    const words = HEADINGS[lang];
    const runbook = (envs: Env[], pipelineEnvs?: Env[]) => rendered(manifestWith(preset, envs, lang, pipelineEnvs)).get(RUNBOOK)!;

    it('[DO-05] with prod by hand only: says so and drops the GitHub way', () => {
      const text = runbook(['dev', 'prod'], ['dev']);
      expect(text).not.toContain(words.who);
      expect(text).not.toContain('PROD_DEPLOY');
      expect(text).toMatch(lang === 'en' ? /`prod` of this project is deployed by hand only/ : /`prod` của dự án này chỉ deploy bằng tay/);
      if (target === 'vps-compose') expect(text).toContain(words.byHand);
      else expect(text).toContain('<ECR_PREFIX>-api:<image-tag>');
    });

    it('[DO-09] does not say that main deploys dev when GitHub does not deploy it', () => {
      const wrong = lang === 'en' ? 'a push to `main` deploys `dev`' : 'push lên `main` deploy `dev`';
      expect(runbook(['dev', 'staging', 'prod'], ['dev'])).toContain(wrong);
      const files = rendered(manifestWith(preset, ['dev', 'staging', 'prod'], lang, ['staging']));
      expect(files.get(RUNBOOK)).not.toContain(wrong);
      expect(files.get(RUNBOOK)).not.toMatch(/The `dev` run of|Run `dev` của/);
      expect(files.get(DEPLOY_YML)).not.toMatch(/push to main +-> dev/);
    });

    it('[DO-04] without prod: no section about it', () => {
      const text = runbook(['dev']);
      for (const gone of [words.who, words.byHand, 'PROD_DEPLOY', 'DEPLOY_ENV=prod', 'deploy.sh prod', '`v*`']) expect(text).not.toContain(gone);
      expect(text).toContain(target === 'vps-compose' ? 'scripts/deploy.sh <env>' : 'scripts/aws-deploy.sh <env>');
      // The restore on a new server still needs the command that copies the files.
      if (target === 'vps-compose') expect(text).toContain('tar -c docker-compose.prod.yml');
    });

    it.each([
      [['dev', 'prod'], undefined], [['dev', 'prod'], ['dev']], [['dev', 'prod'], ['prod']], [['dev'], undefined], [['prod'], undefined],
      [['dev', 'staging', 'prod'], ['dev', 'staging']], [['dev', 'staging'], undefined],
    ] as [Env[], Env[] | undefined][])('[DO-09] %j with pipelineEnvs %j: nothing left to fill in, no reference to a missing section', (envs, pipelineEnvs) => {
      const text = runbook(envs, pipelineEnvs);
      expect(text).not.toMatch(/\{\{|\}\}|\n\n\n/);
      if (text.includes(words.reference)) expect(text).toContain(words.byHand);
      if (text.includes(words.above)) expect(text).toContain(words.who);
    });
  });
});
