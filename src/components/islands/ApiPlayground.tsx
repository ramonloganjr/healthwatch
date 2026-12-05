/**
 * Try the REST API from the browser: choose an endpoint, fill in its
 * parameters, see the exact URL and a curl command, and send the request.
 * The response is shown as returned, with status, timing and the rate-limit
 * and cache headers.
 */
import { useMemo, useState } from 'react';
import type { Lang } from '../../i18n';
import type { EndpointSpec } from '../../lib/api-spec';
import { SelectField } from '../charts/core';

const MAX_CHARS = 40_000;

export default function ApiPlayground({ lang, endpoints, base, origin }: { lang: Lang; endpoints: EndpointSpec[]; base: string; origin: string }) {
  const fil = lang === 'fil';
  const [id, setId] = useState(endpoints.find(e => e.id === 'statistics')?.id ?? endpoints[0]!.id);
  const ep = endpoints.find(e => e.id === id)!;
  const initialValues = (e: EndpointSpec) => {
    const q = new URL(e.example, 'http://x').searchParams;
    const v: Record<string, string> = {};
    for (const p of e.params) {
      if (p.in === 'path') v[p.name] = String(p.example ?? '');
      else if (q.has(p.name)) v[p.name] = q.get(p.name)!;
    }
    return v;
  };
  const [values, setValues] = useState<Record<string, string>>(() => initialValues(ep));
  const [res, setRes] = useState<{ status: number; ms: number; headers: [string, string][]; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const url = useMemo(() => {
    let p = ep.path;
    for (const x of ep.params.filter(x => x.in === 'path')) p = p.replace(`{${x.name}}`, encodeURIComponent(values[x.name] ?? ''));
    const q = new URLSearchParams();
    for (const x of ep.params.filter(x => x.in === 'query')) if (values[x.name]) q.set(x.name, values[x.name]!);
    const qs = q.toString();
    return `${base}${p === '/' ? '/' : p}${qs ? `?${qs}` : ''}`;
  }, [ep, values, base]);

  const choose = (next: string) => {
    const e = endpoints.find(x => x.id === next)!;
    setId(next);
    setValues(initialValues(e));
    setRes(null);
    setErr(null);
  };

  const send = async () => {
    setBusy(true);
    setErr(null);
    const t0 = performance.now();
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json' } });
      const text = await r.text();
      let body = text;
      try {
        body = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        /* not JSON: show as text */
      }
      const keep = ['content-type', 'cache-control', 'etag', 'x-ratelimit-limit', 'x-ratelimit-remaining', 'x-ratelimit-reset', 'x-data-version'];
      setRes({ status: r.status, ms: Math.round(performance.now() - t0), headers: [...r.headers].filter(([k]) => keep.includes(k.toLowerCase())), body: body.length > MAX_CHARS ? `${body.slice(0, MAX_CHARS)}\n… (${(body.length - MAX_CHARS).toLocaleString()} more characters)` : body });
    } catch {
      setErr(fil ? 'Hindi maabot ang API mula rito. Subukan ang URL sa ibaba sa terminal.' : 'The API could not be reached from here (it runs on the deployed site, not in a static preview). Try the URL below from a terminal.');
      setRes(null);
    } finally {
      setBusy(false);
    }
  };

  const curl = `curl -s "${origin}${url}"`;
  return (
    <div className="grid grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-6 max-lg:grid-cols-1">
      <form
        className="hw-toolbar flex flex-col gap-4 self-start p-4"
        onSubmit={e => {
          e.preventDefault();
          void send();
        }}
      >
        <SelectField label="Endpoint" value={ep.id} onChange={choose} options={endpoints.map(e => ({ value: e.id, label: `GET ${e.path}`, group: e.tag }))} className="w-full" />
        <p className="m-0 text-[14px] text-ink-2">{ep.summary}</p>
        {ep.params.map(p => {
          const inputId = `api-${ep.id}-${p.name}`;
          return (
            <span key={p.name} className="flex flex-col">
              <label htmlFor={inputId} className="mb-1 font-mono text-[12px] font-semibold text-ink">
                {p.name}
                {(p.required || p.in === 'path') && <span className="text-bad"> *</span>}
                <span className="ml-2 font-sans text-[12px] font-normal text-ink-3">{p.in} · {p.type}</span>
              </label>
              {p.enum ? (
                <select id={inputId} value={values[p.name] ?? ''} onChange={e => setValues({ ...values, [p.name]: e.target.value })} className="h-10 pl-3 pr-9 text-[14px] max-md:text-[17px]">
                  <option value="">{p.default !== undefined ? `(${p.default})` : '—'}</option>
                  {p.enum.map(x => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              ) : (
                <input id={inputId} value={values[p.name] ?? ''} placeholder={p.default !== undefined ? String(p.default) : p.example !== undefined ? String(p.example) : ''} onChange={e => setValues({ ...values, [p.name]: e.target.value })} className="h-10 px-3 font-mono text-[13px] max-md:text-[17px]" aria-describedby={`${inputId}-d`} />
              )}
              <span id={`${inputId}-d`} className="mt-1 text-[12px] text-ink-3">
                {p.description}
              </span>
            </span>
          );
        })}
        <button type="submit" disabled={busy} className="hw-btn hw-btn-primary">
          {busy ? (fil ? 'Ipinapadala…' : 'Sending…') : fil ? 'Ipadala ang request' : 'Send request'}
        </button>
      </form>
      <div className="min-w-0">
        <p className="hw-label m-0 text-ink-3">Request</p>
        <pre className="mt-2 overflow-x-auto bg-paper-2 p-4 text-[13px]" tabIndex={0}>
          <code>GET {url}</code>
        </pre>
        <pre className="mt-2 overflow-x-auto bg-paper-2 p-4 text-[13px]" tabIndex={0}>
          <code>{curl}</code>
        </pre>
        <div aria-live="polite">
          {err && <p className="mt-4 bg-warn-bg p-3 text-[14px]">{err}</p>}
          {res && (
            <>
              <p className="hw-label mb-0 mt-5 text-ink-3">
                Response · <span className={res.status < 400 ? 'text-good' : 'text-bad'}>{res.status}</span> · {res.ms} ms
              </p>
              {res.headers.length > 0 && (
                <ul className="mt-2 grid list-none gap-0.5 p-0 font-mono text-[12px] text-ink-2">
                  {res.headers.map(([k, v]) => (
                    <li key={k}>
                      {k}: {v}
                    </li>
                  ))}
                </ul>
              )}
              <pre className="mt-2 max-h-[36rem] overflow-auto border border-rule bg-surface p-4 text-[12px] leading-relaxed" tabIndex={0}>
                <code>{res.body}</code>
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
