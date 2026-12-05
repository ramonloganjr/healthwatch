import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { fil } from '../src/i18n/fil';
import { getI18n, localizePath, splitLang } from '../src/i18n';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

describe('i18n', () => {
  it('Filipino keys exist in English, are not empty and keep placeholders and markup', () => {
    for (const [k, v] of Object.entries(fil)) {
      expect(k in en, `unknown key ${k}`).toBe(true);
      expect(v!.trim().length, k).toBeGreaterThan(0);
      expect(placeholders(v!), k).toEqual(placeholders(en[k as keyof typeof en]));
      expect((v!.match(/<strong>/g) ?? []).length, k).toBe((en[k as keyof typeof en].match(/<strong>/g) ?? []).length);
    }
  });
  it('translates the navigation and the disclaimer', () => {
    const missing = Object.keys(en).filter(k => /^(nav\.|gate\.)/.test(k) && !(k in fil));
    expect(missing).toEqual([]);
  });
  it('builds language paths both ways', () => {
    expect(localizePath('/regions/ncr/', 'fil')).toBe('/fil/regions/ncr/');
    expect(localizePath('/regions/ncr/', 'en')).toBe('/regions/ncr/');
    expect(splitLang('/fil/regions/ncr/')).toEqual({ lang: 'fil', path: '/regions/ncr/' });
  });
  it('falls back to English for untranslated keys', () => {
    const { t } = getI18n('fil');
    const untranslated = (Object.keys(en) as (keyof typeof en)[]).find(k => !(k in fil) && !/\{/.test(en[k]));
    if (untranslated) expect(t(untranslated)).toBe(en[untranslated]);
  });
});
