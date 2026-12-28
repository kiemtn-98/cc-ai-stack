// Phase 6j: where a project keeps its files (cases FS-01 to FS-06).
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { confirmDetection } from '../../src/commands/adopt';
import { formatReport, runDoctor, type Runner } from '../../src/commands/doctor';
import { parseManifest, type Manifest } from '../../src/manifest/schema';
import { detect } from '../../src/detect/detect';
import { memoryRepo } from '../../src/detect/repo';
import { choices, defaultValue, type Answers } from '../../src/questions/engine';
import { askQuestions, BACK, type Request } from '../../src/questions/flow';
import { projectFiles } from '../../src/render/project';
import { planFor, validManifest } from './helpers';

const manifest = (storage: string, target = 'vps-compose'): Manifest => {
  const input = validManifest();
  input.data.storage = storage;
  input.infra.target = target;
  const result = parseManifest(input);
  if (!result.ok) throw new Error(result.errors.join());
  return result.manifest;
};

const storage = QUESTIONS.find((q) => q.field === 'data.storage')!;
const offered = (target: string) =>
  choices(storage, { 'backend.framework': 'nestjs', 'infra.target': target } as Answers).map((c) => c.id);

const runner: Runner = async (command) => ({ ok: true, output: `${command} 99.0.0` });
const doctor = (value: Manifest) => runDoctor({ runner, manifest: value, nodeVersion: '24.0.0' });

describe('file storage', () => {
  it.each(['local-volume', 'seaweedfs', 'minio'])('[FS-01][FS-02] accepts %s and names it in CLAUDE.md', (id) => {
    const claude = projectFiles(manifest(id)).find((f) => f.path === 'CLAUDE.md')!.content;
    expect(claude).toContain(id);
  });

  it('[FS-03] offers the server disk and SeaweedFS, not MinIO, and still defaults to none', () => {
    expect(offered('vps-compose')).toEqual(['local-volume', 's3', 'r2', 'gcs', 'seaweedfs', 'auto', 'none', 'other']);
    expect(defaultValue(storage, { 'backend.framework': 'nestjs' })).toBe('none');
  });

  it.each([
    ['vps-compose', true], ['coolify', true], ['dokploy', true], ['auto', true], ['other', true],
    ['aws-ecs', false], ['vercel', false], ['cloudflare', false], ['none', false],
  ])('[FS-03] offers the server disk on %s: %s', (target, expected) => {
    expect(offered(target).includes('local-volume')).toBe(expected);
  });

  it('[FS-04] keeps a detected MinIO that has to be confirmed', async () => {
    const asked: Request[] = [];
    const detection = {
      manifest: manifest('minio'),
      fields: { 'data.storage': { confidence: 'low', evidence: [] } },
    } as unknown as Parameters<typeof confirmDetection>[1];
    const confirmed = await confirmDetection(
      { ask: async (r) => (asked.push(r), r.initial) },
      detection,
      'en',
    );
    const request = asked.find((r) => r.field === 'data.storage')!;
    expect(request.initial).toBe('minio');
    expect(request.choices!.map((c) => c.id)).toContain('minio');
    expect(confirmed.data.storage).toBe('minio');
  });

  const adopted = (dependencies: Record<string, string>) =>
    detect(memoryRepo({ 'package.json': JSON.stringify({ dependencies: { express: '5', ...dependencies } }) }), {
      name: 'demo',
      lang: 'en',
    });

  it('[FS-04] detects a project that uses the minio package', () => {
    expect(adopted({ minio: '8' }).manifest.data.storage).toBe('minio');
  });

  it('[FS-04] still offers MinIO when the project also has another S3 client', async () => {
    const asked: Request[] = [];
    await confirmDetection({ ask: async (r) => (asked.push(r), r.initial) }, adopted({ minio: '8', '@aws-sdk/client-s3': '3' }), 'en');
    expect(asked.find((r) => r.field === 'data.storage')!.choices!.map((c) => c.id)).toContain('minio');
  });

  it('[FS-04] still offers the detected MinIO after picking another store and going back', async () => {
    const seen: string[][] = [];
    await askQuestions(
      {
        ask: async (r) => {
          if (r.field === 'data.storage') {
            seen.push(r.choices!.map((c) => c.id));
            return seen.length === 1 ? 's3' : r.initial;
          }
          return r.field === 'auth' && seen.length === 1 ? BACK : r.initial;
        },
      },
      { name: 'demo', lang: 'en' },
      { initial: { 'data.storage': 'minio' } },
    );
    expect(seen).toHaveLength(2);
    expect(seen[1]).toContain('minio');
  });

  it('[FS-02] keeps a MinIO manifest working with doctor', async () => {
    expect((await doctor(manifest('minio'))).ok).toBe(true);
  });

  it.each(['aws-ecs', 'vercel', 'cloudflare'])(
    '[FS-05] warns, without failing, about the server disk on %s',
    async (target) => {
      const report = await doctor(manifest('local-volume', target));
      const check = report.checks.find((c) => c.name === 'storage')!;
      expect(report.ok).toBe(true);
      expect(check).toMatchObject({ ok: false, required: false });
      expect(formatReport(report, 'en')).toMatch(new RegExp(`! storage +warning: .*local-volume.*${target}`));
      expect(formatReport(report, 'vi')).toMatch(new RegExp(`! storage +cảnh báo: .*local-volume.*${target}`));
    },
  );

  it.each([
    ['local-volume', 'vps-compose'], ['local-volume', 'coolify'], ['local-volume', 'auto'],
    ['local-volume', 'other'], ['local-volume', 'none'], ['s3', 'aws-ecs'],
  ])('[FS-05] says nothing about %s on %s', async (value, target) => {
    const input = validManifest();
    input.data.storage = value;
    input.infra.target = target;
    input.notes = { ...input.notes, 'infra.target': 'own hardware' };
    const parsed = parseManifest(input);
    if (!parsed.ok) throw new Error(parsed.errors.join());
    expect((await doctor(parsed.manifest)).checks.map((c) => c.name)).not.toContain('storage');
  });

  it('[FS-06] reports the server disk as not generated and keeps the rest of the plan', () => {
    // Without sign-in the files have no owner, so no pack is applied.
    const plan = planFor({ ...manifest('local-volume'), auth: 'none' });
    expect(plan.unsupported).toEqual([]);
    expect(plan.later).toContain('data.storage: local-volume');
  });
});
