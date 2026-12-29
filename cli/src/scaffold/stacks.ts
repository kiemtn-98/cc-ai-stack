// The tested stack packs. Adding a stack means adding an entry here and its overlays; plan.ts holds no stack names.

/**
 * An official generator, run with npx at the version pinned in assets/stacks/versions.json.
 * An argument ending in "@" is pinned from that file too, e.g. a template package.
 */
/** `retries`: how often to run it again when it fails, for a generator that downloads its template. */
export type Generator = { name: string; args: string[]; retries?: number };

/** The part of one app in the auth module (self-jwt). */
export type AuthPart = {
  pack: string;
  /** What the apps of one kind have in common, applied before "pack": their messages are here. */
  shared?: string;
  /** What the app needs to have before the pack fits: a file, and what it has to mention. */
  foundation: [path: string, mention?: string][];
};

/** The migration of the auth module, when its tool orders migrations by a number or a chain. Prisma uses the time. */
export type Migration = { kind: 'flyway' | 'goose' | 'alembic'; directory: string; file: string };

export type BackendPack = {
  /** Added when "backend.api" has "realtime": the stream of changes, and who may hold one. */
  realtime?: { pack: string; authPack: string };
  /** Added when the project stores uploaded files; needs "auth", since every file has an owner. */
  storage?: string;
  /** Set when the backend has a tested auth pack. */
  auth?: AuthPart & {
    /** Signs that the project has its own authentication: packages, the folder, a filled place and the database models. */
    own: {
      manifest: string;
      dependencies: RegExp;
      directory: string;
      /** What the foundation keeps in "directory"; anything else there is the project's. */
      files: string[];
      /** A file of the foundation, and what it says for as long as nobody has filled it in. */
      empty?: [path: string, pattern: RegExp];
      models: { directory: string | string[]; extension: string; pattern: RegExp };
    };
    migration?: Migration;
    /** Runs the migrations of the project, for the steps left to the user. */
    migrate: string;
    /** Placeholders of the backend that only a project with auth fills. */
    values?: Record<string, string>;
  };
  language: string;
  orm: string;
  unit: string;
  generators: Generator[];
  /** Name of the test runner, for the commands recorded in CLAUDE.md. */
  testRunner: string;
  /** Run after the packs are applied, from the "apps" directory: they need files the packs wrote. */
  postSteps: { command: string; args: string[] }[];
  /** Applied in this order, each over what the earlier ones wrote. */
  packs: string[];
  /** Added with a mobile app: lets the Expo web build call the API from another origin in development. */
  cors: string;
  /** Added when the project reports errors to Sentry; "values" fills the placeholders that pack relies on. */
  sentry: { pack: string; values: Record<string, string> };
  /** Placeholders that shared packs leave to the backend. */
  values: {
    /** Command of the one-off "migrate" service in docker-compose.prod.yml, as a YAML list. */
    MIGRATE_COMMAND: string;
    /** Command of the "api" service in docker-compose.prod.yml, as a YAML list. */
    API_COMMAND: string;
    /** Extra lines of the root .prettierignore; each starts with a newline. */
    PRETTIER_IGNORES: string;
    /** Extra lines of the root .dockerignore; each starts with a newline. */
    DOCKER_IGNORES: string;
    /** Extra steps of the generated CI after the Node setup; each starts with a newline. */
    CI_BACKEND_SETUP: string;
    /** Memory of the api task on AWS, in MiB: a JVM needs more than the other runtimes. */
    API_MEMORY: string;
    /** Extra line of the api dependency file (pyproject.toml, pom.xml); filled by "sentry.values", empty otherwise. */
    API_SENTRY_DEPENDENCY: string;
    /** The same for the packages of the auth module, filled by "auth.values". */
    API_AUTH_DEPENDENCY?: string;
    /** What the tests of the errors import; with auth it also signs their requests in. */
    API_PROBE_IMPORTS?: string;
    API_SENTRY_IMPORTS?: string;
    /** The routes of sign-in in the hand written API description of Go, and in the test that compares the two. */
    API_OPENAPI_AUTH?: string;
    API_OPENAPI_AUTH_SCHEMAS?: string;
    API_SPEC_IMPORT?: string;
    API_SPEC_ROUTES?: string;
  };
};

export type WebPack = {
  /** The screen part of realtime, on top of "realtime-web", and how the list of items turns it on. */
  realtime?: { pack: string; hook: string };
  /** The screens of the file uploads, on top of "storage-web". */
  storage?: string;
  /** Set when the web app has a tested sign-in screen. */
  auth?: AuthPart;
  generator: Generator;
  pack: string;
  /** Items screen and its tests, shared by the frameworks of one UI library. */
  common: string;
  /** Set when shadcn/ui can be generated: the stylesheet it writes to, and whether components run on the server. */
  shadcn?: { css: string; rsc: boolean };
  /** The form library with a tested pack, which replaces the plain item form. */
  forms: { id: string; pack: string };
  sentry: {
    pack: string;
    /** Environment variable holding the DSN that is built into the web bundle. */
    dsnVariable: string;
  };
  /** Added when the app has another language than English; it replaces "src/i18n" and configuration, never a screen. */
  i18n: { pack: string; allowBuilds?: string };
  /** Port the web container listens on. */
  port: string;
  /** Extra "allowBuilds" lines of pnpm-workspace.yaml; each starts with a newline. */
  allowBuilds?: string;
  /** Extra lines of the root .prettierignore and .dockerignore for build output; each starts with a newline. */
  ignores?: { prettier: string; docker: string };
};

export type MobilePack = {
  /** Set when the app has a tested sign-in screen. */
  auth?: AuthPart;
  generator: Generator;
  pack: string;
  /** The stream of changes, read while the app is on screen. */
  realtime: string;
  /** The React Hook Form pack of the items screen, with the same schema as the web app. */
  forms: string;
  /** Added when the project runs its CI on GitHub Actions: builds for the stores, started by hand. */
  release: { pack: string; command: string };
  /** Added when the project reports errors to Sentry; "values" fills the placeholders of the mobile pack, empty otherwise. */
  sentry: { pack: string; values: Record<string, string> };
  /** Added when the app has another language than English; it replaces "src/i18n" and configuration, never a screen. */
  i18n: {
    pack: string;
    /** Added on top when there is more than one language: the button that chooses it. */
    switchPack: string;
    /** Packages shipped as ES modules, which Jest has to compile. */
    esModules: string[];
    /** Fills the placeholders of the mobile pack, empty otherwise. */
    values: (locales: string[]) => Record<string, string>;
  };
  /** Placeholders the mobile overlays need; they depend on the project name. */
  values: (name: string) => Record<string, string>;
};

// A Java keyword cannot be a segment of an Android package name.
const JAVA_KEYWORDS = new Set(
  ('abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import ' +
    'instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while').split(' '),
);

/** Usable as a segment of an iOS bundle id and an Android package, and as a URL scheme. */
export function appIdentifier(name: string): string {
  const letters = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return /^[a-z]/.test(letters) && !JAVA_KEYWORDS.has(letters) ? letters : `app${letters}`;
}

// openapi.yaml of the Go API is written by hand, so the routes of sign-in have to be added to it.
const AUTH_OPENAPI = "\n  /api/auth/register:\n    post:\n      summary: Create an account and sign in\n      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              $ref: '#/components/schemas/Credentials'\n      responses:\n        '201':\n          description: The account, with the session cookies\n        '400':\n          description: The email or the password is not accepted\n        '403':\n          description: Creating accounts is turned off\n        '409':\n          description: The email already has an account\n  /api/auth/login:\n    post:\n      summary: Sign in\n      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              $ref: '#/components/schemas/Credentials'\n      responses:\n        '200':\n          description: The account, with the session cookies\n        '401':\n          description: Wrong email or password\n        '429':\n          description: Too many attempts\n  /api/auth/refresh:\n    post:\n      summary: Exchange the refresh token for new tokens\n      responses:\n        '204':\n          description: New session cookies\n        '401':\n          description: Sign in again\n  /api/auth/logout:\n    post:\n      summary: End the session\n      responses:\n        '204':\n          description: The session is over\n  /api/auth/me:\n    get:\n      summary: Who is signed in\n      responses:\n        '200':\n          description: The account\n        '401':\n          description: Nobody is";

export const BACKENDS: Record<string, BackendPack> = {
  nestjs: {
    storage: 'storage-nestjs',
    realtime: { pack: 'realtime-nestjs', authPack: 'realtime-auth-nestjs' },
    language: 'typescript',
    orm: 'prisma',
    unit: 'jest',
    generators: [
      {
        name: '@nestjs/cli',
        args: [
          'new', 'api', '--type', 'cjs', '--package-manager', 'pnpm', '--skip-install', '--skip-git',
          '--skip-skills', '--no-observe', '--no-interactive',
        ],
      },
    ],
    testRunner: 'Jest',
    postSteps: [],
    packs: ['ts-nestjs', 'pg-prisma'],
    auth: {
      pack: 'auth-nestjs',
      foundation: [
        ['apps/api/src/auth/auth.module.ts'],
        ['apps/api/src/app.module.ts', 'AuthModule'],
        ['apps/api/src/prisma/prisma.module.ts'],
        ['apps/api/prisma.config.ts', "schema: 'prisma'"],
      ],
      own: {
        manifest: 'apps/api/package.json',
        dependencies: /"(@nestjs\/(jwt|passport)|passport[a-z-]*|jsonwebtoken|express-jwt|express-session|jose|bcrypt|bcryptjs|argon2|@node-rs\/argon2|better-auth)"\s*:/,
        directory: 'apps/api/src/auth',
        files: ['auth.module.ts'],
        // Under "src/auth", so a file here that was filled in is found by its name and its content.
        empty: ['apps/api/src/auth/auth.module.ts', /@Module\(\{\}\)/],
        models: { directory: 'apps/api/prisma', extension: '.prisma', pattern: /^model\s+(User|RefreshToken)\s*\{/m },
      },
      migrate: 'pnpm --filter api db:deploy',
    },
    cors: 'cors-nestjs',
    sentry: { pack: 'sentry-nestjs', values: {} },
    values: {
      API_MEMORY: '512',
      MIGRATE_COMMAND: "['node_modules/.bin/prisma', 'migrate', 'deploy']",
      API_COMMAND: "['node', 'dist/main']",
      PRETTIER_IGNORES: '',
      DOCKER_IGNORES: '',
      CI_BACKEND_SETUP: '',
      API_SENTRY_DEPENDENCY: '',
    },
  },
  fastapi: {
    storage: 'storage-fastapi',
    realtime: { pack: 'realtime-fastapi', authPack: 'realtime-auth-fastapi' },
    language: 'python',
    orm: 'sqlalchemy',
    unit: 'pytest',
    // There is no official generator: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'pytest',
    postSteps: [{ command: 'uv', args: ['lock', '--directory', 'api'] }],
    packs: ['py-fastapi', 'pg-sqlalchemy'],
    auth: {
      pack: 'auth-fastapi',
      migration: { kind: 'alembic', directory: 'apps/api/migrations/versions', file: 'auth_sign_in.py' },
      foundation: [
        ['apps/api/src/app/auth_setup.py'],
        ['apps/api/src/app/main.py', 'auth_setup'],
      ],
      own: {
        manifest: 'apps/api/pyproject.toml',
        dependencies: /["'](pyjwt|python-jose|authlib|fastapi-users|fastapi-login|fastapi-jwt-auth|passlib|bcrypt|argon2-cffi|pwdlib|itsdangerous)\b/i,
        directory: 'apps/api/src/app/auth',
        files: [],
        empty: ['apps/api/src/app/auth_setup.py', /return \[\]/],
        // A table of the same name, as a model anywhere in the application or in a migration.
        models: { directory: ['apps/api/src/app', 'apps/api/migrations/versions'], extension: '.py', pattern: /(__tablename__\s*=|create_table\()\s*["'](users?|refresh_tokens)["']/ },
      },
      migrate: 'pnpm --filter api db:deploy',
      values: { API_AUTH_DEPENDENCY: '\n  "argon2-cffi==25.1.0",\n  "pyjwt==2.15.1",' },
    },
    cors: 'cors-fastapi',
    sentry: { pack: 'sentry-fastapi', values: { API_SENTRY_DEPENDENCY: '\n  "sentry-sdk[fastapi]==3.0.2",' } },
    values: {
      API_SENTRY_DEPENDENCY: '',
      API_AUTH_DEPENDENCY: '',
      API_MEMORY: '512',
      MIGRATE_COMMAND: "['alembic', 'upgrade', 'head']",
      API_COMMAND: "['python', 'src/serve.py']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/.venv\n**/__pycache__\n**/.mypy_cache\n**/.ruff_cache\n**/.pytest_cache',
      CI_BACKEND_SETUP: [
        '',
        // setup-uv publishes no major tag, so the release is pinned by commit.
        '      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2',
        '        with:',
        "          version: '__UV_VERSION__'",
        '          enable-cache: true',
      ].join('\n'),
    },
  },
  'spring-boot': {
    storage: 'storage-spring',
    realtime: { pack: 'realtime-spring', authPack: 'realtime-auth-spring' },
    language: 'java',
    orm: 'hibernate',
    unit: 'junit',
    // There is no official generator that can be pinned: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'JUnit',
    // Maven has no lockfile to create.
    postSteps: [],
    packs: ['java-spring', 'pg-jpa-flyway'],
    auth: {
      pack: 'auth-spring',
      migration: { kind: 'flyway', directory: 'apps/api/src/main/resources/db/migration', file: 'V2__auth.sql' },
      // Spring finds the classes of the pack on its own, as long as they are under the package of the application.
      foundation: [['apps/api/src/main/java/com/example/api/Application.java', '@SpringBootApplication']],
      own: {
        manifest: 'apps/api/pom.xml',
        dependencies: /<artifactId>(spring-boot-starter-security|spring-security-[\w-]+|spring-boot-starter-oauth2-[\w-]+|jjwt[\w-]*|java-jwt|jbcrypt)<\/artifactId>/,
        directory: 'apps/api/src/main/java/com/example/api/security',
        files: [],
        models: { directory: 'apps/api/src/main/resources/db/migration', extension: '.sql', pattern: /CREATE TABLE\s+(IF NOT EXISTS\s+)?"?(users|refresh_tokens)\b/i },
      },
      migrate: 'pnpm --filter api db:deploy',
      values: { API_PROBE_IMPORTS: '{ErrorsAndLogsTest.Probe.class, com.example.api.security.SignedIn.class}', API_SENTRY_IMPORTS: '{SentryReportingTest.Fake.class, com.example.api.security.SignedIn.class}', API_AUTH_DEPENDENCY: '\n    <dependency>\n      <groupId>org.springframework.boot</groupId>\n      <artifactId>spring-boot-starter-security</artifactId>\n    </dependency>\n    <dependency>\n      <groupId>org.springframework.security</groupId>\n      <artifactId>spring-security-oauth2-jose</artifactId>\n    </dependency>\n    <dependency>\n      <groupId>org.bouncycastle</groupId>\n      <artifactId>bcprov-jdk18on</artifactId>\n      <version>1.87</version>\n    </dependency>' },
    },
    cors: 'cors-spring',
    sentry: { pack: 'sentry-spring', values: { API_SENTRY_DEPENDENCY: '\n    <dependency>\n      <groupId>io.sentry</groupId>\n      <artifactId>sentry-spring-boot-4</artifactId>\n      <version>8.68.0</version>\n    </dependency>' } },
    values: {
      API_SENTRY_DEPENDENCY: '',
      API_AUTH_DEPENDENCY: '',
      API_PROBE_IMPORTS: 'ErrorsAndLogsTest.Probe.class',
      API_SENTRY_IMPORTS: 'SentryReportingTest.Fake.class',
      // The JVM and the Service Connect proxy do not fit 512 MiB.
      API_MEMORY: '1024',
      // Flyway runs as its own step (profile "migrate"), never when the application starts.
      MIGRATE_COMMAND: "['java', '-jar', 'app.jar', '--spring.profiles.active=migrate']",
      API_COMMAND: "['java', '-jar', 'app.jar']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/target',
      CI_BACKEND_SETUP: [
        '',
        '      - uses: actions/setup-java@v6',
        '        with:',
        '          distribution: temurin',
        "          java-version: '__JAVA_VERSION__'",
        '          cache: maven',
      ].join('\n'),
    },
  },
  gin: {
    storage: 'storage-gin',
    realtime: { pack: 'realtime-gin', authPack: 'realtime-auth-gin' },
    language: 'go',
    orm: 'gorm',
    unit: 'go-test',
    // There is no official generator: the overlays write every file of apps/api.
    generators: [],
    testRunner: 'go test',
    // Writes go.sum, and the entries of the Sentry packages when they were added.
    postSteps: [{ command: 'go', args: ['-C', 'api', 'mod', 'tidy'] }],
    packs: ['go-gin', 'pg-gorm-goose'],
    auth: {
      pack: 'auth-gin',
      migration: { kind: 'goose', directory: 'apps/api/migrations', file: '00002_auth.sql' },
      foundation: [
        ['apps/api/internal/app/auth.go'],
        ['apps/api/internal/app/app.go', 'protect(cfg, database, o.Getenv'],
        ['apps/api/internal/app/sign_in_test.go'],
      ],
      own: {
        manifest: 'apps/api/go.mod',
        dependencies: /(golang-jwt\/jwt|dgrijalva\/jwt-go|lestrrat-go\/jwx|appleboy\/gin-jwt|gin-contrib\/sessions|gorilla\/sessions|go-chi\/jwtauth)/,
        directory: 'apps/api/internal/auth',
        files: [],
        empty: ['apps/api/internal/app/auth.go', /return routes, nil\r?\n/],
        models: { directory: 'apps/api/migrations', extension: '.sql', pattern: /CREATE TABLE\s+(IF NOT EXISTS\s+)?"?(users|refresh_tokens)\b/i },
      },
      migrate: 'pnpm --filter api db:deploy',
      values: { API_AUTH_DEPENDENCY: '\n\tgithub.com/golang-jwt/jwt/v5 v5.4.0\n\tgolang.org/x/crypto v0.62.0', API_OPENAPI_AUTH: AUTH_OPENAPI, API_OPENAPI_AUTH_SCHEMAS: "\n    Credentials:\n      type: object\n      required: [email, password]\n      properties:\n        email:\n          type: string\n          format: email\n        password:\n          type: string\n          minLength: 8\n          maxLength: 128", API_SPEC_IMPORT: '"api/internal/auth"\n\t', API_SPEC_ROUTES: ', auth.NewService(nil, auth.Settings{}, nil).Routes' },
    },
    cors: 'cors-gin',
    sentry: {
      pack: 'sentry-gin',
      values: { API_SENTRY_DEPENDENCY: '\n\tgithub.com/getsentry/sentry-go v0.50.1\n\tgithub.com/getsentry/sentry-go/gin v0.50.1' },
    },
    values: {
      API_SENTRY_DEPENDENCY: '',
      API_AUTH_DEPENDENCY: '',
      API_OPENAPI_AUTH: '',
      API_OPENAPI_AUTH_SCHEMAS: '',
      API_SPEC_IMPORT: '',
      API_SPEC_ROUTES: '',
      API_MEMORY: '512',
      // goose runs as its own step ("api migrate"), never when the server starts.
      MIGRATE_COMMAND: "['/app/api', 'migrate']",
      API_COMMAND: "['/app/api', 'serve']",
      PRETTIER_IGNORES: '\napps/api',
      DOCKER_IGNORES: '\n**/bin\n**/coverage.out\n**/coverage.filtered.out',
      CI_BACKEND_SETUP: [
        '',
        '      - uses: actions/setup-go@v6',
        '        with:',
        '          go-version-file: apps/api/go.mod',
        '          cache-dependency-path: apps/api/go.sum',
      ].join('\n'),
    },
  },
};

const REACT_AUTH: AuthPart = {
  pack: 'auth-web-react',
  shared: 'auth-web',
  foundation: [
    ['apps/web/src/auth/gate.tsx'],
    ['apps/web/src/auth/session.ts'],
    ['apps/web/src/lib/api.ts', 'renewSession'],
    ['apps/web/src/components/app-shell.tsx', 'AuthGate'],
    ['apps/web/e2e/fixtures.ts'],
  ],
};

const VUE_AUTH: AuthPart = {
  pack: 'auth-web-vue',
  shared: 'auth-web',
  foundation: [
    ['apps/web/src/auth/AuthGate.vue'],
    ['apps/web/src/auth/session.ts'],
    ['apps/web/src/lib/api.ts', 'renewSession'],
    ['apps/web/src/components/AppShell.vue', 'AuthGate'],
    ['apps/web/e2e/fixtures.ts'],
  ],
};

export const WEBS: Record<string, WebPack> = {
  nextjs: {
    storage: 'storage-web-react',
    realtime: { pack: 'realtime-web-react', hook: '\n  useLiveItems();' },
    generator: {
      name: 'create-next-app',
      args: [
        'web', '--ts', '--tailwind', '--eslint', '--app', '--src-dir', '--import-alias', '@/*',
        '--use-pnpm', '--skip-install', '--disable-git', '--no-agents-md', '--yes',
      ],
    },
    pack: 'ts-nextjs',
    common: 'web-common',
    auth: REACT_AUTH,
    forms: { id: 'react-hook-form', pack: 'forms-react' },
    shadcn: { css: 'src/app/globals.css', rsc: true },
    i18n: { pack: 'i18n-nextjs', allowBuilds: "\n  # Ships prebuilt binaries.\n  '@swc/core': false" },
    sentry: { pack: 'sentry-nextjs', dsnVariable: 'NEXT_PUBLIC_SENTRY_DSN' },
    port: '3000',
  },
  'react-vite': {
    storage: 'storage-web-react',
    realtime: { pack: 'realtime-web-react', hook: '\n  useLiveItems();' },
    generator: { name: 'create-vite', args: ['web', '--template', 'react-ts', '--eslint', '--no-immediate', '--no-interactive'] },
    pack: 'ts-react-vite',
    common: 'web-common',
    auth: REACT_AUTH,
    forms: { id: 'react-hook-form', pack: 'forms-react' },
    shadcn: { css: 'src/index.css', rsc: false },
    i18n: { pack: 'i18n-react-vite' },
    sentry: { pack: 'sentry-react-vite', dsnVariable: 'VITE_SENTRY_DSN' },
    port: '80',
  },
  'vue-vite': {
    storage: 'storage-web-vue',
    realtime: { pack: 'realtime-web-vue', hook: '\nuseLiveItems(queryClient);' },
    // Without a router and a store; the pack drops the extra linter and the dev tools.
    generator: { name: 'create-vue', args: ['web', '--ts', '--eslint', '--vitest', '--bare'] },
    pack: 'ts-vue-vite',
    common: 'web-common-vue',
    auth: VUE_AUTH,
    forms: { id: 'tanstack-form', pack: 'forms-vue' },
    i18n: { pack: 'i18n-vue-vite' },
    sentry: { pack: 'sentry-vue', dsnVariable: 'VITE_SENTRY_DSN' },
    port: '80',
    // It only switches between Vue 2 and 3, and Vue 3 is what it ships with.
    allowBuilds: "\n  # Only needed for Vue 2.\n  vue-demi: false",
  },
  nuxt: {
    storage: 'storage-web-vue',
    realtime: { pack: 'realtime-web-vue', hook: '\nuseLiveItems(queryClient);' },
    // No extra modules: the pack adds what the tests and the lint need.
    generator: {
      name: 'create-nuxt',
      // Its template comes from raw.githubusercontent.com, which answers 503 now and then.
      retries: 2,
      args: ['web', '--template', 'minimal', '--packageManager', 'pnpm', '--no-install', '--no-gitInit', '--no-shell', '-M', ''],
    },
    pack: 'ts-nuxt',
    common: 'web-common-vue',
    auth: VUE_AUTH,
    forms: { id: 'tanstack-form', pack: 'forms-vue' },
    i18n: { pack: 'i18n-nuxt' },
    sentry: { pack: 'sentry-nuxt', dsnVariable: 'NUXT_PUBLIC_SENTRY_DSN' },
    port: '3000',
    allowBuilds: "\n  # Only needed for Vue 2.\n  vue-demi: false\n  # Ships prebuilt binaries.\n  esbuild: false",
    ignores: { prettier: '\n.nuxt\n.output', docker: '\n**/.nuxt\n**/.output' },
  },
};

export const MOBILES: Record<string, MobilePack> = {
  expo: {
    // The template is the official default one (Expo Router), pinned like the generator.
    generator: { name: 'create-expo-app', args: ['mobile', '--template', 'expo-template-default@', '--no-install', '--no-agents-md', '--yes'] },
    pack: 'ts-expo',
    realtime: 'realtime-expo',
    // Replaces the plain item form when the project has a form library, whichever the web app uses.
    forms: 'forms-expo',
    auth: {
      pack: 'auth-expo',
      foundation: [
        ['apps/mobile/src/auth/gate.tsx'],
        ['apps/mobile/src/auth/session.ts'],
        ['apps/mobile/src/items/api.ts', '../lib/api'],
        ['apps/mobile/src/lib/api.ts', 'authFetch'],
        ['apps/mobile/src/app/_layout.tsx', 'AuthGate'],
        // What the sign-in screen is drawn with; an app of an older version has none of it.
        ['apps/mobile/src/theme.ts'],
        ...['alert', 'button', 'field', 'screen', 'spinner', 'text'].map((name): [string] => [`apps/mobile/src/components/ui/${name}.tsx`]),
      ],
    },
    sentry: {
      pack: 'sentry-expo',
      values: {
        // Source maps are not uploaded, so the binary of the Sentry CLI is not needed.
        ALLOW_BUILDS: "\n  # Source maps are not uploaded.\n  '@sentry/cli': false",
        MOBILE_ENV_SENTRY: '\n# Error reporting (Sentry). Empty disables it.\nEXPO_PUBLIC_SENTRY_DSN=\n',
        MOBILE_README_SENTRY: [
          '',
          '',
          '## Error reporting (Sentry)',
          '',
          'Set `EXPO_PUBLIC_SENTRY_DSN` in `.env` for development and in the `env` of a profile in `eas.json` for EAS builds. Without it nothing is sent. It is built into the app, so changing it needs a new build.',
          '',
          'Source maps are not uploaded: stack traces of a release build stay minified. Native crashes are only captured in a development or EAS build, not in Expo Go.',
        ].join('\n'),
      },
    },
    i18n: {
      pack: 'i18n-expo',
      switchPack: 'i18n-expo-switch',
      esModules: ['use-intl', 'intl-messageformat', '@formatjs/', '@schummar/', '@eloqnt/'],
      values: (locales) => ({
        // The languages a user can choose for this app alone, in the settings of the operating system.
        MOBILE_LANGUAGES_PLUGIN: `,\n      ["expo-localization", { "supportedLocales": ${JSON.stringify(locales).replaceAll(',', ', ')} }]`,
        MOBILE_README_LANGUAGES: [
          '',
          '',
          '## Languages',
          '',
          'The app speaks the language of the device when it has it, and the default one otherwise. Texts are in `src/i18n/messages`; a key has to be in every language.' +
            (locales.length > 1 ? ' The button in the header lets a user choose the language of this app, and the choice is kept. They can also set it in the settings of the device (iOS, and Android 13 or later); that list comes from `supportedLocales` in `app.json`, which only works in a build, not in Expo Go.' : ''),
          '',
          'Format dates and numbers for the language in use, and check plural messages on a real device: the engine of the app (Hermes) differs from the one of the tests.',
        ].join('\n'),
      }),
    },
    release: { pack: 'eas-github', command: 'mobile build `gh workflow run mobile-release.yml -f profile=preview` (store builds: `profile=production`; submitting is manual)' },
    values: (name) => ({
      APP_ID: `com.example.${appIdentifier(name)}`,
      APP_SCHEME: appIdentifier(name),
      // Kept to letters, digits and "-", as in a URL.
      APP_SLUG: name.replace(/[._]/g, '-'),
    }),
  },
};

/** What a deploy target adds to the project. A target missing from TARGETS has no tested pipeline. */
export type DeployTarget = {
  /** Set when the target passes the secrets of the auth module to the API; "packs" adds what that takes. */
  auth?: { packs: string[] };
  /** Set when the target works with one infrastructure-as-code tool only: any other value is unsupported. */
  requiresIac?: string;
  /** Applied after the local compose pack, in this order. */
  packs: string[];
  /** Added when the project runs its CI on GitHub Actions: the deploy workflow and its script. */
  githubPacks: string[];
  /** Files of this target that are written once per environment, from stacks/<pack>/env. */
  envPack?: string;
};

export const TARGETS: Record<string, DeployTarget> = {
  'vps-compose': { auth: { packs: [] }, packs: ['deploy-vps-compose'], githubPacks: ['deploy-github-vps'] },
  'aws-ecs': { auth: { packs: ['auth-aws-terraform'] }, requiresIac: 'terraform', packs: ['infra-aws-terraform'], githubPacks: ['deploy-github-aws'], envPack: 'infra-aws-terraform' },
};
