// Decides, from the manifest alone, whether a tested stack pack covers the project and what will run.
import { readAsset } from '../assets-dir';
import type { Manifest } from '../manifest/schema';
import type { Pack } from './overlay';
import { BACKENDS, MOBILES, TARGETS, WEBS, type AuthPart, type Generator, type MobilePack, type WebPack } from './stacks';

export type Step = { app: 'api' | 'web' | 'mobile'; command: string; args: string[]; retries?: number };

export type Plan = {
  /** Fields whose value has no tested pack; scaffolding refuses when this is not empty. */
  unsupported: string[];
  steps: Step[];
  /** Run after the packs, in the same directory as the generators. */
  postSteps: Step[];
  packs: string[];
  /** Placeholder values that depend on the chosen stacks. */
  values: Record<string, string>;
  /** Declared choices the base code does not include yet. */
  later: string[];
  /** Modules of "built" this plan contains the packs of. */
  built: string[];
  /** Command of the mobile release workflow, when one is generated. */
  releaseCommand?: string;
};

export const versions = (): Record<string, string> => JSON.parse(readAsset('stacks/versions.json'));

/** Every pinned tool as a placeholder: "uv" is UV_VERSION, "eas-cli" is EAS_CLI_VERSION. Scoped npm packages have none. */
export const versionValues = (pinned: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(pinned)
      .filter(([name]) => /^[a-z][a-z0-9-]*$/.test(name))
      .map(([name, version]) => [`${name.toUpperCase().replaceAll('-', '_')}_VERSION`, version]),
  );

/** The NestJS schematics have the narrowest range: ^22.22.3 || ^24.15.0 || >=26. */
export function nodeSatisfies(version: string): boolean {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (major === 22) return minor > 22 || (minor === 22 && patch >= 3);
  if (major === 24) return minor >= 15;
  return major >= 26;
}

/** Wiring of the DSNs into the local stack and the image builds; every value is empty without Sentry. */
function sentryValues(enabled: boolean, variable: string): Record<string, string> {
  const wiring = {
    ENV_SENTRY: `\n\n# Error reporting (Sentry). Empty disables it.\nSENTRY_DSN=\n# Built into the web bundle. "docker compose build" reads it here; for "pnpm build", export it in the shell.\n${variable}=`,
    API_COMPOSE_ENV: '\n      SENTRY_DSN: ${SENTRY_DSN:-}',
    WEB_COMPOSE_ENV: '\n    environment:\n      SENTRY_DSN: ${SENTRY_DSN:-}',
    WEB_COMPOSE_ARGS: `, args: { ${variable}: '\${${variable}:-}' }`,
    WEB_BUILD_ENV: `ARG ${variable}\nENV ${variable}=$${variable}\n`,
    WEB_BUILD_ARGS: `\n          build-args: ${variable}=\${{ vars.${variable} }}`,
    // Only these projects record a path with "sentry" in it, which makes its rule take the hash for a token.
    GITLEAKS_SENTRY: [
      '', '',
      '[[rules]]',
      'id = "sentry-access-token"',
      '[[rules.allowlists]]',
      'condition = "AND"',
      'regexTarget = "line"',
      "paths = ['''(^|/)\\.claude-stack/managed\\.json$''']",
      "regexes = ['''\": \"[0-9a-f]{64}\",?\\s*$''']",
    ].join('\n'),
  };
  return enabled ? wiring : Object.fromEntries(Object.keys(wiring).map((key) => [key, '']));
}

const keyValues = (messages: object, prefix = ''): Record<string, string> =>
  Object.entries(messages).reduce<Record<string, string>>((all, [key, value]) => {
    const name = `${prefix}_${key.replace(/[A-Z]/g, '_$&').toUpperCase()}`;
    return Object.assign(all, typeof value === 'string' ? { [name]: value } : keyValues(value as object, name));
  }, {});

/** Language settings, and the texts the browser tests look for, in the default language: "T_ITEMS_ADD". */
function i18nValues({ i18n }: Manifest, web: WebPack): Record<string, string> {
  const defaultLocale = i18n?.defaultLocale ?? 'en';
  const pack = defaultLocale === 'en' ? web.common : web.i18n.pack;
  const messages = `src/i18n/messages/${defaultLocale}.json`;
  // The texts a module merges into the messages.
  const merged = web.auth ? (JSON.parse(readAsset(`stacks/${web.auth.shared ?? web.auth.pack}/pack.json`)) as Pack).json?.[messages] : undefined;
  return {
    ...keyValues(JSON.parse(readAsset(`stacks/${pack}/overlay/${messages}`)) as object, 'T'),
    ...keyValues(merged ?? {}, 'T'),
    APP_LOCALE: defaultLocale,
    APP_LOCALES: (i18n?.locales ?? ['en']).join(','),
    // Without languages the configuration of the browser tests stays as it was.
    PLAYWRIGHT_LOCALE: hasLanguagePack(i18n) ? `, locale: '${defaultLocale === 'vi' ? 'vi-VN' : 'en-US'}'` : '',
  };
}

/**
 * The Jest settings of the mobile app. Its preset compiles only the packages it names: Sentry ships ES modules in more
 * than "@sentry/react-native", and so do the translation libraries. Every placeholder is empty without them.
 */
function mobileJest(mobile: MobilePack, sentry: boolean, languages: boolean): Record<string, string> {
  if (!sentry && !languages) return { MOBILE_JEST_REQUIRE: '', MOBILE_JEST: '' };
  const compiled = [sentry ? '@sentry/' : '@sentry/react-native', ...(languages ? mobile.i18n.esModules : [])].join('|');
  const setup = languages ? "\n  setupFiles: ['<rootDir>/src/i18n/test-setup.ts']," : '';
  return {
    MOBILE_JEST_REQUIRE: "const { transformIgnorePatterns } = require('jest-expo/jest-preset');\n\n",
    MOBILE_JEST: `\n  transformIgnorePatterns: transformIgnorePatterns.map((pattern) => pattern.replace('@sentry/react-native', '${compiled}')),${setup}`,
  };
}

/** Empty strings for the placeholders of an optional part of the mobile app. */
const blank = (values: Record<string, string>): Record<string, string> => Object.fromEntries(Object.keys(values).map((key) => [key, '']));

/** English alone is what every pack already writes. */
const hasLanguagePack = (i18n: Manifest['i18n']): boolean => Boolean(i18n?.locales.some((locale) => locale !== 'en'));

/** Wiring of CORS_ORIGINS into the local stack. The production compose file never receives it. */
function corsValues(enabled: boolean): { ENV_CORS: string; API_COMPOSE_ENV: string } {
  if (!enabled) return { ENV_CORS: '', API_COMPOSE_ENV: '' };
  return {
    ENV_CORS: '\n\n# Browser origins allowed to call the API directly, comma separated. Only Expo web in development needs it\n# (http://localhost:8081); a native app does not use CORS. Empty disables it.\nCORS_ORIGINS=',
    API_COMPOSE_ENV: '\n      CORS_ORIGINS: ${CORS_ORIGINS:-}',
  };
}

/** A YAML flow list of quoted words as a Terraform list. A value a backend forgot stays empty: its own placeholder reports it. */
const hclList = (yaml: string | undefined): string => (yaml ?? '').replaceAll("'", '"');

const authPacks = ({ pack, shared }: AuthPart): string[] => (shared ? [shared, pack] : [pack]);

/** Every part of the app a sign-in touches needs its pack: half a module would lock the clients out. */
function hasAuthPacks({ backend, frontend, mobile, infra }: Manifest): boolean {
  const target = TARGETS[infra.target];
  const app = MOBILES[mobile];
  return Boolean(BACKENDS[backend.framework]?.auth && WEBS[frontend.framework]?.auth) && (!app || Boolean(app.auth)) && (!target || Boolean(target.auth));
}

// Files on the disk of the server survive a release where the compose stack does, or where nothing is deployed yet.
const VOLUME_TARGETS = ['vps-compose', 'none', 'auto'];

/** Uploaded files have an owner, so there is no storage without the sign-in. */
function hasStoragePacks({ backend, frontend, data, infra }: Manifest): boolean {
  return data.storage === 'local-volume' && VOLUME_TARGETS.includes(infra.target) && Boolean(BACKENDS[backend.framework]?.storage && WEBS[frontend.framework]?.storage);
}

function hasRealtimePacks({ backend, frontend }: Manifest): boolean {
  return backend.api.includes('realtime') && Boolean(BACKENDS[backend.framework]?.realtime && WEBS[frontend.framework]?.realtime);
}

/** The modules "scaffold" builds for this manifest. */
export function modulesToBuild(manifest: Manifest): string[] {
  const auth = manifest.auth === 'self-jwt' && hasAuthPacks(manifest);
  return [...(auth ? ['auth'] : []), ...(auth && hasStoragePacks(manifest) ? ['storage'] : []), ...(hasRealtimePacks(manifest) ? ['realtime'] : [])];
}

/** Wiring of the stream of changes into the files shared by every project; every value is empty without it. */
function realtimeValues(enabled: boolean, hook: string): Record<string, string> {
  const wiring = {
    EVENTS_IMPORT: "\nimport { EventsModule } from './events/events.module';",
    EVENTS_MODULE: ', EventsModule',
    LIVE_ITEMS_IMPORT: "\nimport { useLiveItems } from '../realtime/use-live-items';",
    LIVE_ITEMS_HOOK: hook,
    MOBILE_LIVE_IMPORT: "\nimport { useLiveItems } from '../realtime/use-live-items';",
    MOBILE_LIVE_HOOK: '\n  useLiveItems(queryClient);',
    // The driver announces through its own classes, so the code needs it to compile.
    PG_DRIVER_SCOPE: '',
    // The end of a stream is dispatched once more, on a thread that no longer knows who asked.
    SPRING_ASYNC_PERMIT: '.dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ASYNC)\n                        .permitAll()\n                        ',
    FLYWAY_REALTIME: [
      '',
      '',
      '-- Tells every copy of the API which list changed, on commit. The message holds no data.',
      "CREATE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_notify('app_events', TG_ARGV[0]); RETURN NULL; END $$;",
      '-- For another list: the same trigger on its table, with its own name.',
      'CREATE TRIGGER item_notify AFTER INSERT OR UPDATE OR DELETE ON item',
      "    FOR EACH STATEMENT EXECUTE FUNCTION notify_change('items');",
    ].join('\n'),
    GOOSE_REALTIME: [
      '',
      '',
      '-- Tells every copy of the API which list changed, on commit. The message holds no data.',
      '-- +goose StatementBegin',
      "CREATE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_notify('app_events', TG_ARGV[0]); RETURN NULL; END $$;",
      '-- +goose StatementEnd',
      '-- For another list: the same trigger on its table, with its own name.',
      'CREATE TRIGGER items_notify AFTER INSERT OR UPDATE OR DELETE ON items',
      "    FOR EACH STATEMENT EXECUTE FUNCTION notify_change('items');",
    ].join('\n'),
    PY_EVENTS_IMPORT: '\nfrom app.events.routes import router as events_router',
    PY_EVENTS_ROUTE: '\n    api.include_router(events_router, dependencies=auth_setup.protected())',
    // In the first migration and not one of its own: a chain of revisions could not take "add auth" after it.
    // Realtime is only chosen at "scaffold", so no database is past this revision without it.
    ALEMBIC_REALTIME: [
      '',
      '    # Tells every copy of the API which list changed, on commit. The message holds no data.',
      '    op.execute(',
      '        "CREATE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS "',
      "        \"$$ BEGIN PERFORM pg_notify('app_events', TG_ARGV[0]); RETURN NULL; END $$\"",
      '    )',
      '    # For another list: the same trigger on its table, with its own name.',
      '    op.execute(',
      '        \'CREATE TRIGGER "Item_notify" AFTER INSERT OR UPDATE OR DELETE ON "Item" \'',
      '        "FOR EACH STATEMENT EXECUTE FUNCTION notify_change(\'items\')"',
      '    )',
    ].join('\n'),
    ALEMBIC_REALTIME_DOWN: '\n    op.execute("DROP FUNCTION notify_change()")',
  };
  if (enabled) return wiring;
  const blank = Object.fromEntries(Object.keys(wiring).map((key) => [key, '']));
  return { ...blank, PG_DRIVER_SCOPE: '\n      <scope>runtime</scope>' };
}

/** Wiring of the uploaded files into the files shared by every project; every value is empty without them. */
function storageValues(enabled: boolean, framework: string): Record<string, string> {
  // The Node image runs as "node", the others as "app".
  const user = framework === 'nestjs' ? 'node:node' : 'app';
  const variables = [
    '', '',
    '# Uploaded files: the largest one, and what one account may hold, in bytes. Empty: 10 MB and 500 MB.',
    'FILES_MAX_BYTES=',
    'FILES_QUOTA_BYTES=',
  ].join('\n');
  const wiring = {
    STORAGE_COMPOSE_ENV: '\n      FILES_DIR: /data/files\n      FILES_MAX_BYTES: ${FILES_MAX_BYTES:-}\n      FILES_QUOTA_BYTES: ${FILES_QUOTA_BYTES:-}',
    STORAGE_MOUNT: "\n    # The uploaded files. Removing this volume removes them.\n    volumes: ['files-data:/data/files']",
    STORAGE_VOLUME: '\n  files-data:',
    // A new volume takes over the owner of the folder it is mounted on, so the user of the app can write.
    STORAGE_DOCKERFILE: `\nRUN mkdir -p /data/files && chown ${user} /data/files`,
    // After the dump, and only in the daily run: a deploy does not wait for it. A failure keeps the ping back.
    STORAGE_BACKUP: '\n# The uploaded files, after the dump that lists them.\n[ "$kind" != daily ] || bash scripts/backup-files.sh',
    ENV_STORAGE: variables,
    // nginx refuses bodies over 1 MB by itself; the API has the real limit and counts while it reads.
    // The API description of the Gin stack is written by hand, and a test compares it with the routes.
    API_OPENAPI_STORAGE: [
      '',
      '  /api/files:',
      '    get:',
      '      summary: List your files, newest first',
      '      parameters:',
      '        - name: limit',
      '          in: query',
      '          schema:',
      '            type: integer',
      '            minimum: 1',
      '            maximum: 100',
      '            default: 20',
      '        - name: cursor',
      '          in: query',
      '          description: The nextCursor of the previous page',
      '          schema:',
      '            type: string',
      '      responses:',
      "        '200':",
      '          description: One page of files',
      "        '400':",
      '          description: Bad Request',
      '    post:',
      '      summary: Upload a file, sent as the body (application/octet-stream)',
      '      parameters:',
      '        - name: name',
      '          in: query',
      '          required: true',
      '          schema:',
      '            type: string',
      '      requestBody:',
      '        required: true',
      '        content:',
      '          application/octet-stream:',
      '            schema:',
      '              type: string',
      '              format: binary',
      '      responses:',
      "        '201':",
      '          description: The file that was stored',
      "        '400':",
      '          description: Bad Request',
      "        '409':",
      '          description: Not enough space left',
      "        '413':",
      '          description: The file is too large',
      "        '415':",
      '          description: Not a PNG, JPEG, WebP or PDF file',
      "        '429':",
      '          description: Too many uploads at once',
      '  /api/files/{id}/content:',
      '    get:',
      '      summary: Download a file',
      '      parameters:',
      '        - name: id',
      '          in: path',
      '          required: true',
      '          schema:',
      '            type: integer',
      '      responses:',
      "        '200':",
      '          description: The content, as an attachment',
      "        '404':",
      '          description: No such file',
      '  /api/files/{id}:',
      '    delete:',
      '      summary: Delete a file',
      '      parameters:',
      '        - name: id',
      '          in: path',
      '          required: true',
      '          schema:',
      '            type: integer',
      '      responses:',
      "        '204':",
      '          description: The file is gone',
      "        '404':",
      '          description: No such file',
    ].join('\n'),
    API_SPEC_IMPORT_STORAGE: '"api/internal/files"\n\t',
    API_SPEC_ROUTES_STORAGE: ', files.Routes(nil)',
    STORAGE_NGINX: '\n    # Uploads: the API has the size limit (FILES_MAX_BYTES), and reads the file as it arrives.\n    client_max_body_size 0;\n    proxy_request_buffering off;',
    STORAGE_GITIGNORE: '\napps/api/data/',
    STORAGE_DOCKERIGNORE: '\n**/data/files',
  };
  return enabled ? wiring : Object.fromEntries(Object.keys(wiring).map((key) => [key, '']));
}

/**
 * Wiring of the auth module into the files shared by every project; every value is empty without it.
 * The variables are not ":?" in the compose files: compose reads them for every command, and backup.sh must keep working.
 */
function authValues(enabled: boolean): Record<string, string> {
  const variables = '\n      JWT_SECRET: ${JWT_SECRET:-}\n      AUTH_REGISTRATION: ${AUTH_REGISTRATION:-}';
  const wiring = {
    AUTH_COMPOSE_ENV: variables,
    ENV_AUTH: [
      '', '',
      '# Signs the access tokens; at least 32 bytes. This value is for this machine only: a server gets its own.',
      'JWT_SECRET=local-development-secret-not-for-production',
      '# "closed" refuses new accounts. Empty: anyone can create one.',
      'AUTH_REGISTRATION=',
    ].join('\n'),
    ENV_PROD_AUTH: [
      '',
      '# Signs the access tokens; at least 32 bytes. Make one with: openssl rand -hex 32',
      'JWT_SECRET=',
      '# "closed" refuses new accounts.',
      'AUTH_REGISTRATION=',
    ].join('\n'),
    DEPLOY_AUTH_CHECK: '\nrequire_jwt_secret',
    DEPLOY_AUTH_LIB: [
      // The placeholder stands right after the closing brace of the function before it.
      '', '',
      '# Signs the access tokens of the API. The message never shows a value.',
      'require_jwt_secret() {',
      '  local LC_ALL=C value hint="(make one with: openssl rand -hex 32); nothing was changed"',
      "  value=$(env_get JWT_SECRET | tr -d \"\\\"'\\r\")",
      '  [ -n "$value" ] || die "JWT_SECRET is not set in $PWD/.env; add the line JWT_SECRET=<secret> $hint"',
      '  [ "${#value}" -ge 32 ] || die "JWT_SECRET in .env must be at least 32 characters $hint"',
      '  [[ $value =~ ^[A-Za-z0-9._~+/=-]+$ ]] || die "JWT_SECRET in .env may only contain letters, digits and . _ ~ + / = - $hint"',
      '  [ "$value" != local-development-secret-not-for-production ] || die "JWT_SECRET in .env is the development value of .env.example $hint"',
      '}',
    ].join('\n'),
    CI_AUTH_ENV: '\n      JWT_SECRET: ci-only-secret-for-tests-0123456789',
    // The same for AWS, where Terraform makes the secret. Lists and blocks stay as "terraform fmt" writes them.
    DEPLOY_AWS_AUTH_CHECK: [
      '', '',
      '# Sign-in: a release would start without the key until "terraform apply" has put it into the task definition.',
      'aws ecs describe-task-definition --task-definition "$NAME_PREFIX-api" --query taskDefinition --output json \\',
      '  | jq -e \'[.containerDefinitions[].secrets // [] | .[].name] | index("JWT_SECRET")\' > /dev/null \\',
      '  || die "the api task definition has no JWT_SECRET: run terraform apply for this environment first (docs/runbook-deploy.md, \\"Sign-in\\"); nothing was changed"',
    ].join('\n'),
    TF_AUTH_SECRET_ARNS: ', [aws_secretsmanager_secret.jwt.arn]',
    TF_AUTH_API_SECRETS: '\n    [{ name = "JWT_SECRET", valueFrom = aws_secretsmanager_secret.jwt.arn }],',
    TF_AUTH_ENVIRONMENT: ', { name = "AUTH_REGISTRATION", value = var.auth_registration }',
    TF_AUTH_VARIABLES: ['variable "jwt_secret_version" {', '  type    = number', '  default = 1', '}', '', 'variable "auth_registration" {', '  type    = string', '  default = ""', '}', '', ''].join('\n'),
    TF_AUTH_MODULE_ARGS: '\n  jwt_secret_version      = var.jwt_secret_version\n  auth_registration       = var.auth_registration',
    TF_AUTH_TESTS: [
      'run "the_signing_key_stays_out_of_the_state" {',
      '  command = apply',
      '',
      '  assert {',
      '    condition     = aws_secretsmanager_secret_version.jwt.secret_string == null && contains(local.secret_arns, aws_secretsmanager_secret.jwt.arn)',
      '    error_message = "JWT_SECRET must reach Secrets Manager through a write-only attribute, and the tasks must be able to read it."',
      '  }',
      '  assert {',
      '    condition     = contains([for secret in local.api_secrets : secret.name], "JWT_SECRET")',
      '    error_message = "The api container needs JWT_SECRET: it does not start without it."',
      '  }',
      '  assert {',
      '    condition     = contains([for entry in jsondecode(aws_ecs_task_definition.api.container_definitions)[0].environment : entry.name], "AUTH_REGISTRATION")',
      '    error_message = "The api container needs AUTH_REGISTRATION, which closes new accounts."',
      '  }',
      '}',
      '',
      '',
    ].join('\n'),
  };
  return enabled ? wiring : Object.fromEntries(Object.keys(wiring).map((key) => [key, '']));
}

/** The ports of the browser tests: written out, or counted from the slot of the worktree once "add slots" ran. */
const e2ePorts = (slots: boolean): string =>
  slots
    ? '// Each worktree of "cc-ai-stack worktree" has its own slot, and so its own ports.\nconst SLOT = Number(process.env.CC_SLOT) || 0;\nconst WEB_PORT = 3100 + SLOT * 10;\nconst API_PORT = 3101 + SLOT * 10;'
    : 'const WEB_PORT = 3100;\nconst API_PORT = 3101;';

export function planScaffold(manifest: Manifest, { built }: { built: readonly string[] }): Plan {
  const { layout, backend, frontend, data, workflow } = manifest;
  // An untested framework still gets the other fields checked, against NestJS and Next.js.
  const api = BACKENDS[backend.framework] ?? BACKENDS.nestjs!;
  const web = WEBS[frontend.framework] ?? WEBS.nextjs!;
  const mobile = MOBILES[manifest.mobile];
  const webMobile = manifest.type === 'web-mobile';
  const target = TARGETS[manifest.infra.target];
  const shadcn = frontend.ui.includes('shadcn') ? web.shadcn : undefined;
  const forms = frontend.forms === web.forms.id ? web.forms.pack : undefined;
  const mobileForms = Boolean(mobile) && !['none', 'auto'].includes(frontend.forms);
  // Realtime comes on top of REST and has no pack: the REST part is still generated.
  const restApi = backend.api.includes('rest') && backend.api.every((id) => id === 'rest' || id === 'realtime');
  const required: [string, unknown, string[]][] = [
    ['type', manifest.type, ['fullstack', 'web-mobile']],
    ['layout.kind', layout.kind, ['monorepo']],
    ['layout.tool', layout.tool, ['turborepo']],
    ['layout.packageManager', layout.packageManager, ['pnpm']],
    ['language', manifest.language, [api.language]],
    ['backend.framework', backend.framework, Object.keys(BACKENDS)],
    ['backend.api', restApi ? 'rest' : backend.api.join(', '), ['rest']],
    ['frontend.framework', frontend.framework, Object.keys(WEBS)],
    ['mobile', manifest.mobile, webMobile ? Object.keys(MOBILES) : ['none', ...Object.keys(MOBILES)]],
    ['data.db', data.db, ['postgres']],
    ['data.orm', data.orm, [api.orm]],
    ['workflow.unit', workflow.unit, [api.unit]],
    ['workflow.e2e', workflow.e2e, ['playwright']],
    ['workflow.lint', workflow.lint, ['eslint-prettier']],
  ];
  // A target tied to one IaC tool has no tested pipeline for another one.
  if (target?.requiresIac) required.push(['infra.iac', manifest.infra.iac, [target.requiresIac]]);
  const unsupported = required
    .filter(([, value, allowed]) => !allowed.includes(String(value)))
    .map(([field, value, allowed]) => {
      const hint = field === 'mobile' && webMobile && value === 'none' ? ', or set type: fullstack' : '';
      return `${field} = ${String(value) || '(empty)'} (tested: ${allowed.join(', ')}${hint})`;
    });
  const auth = built.includes('auth') && hasAuthPacks(manifest);
  if (built.includes('auth') && !auth) {
    unsupported.push(`auth (part of this project) has no tested pack yet for mobile = ${manifest.mobile} with ${backend.framework} and ${frontend.framework} on infra.target = ${manifest.infra.target}`);
  }

  const storage = auth && built.includes('storage') && hasStoragePacks(manifest);
  if (built.includes('storage') && !storage) {
    unsupported.push(`storage (part of this project) has no tested pack for data.storage = ${data.storage} with ${backend.framework}, ${frontend.framework} and infra.target = ${manifest.infra.target}`);
  }

  const realtime = built.includes('realtime') && hasRealtimePacks(manifest);
  if (built.includes('realtime') && !realtime) {
    unsupported.push(`realtime (part of this project) has no tested pack for ${backend.framework} and ${frontend.framework}`);
  }

  // Only "add slots" asks for it.
  const slots = built.includes('slots');
  const github = workflow.git === 'github' && workflow.ci === 'github-actions';
  // The deploy pipeline is only tested for the targets of TARGETS; others keep the local compose file and the disabled deploy.yml.
  const sentry = manifest.infra.observability === 'sentry';
  const optional: [string, string[]][] = [
    ['auth', auth ? [] : [manifest.auth]],
    ['data.cache', [data.cache]],
    ['data.queue', [data.queue]],
    ['data.search', [data.search]],
    ['data.storage', storage ? [] : [data.storage]],
    ['backend.api', restApi ? backend.api.filter((id) => id !== 'rest' && !(id === 'realtime' && realtime)) : []],
    // Tailwind is part of every web pack.
    ['frontend.ui', frontend.ui.filter((id) => id !== 'tailwind' && !(id === 'shadcn' && shadcn))],
    ['frontend.state', frontend.state.filter((id) => id !== 'tanstack-query')],
    ['frontend.forms', forms ? [] : [frontend.forms]],
    ['aiFeatures', [manifest.aiFeatures]],
    ['infra.target (no deploy pipeline is generated)', target ? [] : [manifest.infra.target]],
    ['infra.iac', target?.requiresIac ? [] : [manifest.infra.iac]],
    ['infra.observability', sentry ? [] : [manifest.infra.observability]],
    ['workflow.ci', github ? [] : [workflow.ci]],
    ['workflow.loadTest', [workflow.loadTest]],
    ['workflow.commitHooks', [workflow.commitHooks]],
    ['workflow.dependencyBot', [workflow.dependencyBot]],
  ];
  const languages = hasLanguagePack(manifest.i18n);
  const later = optional.flatMap(([field, values]) => {
    const declared = values.filter((value) => value !== 'none');
    return declared.length ? [`${field}: ${declared.join(', ')}`] : [];
  });

  const pinned = versions();
  const versionNumbers = versionValues(pinned);
  const sentryWiring = sentryValues(sentry, web.sentry.dsnVariable);
  const cors = corsValues(Boolean(mobile));
  const npx = (app: Step['app'], { name, args, retries }: Generator): Step => ({
    app,
    ...(retries ? { retries } : {}),
    command: 'npx',
    args: ['-y', `${name}@${pinned[name]}`, ...args.map((arg) => (arg.endsWith('@') ? `${arg}${pinned[arg.slice(0, -1)]}` : arg))],
  });

  const release = github ? mobile?.release : undefined;
  const { AUTH_COMPOSE_ENV = '', ...authWiring } = authValues(auth);
  const { STORAGE_COMPOSE_ENV = '', ...storageWiring } = storageValues(storage, backend.framework);

  return {
    unsupported,
    later,
    built: [...(auth ? ['auth'] : []), ...(storage ? ['storage'] : []), ...(realtime ? ['realtime'] : []), ...(slots ? ['slots'] : [])],
    releaseCommand: release?.command,
    steps: [...api.generators.map((g) => npx('api', g)), npx('web', web.generator), ...(mobile ? [npx('mobile', mobile.generator)] : [])],
    postSteps: api.postSteps.map((step) => ({ app: 'api', ...step })),
    values: {
      // Backend values may themselves name a pinned version (uv, Java, Go).
      ...Object.fromEntries(
        Object.entries(api.values).map(([key, value]) => [key, value.replace(/__([A-Z][A-Z_]*_VERSION)__/g, (whole, name: string) => versionNumbers[name] ?? whole)]),
      ),
      ...versionNumbers,
      // The same commands as a Terraform list, for the ECS task definitions.
      API_COMMAND_HCL: hclList(api.values.API_COMMAND),
      MIGRATE_COMMAND_HCL: hclList(api.values.MIGRATE_COMMAND),
      WEB_PRETTIER_IGNORES: web.ignores?.prettier ?? '',
      WEB_DOCKER_IGNORES: web.ignores?.docker ?? '',
      TEST_RUNNER: api.testRunner,
      WEB_CONTAINER_PORT: web.port,
      SHADCN_CSS: shadcn?.css ?? '',
      SHADCN_RSC: String(shadcn?.rsc ?? false),
      ...sentryWiring,
      ENV_CORS: cors.ENV_CORS,
      API_COMPOSE_ENV: `${sentryWiring.API_COMPOSE_ENV ?? ''}${cors.API_COMPOSE_ENV}${AUTH_COMPOSE_ENV}${STORAGE_COMPOSE_ENV}`,
      // The production compose file has no development settings, so it takes the auth variables on their own.
      API_PROD_ENV: `${AUTH_COMPOSE_ENV}${STORAGE_COMPOSE_ENV}`,
      ...storageWiring,
      ...realtimeValues(realtime, web.realtime?.hook ?? ''),
      ...authWiring,
      ...(sentry ? api.sentry.values : {}),
      ...(auth ? api.auth!.values : {}),
      ...mobile?.values(manifest.name),
      ...(mobile
        ? {
            ...(sentry ? mobile.sentry.values : blank(mobile.sentry.values)),
            ...(languages ? mobile.i18n.values(manifest.i18n!.locales) : blank(mobile.i18n.values([]))),
            ...mobileJest(mobile, sentry, languages),
          }
        : {}),
      ...i18nValues(manifest, web),
      BROWSER_TEST_PORTS: e2ePorts(slots),
      ALLOW_BUILDS: `${web.allowBuilds ?? ''}${languages ? (web.i18n.allowBuilds ?? '') : ''}${sentry ? (mobile?.sentry.values.ALLOW_BUILDS ?? '') : ''}`,
    },
    // Order matters: later packs add to what earlier ones wrote.
    packs: [
      'monorepo-turbo',
      ...api.packs,
      ...(mobile ? [api.cors] : []),
      web.pack,
      'web-e2e',
      web.common,
      ...(mobile ? [mobile.pack] : []),
      // Replaces the plain components of the web app.
      ...(shadcn ? ['ui-shadcn'] : []),
      ...(forms ? [forms] : []),
      'infra-vps-compose',
      ...(sentry ? [api.sentry.pack, web.sentry.pack, ...(mobile ? [mobile.sentry.pack] : [])] : []),
      // After every pack that writes a page, so it can move them.
      ...(languages ? [web.i18n.pack] : []),
      ...(languages && mobile ? [mobile.i18n.pack] : []),
      // A way to choose only where there is a choice.
      ...(languages && mobile && manifest.i18n!.locales.length > 1 ? [mobile.i18n.switchPack] : []),
      // After the language packs too, for the same reason as auth.
      ...(mobileForms ? [mobile!.forms] : []),
      // After the language packs: it adds its texts to the messages of every language.
      ...(auth ? [api.auth!.pack, ...authPacks(web.auth!), ...(mobile ? authPacks(mobile.auth!) : [])] : []),
      // After the sign-in: the files belong to accounts.
      ...(storage ? [api.storage!, 'storage-web', web.storage!] : []),
      // After the sign-in: its variant replaces who may hold a stream.
      ...(realtime ? [api.realtime!.pack, ...(auth ? [api.realtime!.authPack] : []), 'realtime-web', web.realtime!.pack, ...(mobile ? [mobile.realtime] : [])] : []),
      ...(target?.packs ?? []),
      ...(storage && target?.packs.includes('deploy-vps-compose') ? ['storage-vps'] : []),
      // After the packs of the target, into the folders they made.
      ...(auth ? (target?.auth?.packs ?? []) : []),
      ...(github ? ['ci-github'] : []),
      ...(github ? (target?.githubPacks ?? []) : []),
      ...(release ? [release.pack] : []),
      ...(slots ? ['slots'] : []),
    ],
  };
}
