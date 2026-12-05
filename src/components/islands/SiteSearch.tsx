/**
 * Site search: a button in the header opens a Liquid Glass dialog with a
 * combobox. The index (/search-index.json, built with the site) loads on
 * first open, so it costs nothing until used. Keyboard: "/" or Ctrl/⌘+K
 * opens it, arrows choose, Enter opens, Escape closes. Results never leave
 * the browser: there is no server-side search and nothing is logged.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { getI18n, localizePath, type Key, type Lang } from '../../i18n';
import { NAV } from '../../lib/nav';

type Kind = 'page' | 'indicator' | 'condition' | 'region' | 'dataset';
interface Item {
  k: Kind;
  t: string;
  h: string;
  d: string;
  x: string;
}

const KIND_WEIGHT: Record<Kind, number> = { page: 40, condition: 30, region: 25, indicator: 20, dataset: 5 };
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.\s-]/g, ' ');

function score(item: Item, tokens: string[]): number {
  const title = norm(item.t);
  const hay = `${title} ${norm(item.x)} ${norm(item.d)}`;
  let s = KIND_WEIGHT[item.k];
  for (const tok of tokens) {
    if (!hay.includes(tok)) return -1;
    if (title.startsWith(tok)) s += 30;
    else if (new RegExp(`\\b${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(title)) s += 20;
    else if (title.includes(tok)) s += 10;
  }
  if (title === tokens.join(' ')) s += 50;
  return s - title.length / 20;
}

let cache: Promise<Item[]> | null = null;
const loadIndex = () => (cache ??= fetch('/search-index.json').then(r => (r.ok ? r.json() : [])).catch(() => ((cache = null), [])));

export default function SiteSearch({ lang }: { lang: Lang }) {
  const { t } = getI18n(lang);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [index, setIndex] = useState<Item[] | null>(null);
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const helpId = useId();

  const pages = useMemo<Item[]>(() => NAV.flatMap(g => g.items.map(i => ({ k: 'page' as const, t: t(i.key), h: i.href, d: t(g.key), x: '' }))), [lang]);

  const show = useCallback(() => {
    setOpen(true);
    loadIndex().then(setIndex);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        if (document.documentElement.getAttribute('data-gate') !== 'granted') return;
        e.preventDefault();
        show();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [show]);

  const results = useMemo(() => {
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    if (!tokens.length) return pages.slice(0, 8);
    const all = [...pages, ...(index ?? [])];
    return all
      .map(item => ({ item, s: score(item, tokens) }))
      .filter(r => r.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 12)
      .map(r => r.item);
  }, [q, index, pages]);

  useEffect(() => setActive(0), [q]);

  const go = (item: Item | undefined) => {
    if (item) location.assign(localizePath(item.h, lang));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(a => Math.min(results.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(a => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(results[active]);
    }
  };

  useEffect(() => {
    document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, listId]);

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="inline-flex h-10 items-center gap-2 border border-rule bg-surface/70 px-3.5 text-[14px] font-medium text-ink-3 transition-colors hover:border-navy hover:text-navy max-sm:w-10 max-sm:justify-center max-sm:px-0"
        aria-haspopup="dialog"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="max-sm:sr-only">{t('search.open')}</span>
        <kbd className="ml-3 border border-rule px-1.5 font-mono text-[12px] text-ink-3 max-lg:hidden" aria-hidden="true">
          /
        </kbd>
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        onClick={e => e.target === dialog.current && setOpen(false)}
        aria-label={t('search.label')}
        className="hw-popover mx-auto mt-[10vh] w-[min(40rem,calc(100vw-1.5rem))] overflow-hidden p-0 text-ink backdrop:bg-[rgb(8_20_48/0.4)] backdrop:backdrop-blur-sm max-sm:mt-3"
      >
        {open && (
          <div className="flex max-h-[min(70vh,36rem)] flex-col font-sans">
            <div className="flex items-center gap-3 border-b border-rule px-5 focus-within:border-navy focus-within:shadow-[inset_0_-1px_0_var(--hw-navy)]">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" aria-hidden="true" className="shrink-0 text-ink-3">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                ref={input}
                type="search"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-activedescendant={results.length ? `${listId}-${active}` : undefined}
                aria-autocomplete="list"
                aria-describedby={helpId}
                aria-label={t('search.label')}
                placeholder={t('search.placeholder')}
                value={q}
                onChange={e => setQ(e.target.value)}
                onKeyDown={onKeyDown}
                autoComplete="off"
                spellCheck={false}
                className="h-14 min-w-0 flex-1 border-0 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
              />
              <button type="button" onClick={() => setOpen(false)} className="hw-btn hw-btn-sm font-mono">
                <span aria-hidden="true">Esc</span>
                <span className="visually-hidden">{t('search.close')}</span>
              </button>
            </div>
            <p id={helpId} className="visually-hidden">
              {t('search.help')}
            </p>
            <ul id={listId} role="listbox" aria-label={t('search.label')} className="m-0 flex-1 list-none overflow-y-auto p-2">
              {results.map((r, i) => (
                <li
                  key={`${r.k}:${r.h}`}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={() => go(r)}
                  className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${i === active ? 'bg-navy-tint' : ''}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] font-semibold ${i === active ? 'text-navy' : 'text-ink'}`}>{r.t}</span>
                    {r.d && <span className="block truncate text-[13px] text-ink-3">{r.d}</span>}
                  </span>
                  <span className="hw-badge shrink-0 border-rule text-ink-3">{t(`search.kind.${r.k}` as Key)}</span>
                </li>
              ))}
              {q && results.length === 0 && <li className="px-3 py-6 text-center text-[15px] text-ink-3">{index ? t('search.noResults') : t('common.loading')}</li>}
            </ul>
            <p className="visually-hidden" aria-live="polite">
              {q ? t('search.results', { n: results.length }) : ''}
            </p>
          </div>
        )}
      </dialog>
    </>
  );
}
