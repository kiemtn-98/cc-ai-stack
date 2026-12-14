import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const rulesDir = fileURLToPath(new URL('../../assets/agent-rules/', import.meta.url));
const skillsDir = fileURLToPath(new URL('../../../plugins/cc/skills/', import.meta.url));

interface Rule {
  id: string;
  source: string;
  en: string;
  vi: string;
}
interface Entry {
  sources: string[];
  rules: Rule[];
}
const manifest = JSON.parse(readFileSync(join(rulesDir, 'rules.json'), 'utf8')) as { files: Record<string, Entry> };
const names = Object.keys(manifest.files);

const read = (path: string) => readFileSync(path, 'utf8');
const sourceText = (entry: Entry) => entry.sources.map((s) => read(join(skillsDir, s))).join('\n');
const agentText = (lang: 'en' | 'vi', name: string) => read(join(rulesDir, lang, `${name}.md`));
/** Ids of the rules whose pattern is missing from `text`. */
const missing = (rules: Rule[], field: 'source' | 'en' | 'vi', text: string) =>
  rules.filter((r) => !new RegExp(r[field], 'i').test(text)).map((r) => r.id);

describe('agent-rules files', () => {
  it('[C-AG-08] have the same file set in en and vi, matching the manifest', () => {
    const list = (lang: string) => readdirSync(join(rulesDir, lang)).sort();
    expect(list('en')).toEqual(names.map((n) => `${n}.md`).sort());
    expect(list('vi')).toEqual(list('en'));
  });

  it('lists the same files in index.json, with a description in both languages', () => {
    const { files } = JSON.parse(readFileSync(join(rulesDir, 'index.json'), 'utf8')) as { files: Record<string, { en: string; vi: string }> };
    expect(Object.keys(files).sort()).toEqual([...names].sort());
    for (const { en, vi } of Object.values(files)) {
      expect(en.length).toBeGreaterThan(20);
      expect(vi.length).toBeGreaterThan(20);
    }
  });

  it.each(names)('[C-AG-08] %s: vi and en have the same structure', (name) => {
    const shape = (text: string) => ({
      headings: text.split('\n').filter((l) => /^#{1,3} /.test(l)).map((l) => l.match(/^#+/)![0]),
      fences: (text.match(/^```/gm) ?? []).length,
      tableRows: (text.match(/^\|/gm) ?? []).length,
      files: [...new Set(text.match(/`[\w-]+\.md`/g) ?? [])].sort(),
    });
    expect(shape(agentText('vi', name))).toEqual(shape(agentText('en', name)));
  });

  it.each(names)('%s: stays short and free of Claude Code only mechanisms', (name) => {
    for (const lang of ['en', 'vi'] as const) {
      const text = agentText(lang, name);
      expect(text.trimEnd().split('\n').length, `${lang}/${name}.md`).toBeLessThanOrEqual(40);
      expect(text).not.toMatch(/\/clear|\/model|\/cc:|\bcc:dev-|subagent|Skill tool|\bsonnet\b|\bopus\b/i);
    }
  });

  it.each(names)('every referenced rule file of %s exists', (name) => {
    for (const lang of ['en', 'vi'] as const) {
      for (const ref of (agentText(lang, name).match(/`([\w-]+\.md)`/g) ?? []).filter((r) => r !== '`CLAUDE.md`')) {
        expect(names, `${lang}/${name}.md → ${ref}`).toContain(ref.slice(1, -4));
      }
    }
  });
});

describe('[C-AG-07] mandatory rules exist in both the skill and the agent rules', () => {
  it.each(names)('%s', (name) => {
    const entry = manifest.files[name]!;
    expect(entry.rules.length).toBeGreaterThan(0);
    expect(missing(entry.rules, 'source', sourceText(entry)), 'skill').toEqual([]);
    expect(missing(entry.rules, 'en', agentText('en', name)), 'en').toEqual([]);
    expect(missing(entry.rules, 'vi', agentText('vi', name)), 'vi').toEqual([]);
  });

  it('fails when a rule is removed from one side', () => {
    const entry = manifest.files['implement']!;
    const rule = entry.rules.find((r) => r.id === 'no-mocking-subject')!;
    const strip = (text: string, field: 'source' | 'en' | 'vi') => text.replace(new RegExp(rule[field], 'gi'), '');
    expect(missing(entry.rules, 'source', strip(sourceText(entry), 'source'))).toEqual(['no-mocking-subject']);
    expect(missing(entry.rules, 'en', strip(agentText('en', 'implement'), 'en'))).toEqual(['no-mocking-subject']);
    expect(missing(entry.rules, 'vi', strip(agentText('vi', 'implement'), 'vi'))).toEqual(['no-mocking-subject']);
  });
});
