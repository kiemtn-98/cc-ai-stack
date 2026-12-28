// Everything "scaffold" writes from this tool's own assets, as opposed to what the generators create.
// "update" renders the same way, so both always agree on the content of a file.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readAsset } from '../assets-dir';
import { pipelineEnvs, type Manifest } from '../manifest/schema';
import { render } from '../render/render';
import { applyEnvironment, applyPack } from './overlay';
import { versions, type Plan } from './plan';
import { TARGETS } from './stacks';

// Lowercase letters, digits and hyphens, from 2 to 20 characters, starting with a letter: it prefixes the names of the AWS resources.
export const awsName = (name: string): string => {
  const clean = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^(?![a-z])/, 'a').slice(0, 20).replace(/-+$/, '');
  return clean.length < 2 ? `${clean}-app` : clean;
};

/**
 * The parts of deploy.yml about prod. Each one starts where the line before it ends, so leaving it out leaves no gap.
 * A pipeline that never deploys prod gets none of them, and PROD_DEPLOY means nothing to it. An older commit still has its own workflow.
 */
const PROD_PARTS: Record<string, string> = {
  PROD_TAG_NOTE: '\n#   tag v*            -> prod, only when the repository variable PROD_DEPLOY is "github"',
  PROD_MANUAL_NOTE: ' (prod: same switch; add required reviewers where the GitHub plan has them)',
  PROD_SETUP_NOTE: ', required reviewers on prod',
  PROD_TAG_TRIGGER: "\n    tags: ['v*']",
  PROD_SWITCH: '\n          PROD_DEPLOY: ${{ vars.PROD_DEPLOY }}',
  PROD_TAG_BRANCH: '\n          elif [[ $GITHUB_REF == refs/tags/v* ]]; then environment=prod',
  PROD_GUARD: [
    '',
    '          # prod is opt-in: a private repository may have no required reviewers (or no environments at all) on its GitHub plan.',
    '          if [ "$environment" = prod ] && [ "$PROD_DEPLOY" != github ]; then',
    '            how="Set the repository variable PROD_DEPLOY to \'github\' only if a required reviewer protects prod; otherwise deploy it by hand (docs/runbook-deploy.md)."',
    '            if [ "$GITHUB_EVENT_NAME" = workflow_dispatch ]; then echo "::error::prod is not deployed from GitHub. $how"; exit 1; fi',
    '            echo "::warning::prod was not deployed: it is not deployed from GitHub. $how"; environment=',
    '          fi',
  ].join('\n'),
};

/** Only when declared: a project without the field keeps the text it has. */
const skipsDev = ({ infra }: Manifest): boolean => Boolean(infra.pipelineEnvs && !infra.pipelineEnvs.includes('dev'));

const deployValues = (manifest: Manifest): Record<string, string> => {
  const envs = pipelineEnvs(manifest);
  const prod = envs.includes('prod');
  return {
    DEPLOY_ENVIRONMENTS: `[${envs.join(', ')}]`,
    DEPLOY_DEFAULT_ENV: envs[0]!,
    DEPLOY_ENV_WORDS: envs.join(' '),
    DEPLOY_PUSH_ENV: prod ? "(startsWith(github.ref, 'refs/tags/v') && 'prod' || 'dev')" : "'dev'",
    DEPLOY_PUSH_NOTE: skipsDev(manifest) ? 'nothing (dev is not deployed from GitHub)' : 'dev',
    ...Object.fromEntries(Object.entries(PROD_PARTS).map(([key, text]) => [key, prod ? text : ''])),
  };
};

/** What the deploy runbook asks about prod. The templates have no "else", so both answers have a name. */
// How the container of each backend is asked to remove leftover files.
const FILES_CLEAN: Record<string, string> = { nestjs: 'node dist/storage/clean', fastapi: 'python -m app.storage.clean', gin: '/app/api clean-files', 'spring-boot': 'java -jar app.jar --spring.profiles.active=clean-files' };

const runbookFlags = (manifest: Manifest): Record<string, boolean> => {
  const prodByHand = manifest.infra.envs.includes('prod');
  const prodPipeline = pipelineEnvs(manifest).includes('prod');
  const noDevPipeline = skipsDev(manifest);
  return { devPipeline: !noDevPipeline, noDevPipeline, prodPipeline, noProdPipeline: !prodPipeline, prodByHand, noProd: !prodByHand, prodOnlyByHand: prodByHand && !prodPipeline };
};

const packValues = (manifest: Manifest, plan: Plan): Record<string, string> => ({
  PROJECT_NAME: manifest.name,
  // The apps are always "api", "web" and "mobile", and pnpm filters by package name.
  ROOT_PACKAGE: ['api', 'web', 'mobile'].includes(manifest.name) ? `${manifest.name}-root` : manifest.name,
  COVERAGE: String(manifest.workflow.coverage),
  // Branches and functions of the sample code are harder to cover than its lines, so their threshold stops at 80.
  COVERAGE_BRANCHES: String(Math.min(manifest.workflow.coverage, 80)),
  // JaCoCo takes a ratio.
  COVERAGE_RATIO: String(manifest.workflow.coverage / 100),
  PNPM_VERSION: versions().pnpm!,
  ...deployValues(manifest),
  AWS_NAME: awsName(manifest.name),
  TERRAFORM_VERSION: versions().terraform!,
  ...plan.values,
});

/** Applies the packs of the plan and the deploy runbook on top of what the directory already holds. */
export function applyTemplates(directory: string, manifest: Manifest, plan: Plan): void {
  const values = packValues(manifest, plan);
  for (const pack of plan.packs) applyPack(directory, pack, values);
  // One directory per environment, in the files the user edits afterwards. A preview environment has no fixed infrastructure.
  const envPack = TARGETS[manifest.infra.target]?.envPack;
  if (envPack) {
    for (const env of manifest.infra.envs.filter((id) => id !== 'preview')) {
      applyEnvironment(directory, envPack, `infra/terraform/envs/${env}`, { ...values, ENV_NAME: env, ENV_IS_PROD: String(env === 'prod'), ENV_SENTRY: String(manifest.infra.observability === 'sentry') });
    }
  }
  if (manifest.infra.target === 'vps-compose' || manifest.infra.target === 'aws-ecs') {
    // Next to the generic runbook, which the user may already have edited.
    mkdirSync(join(directory, 'docs'), { recursive: true });
    writeFileSync(join(directory, 'docs/runbook-deploy.md'), render(readAsset(`templates/${manifest.ai.lang}/docs/runbook-deploy${manifest.infra.target === 'aws-ecs' ? '-aws' : ''}.md`), { ...manifest, ...runbookFlags(manifest), goose: manifest.backend.framework === 'gin', authModule: plan.built.includes('auth'), storageModule: plan.built.includes('storage'), filesClean: FILES_CLEAN[manifest.backend.framework] ?? '' }));
  }
}
