import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execa } from 'execa';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { add } from '../../src/commands/add';
import { update } from '../../src/commands/update';
import { assetUrl } from '../../src/assets-dir';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { modulesToBuild, planScaffold } from '../../src/scaffold/plan';
import type { Generate } from '../../src/scaffold/run';
import { renderManaged } from '../../src/update/render';
import { slotScript } from '../../src/worktree/scripts';
import { tempDir } from './helpers';
import { commit, git, gitEnv, managedOf, project, read, write } from './update-helpers';

const preset = (name = 'nest-next-pg', change: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};

/** The dev scripts the real generators write; the fake one of the matrix writes none. */
const generate: Generate = async (step, cwd) => {
  const app = join(cwd, step.app);
  mkdirSync(app, { recursive: true });
  const dev: Record<string, string> = { web: step.args.some((arg) => arg.startsWith('create-next-app')) ? 'next dev' : 'vite', api: 'nest start --watch' };
  // A post step, such as "uv lock", runs in an app the packs have already written.
  if (existsSync(join(app, 'package.json'))) return;
  if (step.app === 'mobile') dev.mobile = 'expo start';
  writeFileSync(join(app, 'package.json'), `${JSON.stringify({ name: step.app, scripts: dev[step.app] ? { dev: dev[step.app] } : {} }, null, 2)}\n`);
};

const run = (root: string) => add({ dir: root, lang: 'en', yes: true, module: 'slots' }, generate);
const scriptOf = (root: string, app: string) => (JSON.parse(read(root, `apps/${app}/package.json`)) as { scripts: { dev: string } }).scripts.dev;
const PLAYWRIGHT = 'apps/web/playwright.config.ts';

let output: string[];

beforeEach(() => {
  output = [];
  vi.spyOn(console, 'log').mockImplementation((line: string) => void output.push(String(line)));
  for (const [key, value] of Object.entries(gitEnv)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('slot support', () => {
  it('[C-WT-07] is not part of a new scaffold, whose ports stay written out', () => {
    const manifest = preset();
    expect(modulesToBuild(manifest)).not.toContain('slots');
    const files = renderManaged(manifest, { code: true, built: [] });
    expect(String(files.find((f) => f.path === PLAYWRIGHT)!.content)).toContain('const WEB_PORT = 3100;\nconst API_PORT = 3101;\n');
    expect(files.map((f) => f.path)).not.toContain('scripts/slot.mjs');
    expect(planScaffold(manifest, { built: ['slots'] }).built).toEqual(['slots']);
  });

  it.each([
    ['nest-next-pg', 'next dev'],
    ['nest-react-pg', 'vite'],
    ['nest-vue-pg', 'vite'],
    ['nest-nuxt-pg', 'nuxt dev'],
    ['spring-next-pg', 'next dev'],
    ['gin-next-pg', 'next dev'],
    ['fastapi-next-pg', 'next dev'],
    ['nest-next-expo-pg', 'next dev'],
  ])('[C-WT-08] add slots gives %s its script and the ports of the browser tests', async (name, web) => {
    const root = await project({ manifest: preset(name), generate });

    expect(await run(root)).toBe(0);

    expect(scriptOf(root, 'web')).toBe(`node ../../scripts/slot.mjs ${web}`);
    expect(read(root, PLAYWRIGHT)).toContain('const WEB_PORT = 3100 + SLOT * 10;');
    expect(read(root, 'scripts/slot.mjs')).toContain('CC_SLOT');
    expect(managedOf(root).modules).toEqual(['auth', 'slots']);
    if (name.startsWith('fastapi')) expect(scriptOf(root, 'api')).toMatch(/^node \.\.\/\.\.\/scripts\/slot\.mjs uv run uvicorn /);
    else if (name.startsWith('nest')) expect(scriptOf(root, 'api')).toBe('nest start --watch');
    if (name.includes('expo')) expect(scriptOf(root, 'mobile')).toBe('node ../../scripts/slot.mjs expo start');
    expect(git(root, 'branch', '--show-current').trim()).toBe('chore/cc-ai-stack-add-slots');
  });

  it('[C-WT-08] keeps what the user changed in the Playwright config and in the dev script', async () => {
    const root = await project({ generate });
    write(root, PLAYWRIGHT, `${read(root, PLAYWRIGHT)}// mine\n`);
    write(root, 'apps/web/package.json', JSON.stringify({ scripts: { dev: 'next dev --turbopack' } }));
    commit(root);

    expect(await run(root)).toBe(0);

    expect(read(root, PLAYWRIGHT)).toContain('// mine');
    expect(read(root, PLAYWRIGHT)).toContain('SLOT * 10');
    expect(scriptOf(root, 'web')).toBe('node ../../scripts/slot.mjs next dev --turbopack');
  });

  it('[C-WT-08] leaves a dev script it does not know and says what to do', async () => {
    const root = await project({ generate });
    write(root, 'apps/web/package.json', JSON.stringify({ scripts: { dev: 'FOO=1 my-server' } }));
    commit(root);

    expect(await run(root)).toBe(0);

    expect(scriptOf(root, 'web')).toBe('FOO=1 my-server');
    expect(output.join('\n')).toContain('apps/web/package.json');
  });

  it('[C-WT-07] survives "update", "add auth" and "add mobile"', async () => {
    const manifest = preset('nest-next-pg', (m) => {
      m.auth = 'none';
    });
    const root = await project({ manifest, generate });
    await run(root);
    commit(root);

    expect(await update({ dir: root, lang: 'en', yes: true })).toBe(0);
    for (const [module, id] of [['auth', 'self-jwt'], ['mobile', 'expo']] as const) {
      expect(await add({ dir: root, lang: 'en', yes: true, module, id, noBranch: true }, generate)).toBe(0);
      commit(root);
    }

    expect(read(root, PLAYWRIGHT)).toContain('SLOT * 10');
    expect(scriptOf(root, 'web')).toBe('node ../../scripts/slot.mjs next dev');
    expect(scriptOf(root, 'mobile')).toBe('node ../../scripts/slot.mjs expo start');
    expect(managedOf(root).modules).toEqual(['slots', 'auth']);
  });

  it('[C-WT-08] is added once', async () => {
    const root = await project({ generate });
    await run(root);
    commit(root);
    output = [];
    expect(await run(root)).toBe(0);
    expect(output.join('\n')).toContain('already');
  });

  it('[C-WT-08] rewrites a script once only', () => {
    expect(slotScript(slotScript('vite')!)).toBe('node ../../scripts/slot.mjs vite');
    expect(slotScript('vitest')).toBeUndefined();
  });
});

describe('scripts/slot.mjs', () => {
  let root: string;

  /** A fake of the dev server, which prints what it was started with. */
  const fake = `#!/usr/bin/env node
console.log(JSON.stringify({ args: process.argv.slice(2), PORT: process.env.PORT ?? null, API_URL: process.env.API_URL ?? null,
  METRO: process.env.RCT_METRO_PORT ?? null, EXPO_API: process.env.EXPO_PUBLIC_API_URL ?? null }));
process.exit(Number(process.env.FAKE_EXIT ?? 0));
`;

  beforeEach(() => {
    root = mkdtempSync(join(tempDir(), 'slot-'));
    mkdirSync(join(root, 'scripts'));
    cpSync(new URL('stacks/slots/overlay/scripts/slot.mjs', assetUrl('')), join(root, 'scripts/slot.mjs'));
    mkdirSync(join(root, 'bin'));
    for (const name of ['next', 'nuxt', 'vite', 'expo', 'uv']) {
      writeFileSync(join(root, 'bin', name), fake);
      chmodSync(join(root, 'bin', name), 0o755);
    }
    for (const app of ['web', 'api', 'mobile']) mkdirSync(join(root, 'apps', app), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const env = (text: string) => writeFileSync(join(root, '.env'), text);
  const SLOT_2 = 'CC_SLOT=2\nAPI_PORT=3021\nWEB_PORT=3020\nMETRO_PORT=8101\n';

  const start = async (app: string, args: string[], extra: Record<string, string> = {}): Promise<Record<string, unknown>> => {
    const base = { PATH: `${join(root, 'bin')}:${process.env.PATH}` };
    const result = await execa(process.execPath, [join(root, 'scripts/slot.mjs'), ...args], {
      cwd: join(root, 'apps', app), env: { ...base, ...extra }, extendEnv: false, reject: false,
    });
    return { code: result.exitCode, ...(JSON.parse(String(result.stdout)) as Record<string, unknown>) };
  };

  it.each(['', 'CC_SLOT=0\nWEB_PORT=4000\n'])('[C-WT-07] changes nothing in slot 0 (%j)', async (text) => {
    env(text);
    expect(await start('web', ['vite'])).toEqual({ code: 0, args: [], PORT: null, API_URL: null, METRO: null, EXPO_API: null });
  });

  it('[C-WT-07] works without a .env', async () => {
    expect((await start('web', ['next', 'dev'])).args).toEqual(['dev']);
  });

  it('[C-WT-09] gives the web app the port of the slot and the API of the same slot', async () => {
    env(SLOT_2);
    expect(await start('web', ['next', 'dev'])).toMatchObject({ args: ['dev'], PORT: '3020', API_URL: 'http://localhost:3021' });
    expect((await start('web', ['vite'])).args).toEqual(['--port', '3020']);
  });

  it('[C-WT-09] keeps the port and the API the browser tests chose', async () => {
    env(SLOT_2);
    const result = await start('web', ['vite', '--port', '3120'], { API_URL: 'http://localhost:3121', PORT: '3021' });
    expect(result).toMatchObject({ args: ['--port', '3120'], API_URL: 'http://localhost:3121' });
  });

  it('[C-WT-09] moves the port written in the FastAPI script', async () => {
    env(SLOT_2);
    const result = await start('api', ['uv', 'run', 'uvicorn', 'app.main:app', '--port', '3001']);
    expect(result).toMatchObject({ args: ['run', 'uvicorn', 'app.main:app', '--port', '3021'], PORT: '3021' });
  });

  it('[C-WT-09] starts Metro on its port, pointed at the API of the slot', async () => {
    env(SLOT_2);
    expect(await start('mobile', ['expo', 'start'])).toMatchObject({
      args: ['start', '--port', '8101'], METRO: '8101', EXPO_API: 'http://localhost:3021',
    });
  });

  it('[C-WT-09] keeps the API address the app has for a phone', async () => {
    env(SLOT_2);
    writeFileSync(join(root, 'apps/mobile/.env'), 'EXPO_PUBLIC_API_URL=http://192.168.1.5:3021\n');
    expect((await start('mobile', ['expo', 'start'])).EXPO_API).toBeNull();
  });

  it('[C-WT-09] fails as the server fails', async () => {
    expect((await start('web', ['vite'], { FAKE_EXIT: '3' })).code).toBe(3);
  });
});
