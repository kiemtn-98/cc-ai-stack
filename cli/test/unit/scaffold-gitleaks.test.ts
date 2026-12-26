// The CI of a generated project scans for secrets, and managed.json holds a hash next to names such as "auth" or "api".
import { describe, expect, it } from 'vitest';
import { loadPreset } from '../../src/presets';
import { ownershipOf } from '../../src/update/ownership';
import { has, project, read } from './update-helpers';

const patterns = (config: string, key: 'paths' | 'regexes') =>
  [...config.matchAll(new RegExp(`^${key} = \\['''(.*)'''\\]$`, 'gm'))].map((match) => new RegExp(match[1]!));

const rules = (config: string) => [...config.matchAll(/^id = "(.+)"$/gm)].map((match) => match[1]);

describe('the secret scan of a generated project', () => {
  it('passes over the hashes the tool recorded, and nothing else', async () => {
    const root = await project();
    const config = read(root, '.gitleaks.toml');
    expect(config).toContain('useDefault = true');
    // Only the rule that takes a hash for a key, and only where both the path and the line match.
    expect(rules(config)).toEqual(['generic-api-key']);
    expect(config.match(/^condition = "AND"$/gm)).toHaveLength(1);
    const [path] = patterns(config, 'paths');
    const [line] = patterns(config, 'regexes');
    expect(path!.test('.claude-stack/managed.json')).toBe(true);
    expect(path!.test('apps/api/src/managed.json')).toBe(false);
    const hashes = read(root, '.claude-stack/managed.json').split('\n').filter((text) => /[0-9a-f]{64}/.test(text));
    expect(hashes.length).toBeGreaterThan(10);
    for (const text of hashes) expect(text).toMatch(line!);
    expect(`  "api_key": "${'Zq8vT2mK9p'.repeat(4)}"`).not.toMatch(line!);
  });

  it('also lets the hashes of the Sentry files through, in a project that has them', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    manifest.infra.observability = 'sentry';
    const config = read(await project({ manifest }), '.gitleaks.toml');
    expect(rules(config)).toEqual(['generic-api-key', 'sentry-access-token']);
    expect(config.match(/^condition = "AND"$/gm)).toHaveLength(2);
    expect(patterns(config, 'paths').map(String)).toEqual(Array(2).fill(String(patterns(config, 'paths')[0])));
    expect(patterns(config, 'regexes')).toHaveLength(2);
  });

  it('is kept up to date by "update"', () => {
    expect(ownershipOf('.gitleaks.toml')).toBe('tracked');
  });

  it('is not written for a project without that CI', async () => {
    const manifest = loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
    manifest.workflow.ci = 'none';
    expect(has(await project({ manifest }), '.gitleaks.toml')).toBe(false);
  });
});
