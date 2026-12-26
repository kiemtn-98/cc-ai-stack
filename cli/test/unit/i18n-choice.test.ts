// The languages of the app: how they are asked for and what the manifest accepts.
import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../../src/catalog/catalog';
import { parseManifest } from '../../src/manifest/schema';
import { loadPreset } from '../../src/presets';
import { back, buildManifest, defaults, isVisible, validateAnswer, type Answers } from '../../src/questions/engine';

const manifest = () => loadPreset('nest-next-pg', { name: 'demo', lang: 'en' });
const question = (field: string) => QUESTIONS.find((q) => q.field === field)!;

describe('[I18N-01] a manifest without languages', () => {
  it('is read as before, and none is written when none is chosen', () => {
    expect(parseManifest(manifest()).ok).toBe(true);
    expect(manifest()).not.toHaveProperty('i18n');
    expect(buildManifest(defaults({ name: 'demo' }))).not.toHaveProperty('i18n');
  });
});

describe('[I18N-02] what the manifest refuses', () => {
  it.each([
    [{ locales: ['vi', 'vi'], defaultLocale: 'vi' }],
    [{ locales: ['en'], defaultLocale: 'vi' }],
    [{ locales: ['fr'], defaultLocale: 'fr' }],
    [{ locales: [], defaultLocale: 'en' }],
    [{ locales: ['en'] }],
  ])('%j', (i18n) => {
    expect(parseManifest({ ...manifest(), i18n }).ok).toBe(false);
  });

  it('accepts one language, or both', () => {
    expect(parseManifest({ ...manifest(), i18n: { locales: ['vi'], defaultLocale: 'vi' } }).ok).toBe(true);
    expect(parseManifest({ ...manifest(), i18n: { locales: ['vi', 'en'], defaultLocale: 'en' } }).ok).toBe(true);
  });
});

describe('[I18N-03] the two questions', () => {
  const visible = (field: string, answers: Answers) => isVisible(question(field), answers);

  it('are not asked of an API without screens', () => {
    expect(visible('i18n.locales', { 'frontend.framework': 'none', mobile: 'none' })).toBe(false);
    expect(visible('i18n.locales', { 'frontend.framework': 'nextjs', mobile: 'none' })).toBe(true);
    expect(visible('i18n.locales', { 'frontend.framework': 'none', mobile: 'expo' })).toBe(true);
  });

  it('ask for the default language only with two', () => {
    expect(visible('i18n.defaultLocale', { 'i18n.locales': [] })).toBe(false);
    expect(visible('i18n.defaultLocale', { 'i18n.locales': ['vi'] })).toBe(false);
    expect(visible('i18n.defaultLocale', { 'i18n.locales': ['vi', 'en'] })).toBe(true);
    expect(visible('i18n.defaultLocale', { 'i18n.locales': ['en', 'vi'] })).toBe(true);
  });

  it('accept no language at all', () => {
    expect(validateAnswer(question('i18n.locales'), [])).toBeNull();
  });

  it('write the only language as the default one', () => {
    const answers = defaults({ name: 'demo', 'i18n.locales': ['vi'] });
    expect(buildManifest(answers).i18n).toEqual({ locales: ['vi'], defaultLocale: 'vi' });
  });

  it('follow a choice that was changed after going back', () => {
    const answers = defaults({ name: 'demo', 'i18n.locales': ['vi', 'en'], 'i18n.defaultLocale': 'en' });
    expect(buildManifest(answers).i18n).toEqual({ locales: ['vi', 'en'], defaultLocale: 'en' });
    const state = back({ history: ['i18n.locales', 'i18n.defaultLocale'], answers, notes: {} });
    state.answers['i18n.locales'] = ['vi'];
    expect(buildManifest(defaults(back(state).answers)).i18n).toBeUndefined();
    // The answer of the second question stays behind when the first one no longer asks for it.
    expect(buildManifest(defaults({ ...answers, 'i18n.locales': ['vi'] })).i18n).toEqual({ locales: ['vi'], defaultLocale: 'vi' });
  });

  it('are named apart from the two other language questions', () => {
    for (const lang of ['en', 'vi'] as const) {
      const labels = ['language', 'ai.lang', 'i18n.locales', 'i18n.defaultLocale'].map((field) => question(field).label[lang]);
      expect(new Set(labels).size).toBe(4);
    }
  });
});
