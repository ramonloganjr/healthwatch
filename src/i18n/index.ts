/**
 * Languages: English (default, unprefixed URLs) and Filipino (/fil/…).
 * Safe to import in client islands: no Node APIs, no data bundle.
 */
import { en, type Key } from './en';
import { fil } from './fil';

export type { Key };
export const LOCALES = ['en', 'fil'] as const;
export type Lang = (typeof LOCALES)[number];
export const DEFAULT_LANG: Lang = 'en';
/** BCP 47 tags for lang/hreflang. */
export const LANG_TAG: Record<Lang, string> = { en: 'en', fil: 'fil' };
/** Each language named in itself. */
export const LANG_NAME: Record<Lang, string> = { en: 'English', fil: 'Filipino' };
export const OG_LOCALE: Record<Lang, string> = { en: 'en_PH', fil: 'fil_PH' };
/** Intl locale for numbers and dates. Filipino readers use the same digit grouping. */
export const NUMBER_LOCALE: Record<Lang, string> = { en: 'en-PH', fil: 'fil-PH' };

const CATALOG: Record<Lang, Partial<Record<Key, string>>> = { en, fil };

export function asLang(l: string | undefined | null): Lang {
  return l === 'fil' ? 'fil' : 'en';
}

function fill(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

const strip = (s: string) => s.replace(/<[^>]+>/g, '');

/** Path in the given language: "/about/" → "/fil/about/". */
export function localizePath(path: string, lang: Lang): string {
  const neutral = splitLang(path).path;
  if (lang === DEFAULT_LANG) return neutral;
  return `/${lang}${neutral === '/' ? '/' : neutral}`;
}

/** "/fil/about/" → { lang: 'fil', path: '/about/' }. */
export function splitLang(path: string): { lang: Lang; path: string } {
  const m = /^\/(fil)(\/.*|$)/.exec(path);
  if (m) return { lang: 'fil', path: m[2] || '/' };
  return { lang: 'en', path: path || '/' };
}

export function getI18n(locale: string | undefined | null) {
  const lang = asLang(locale);
  const lookup = (key: Key): string => CATALOG[lang][key] ?? en[key];
  return {
    lang,
    /** Plain text (any markup in the string is removed). */
    t: (key: Key, vars?: Record<string, string | number>) => strip(fill(lookup(key), vars)),
    /** The string with its inline markup (<strong>, <a>), for set:html. Catalogue strings only. */
    html: (key: Key, vars?: Record<string, string | number>) => fill(lookup(key), vars),
    /** A site path in this language. */
    path: (p: string) => localizePath(p, lang),
    /** True if this key has a Filipino translation (or the page is English). */
    translated: (key: Key) => lang === 'en' || key in CATALOG[lang],
  };
}
