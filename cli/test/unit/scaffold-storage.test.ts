import { describe, expect, it } from 'vitest';
import { applyTemplates } from '../../src/scaffold/templates';
import { modulesToBuild, planScaffold } from '../../src/scaffold/plan';
import type { Manifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { listFiles } from '../../src/scaffold/overlay';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from './helpers';

const preset = (name = 'nest-react-pg', change: (m: Manifest) => void = () => {}) => {
  const manifest = loadPreset(name, { name: 'demo', lang: 'en' }) as Manifest;
  change(manifest);
  return manifest;
};
const local = (name?: string, change: (m: Manifest) => void = () => {}) =>
  preset(name, (m) => {
    m.data.storage = 'local-volume';
    change(m);
  });
const planOf = (manifest: Manifest) => planScaffold(manifest, { built: modulesToBuild(manifest) });

function templates(manifest: Manifest) {
  const root = tempDir();
  applyTemplates(root, manifest, planOf(manifest));
  return { files: listFiles(root), read: (path: string) => readFileSync(join(root, path), 'utf8') };
}

describe('the storage module', () => {
  it.each(['nest-next-pg', 'nest-react-pg', 'nest-vue-pg', 'nest-nuxt-pg'])('is built for %s with local-volume, after the sign-in', (name) => {
    const plan = planOf(local(name));
    expect(plan.built).toEqual(['auth', 'storage']);
    expect(plan.packs.indexOf('storage-nestjs')).toBeGreaterThan(plan.packs.indexOf('auth-nestjs'));
    expect(plan.packs).toEqual(expect.arrayContaining(['storage-web', name.match(/vue|nuxt/) ? 'storage-web-vue' : 'storage-web-react']));
    expect(plan.later.join()).not.toContain('data.storage');
  });

  it('is built for FastAPI, after its sign-in', () => {
    const plan = planOf(local('fastapi-next-pg'));
    expect(plan.built).toEqual(['auth', 'storage']);
    expect(plan.packs.indexOf('storage-fastapi')).toBeGreaterThan(plan.packs.indexOf('auth-fastapi'));
  });

  it('is built for Spring Boot, with its migration and the user of its image', () => {
    const manifest = local('spring-next-pg');
    const plan = planOf(manifest);
    expect(plan.built).toEqual(['auth', 'storage']);
    expect(plan.packs.indexOf('storage-spring')).toBeGreaterThan(plan.packs.indexOf('auth-spring'));
    const { files, read } = templates(manifest);
    expect(files).toContain('apps/api/src/main/resources/db/migration/V3__files.sql');
    expect(read('apps/api/Dockerfile')).toContain('mkdir -p /data/files && chown app /data/files');
    expect(templates(preset('spring-next-pg')).read('apps/api/Dockerfile')).not.toContain('/data/files');
  });

  it('documents the file routes of Gin, which a test of the project compares with its routes', () => {
    const { read } = templates(local('gin-next-pg'));
    expect(read('apps/api/openapi/openapi.yaml')).toContain('  /api/files/{id}/content:');
    expect(read('apps/api/main_test.go')).toContain('files.Routes(nil)');
    expect(templates(preset('gin-next-pg')).read('apps/api/openapi/openapi.yaml')).not.toContain('/api/files');
  });

  it('gives the folder of the volume to the user of the image', () => {
    expect(templates(local('fastapi-next-pg')).read('apps/api/Dockerfile')).toContain('mkdir -p /data/files && chown app /data/files');
  });

  it.each([
    ['nest-react-pg', 'node dist/storage/clean'],
    ['fastapi-next-pg', 'python -m app.storage.clean'],
    ['gin-next-pg', '/app/api clean-files'],
    ['spring-next-pg', 'java -jar app.jar --spring.profiles.active=clean-files'],
  ])('names the clean-up command of %s in the runbook', (name, command) => {
    expect(templates(local(name)).read('docs/runbook-deploy.md')).toContain(`exec api ${command} --dry-run`);
  });

  it.each([
    ['no sign-in', local('nest-react-pg', (m) => void (m.auth = 'none'))],
    ['a target whose disk does not last', local('nest-react-pg', (m) => { m.infra.target = 'aws-ecs'; m.infra.iac = 'terraform'; })],
    ['another storage', preset('nest-react-pg', (m) => void (m.data.storage = 's3'))],
  ])('is not built with %s, and says so', (_, manifest) => {
    const plan = planOf(manifest);
    expect(plan.built).not.toContain('storage');
    expect(plan.later.join()).toContain('data.storage');
  });

  // A template with a comment alone fails the lint of every project without uploads.
  it.each(['nest-vue-pg', 'nest-nuxt-pg'])('keeps an element in the empty panel of %s', (name) => {
    expect(templates(preset(name)).read('apps/web/src/files/FilesPanel.vue')).toMatch(/<template>[^]*<slot \/>[^]*<\/template>/);
  });

  it('[ST-14] leaves no trace in a project without storage', () => {
    const { files, read } = templates(preset());
    expect(files.filter((path) => /\/(files|storage)\//.test(path))).toEqual(
      expect.arrayContaining(['apps/api/src/storage/storage.module.ts', 'apps/web/src/files/files-panel.tsx']),
    );
    expect(files.filter((path) => path.includes('files.controller'))).toEqual([]);
    for (const path of ['docker-compose.yml', 'docker-compose.prod.yml', '.env.example', 'apps/api/Dockerfile', '.gitignore', '.dockerignore']) {
      expect(read(path), path).not.toMatch(/FILES_|files-data|data\/files/);
    }
    expect(read('apps/web/nginx.conf')).not.toMatch(/client_max_body_size|__/);
    expect(read('docs/runbook-deploy.md')).not.toContain('files-data');
  });

  it('mounts the volume, passes the variables and keeps the files out of git and the image', () => {
    const { read } = templates(local());
    for (const path of ['docker-compose.yml', 'docker-compose.prod.yml']) {
      expect(read(path), path).toContain("volumes: ['files-data:/data/files']");
      expect(read(path), path).toContain('FILES_DIR: /data/files');
      expect(read(path), path).toMatch(/\nvolumes:\n {2}db-data:\n {2}files-data:/);
    }
    expect(read('apps/api/Dockerfile')).toContain('mkdir -p /data/files && chown node:node /data/files');
    expect(read('.env.example')).toContain('FILES_MAX_BYTES=');
    expect(read('.gitignore')).toContain('apps/api/data/');
    expect(read('.dockerignore')).toContain('**/data/files');
    expect(read('apps/web/nginx.conf')).toContain('client_max_body_size 0;');
    expect(read('docs/runbook-deploy.md')).toContain('node dist/storage/clean');
  });

  it('is reported when a project has it and the manifest no longer allows it', () => {
    const plan = planScaffold(preset(), { built: ['auth', 'storage'] });
    expect(plan.unsupported.join()).toContain('storage (part of this project)');
  });
});
