// Internet access for the few sheet functions that need it (WEBSERVICE, TRANSLATE, STOCKHISTORY).
// Off by default: DadePira never touches the network unless the user turns "Internet functions" on (About dialog).
// Formulas are synchronous, so a request is started in the background and the cell shows #GETTING_DATA until the answer
// arrives; the sheet then recalculates. Answers are cached for ten minutes.
import { XlError } from './a1';
import { udfRefresh } from './udf';

export const ONLINE_KEY = 'dadepira.online';
let override: boolean | null = null;

export const onlineOn = (): boolean => {
  if (override !== null) return override;
  try { return localStorage.getItem(ONLINE_KEY) === '1'; } catch { return false; }
};
export const setOnline = (on: boolean): void => {
  try { localStorage.setItem(ONLINE_KEY, on ? '1' : '0'); } catch { /* private mode */ }
  override = null;
  udfRefresh();
};
/** tests only */
export const forceOnline = (v: boolean | null): void => { override = v; };

export type OnlineFetch = (url: string) => Promise<string>;
const defaultFetch: OnlineFetch = async (url) => {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
  try {
    const r = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.text();
    if (t.length > 5_000_000) throw new Error('too large');
    return t;
  } finally { if (timer) clearTimeout(timer); }
};
let fetchFn: OnlineFetch = defaultFetch;
/** tests only */
export const setOnlineFetch = (f: OnlineFetch | null): void => { fetchFn = f ?? defaultFetch; cache.clear(); };

/**
 * The address to download a table from: a normal Google Sheets link (…/spreadsheets/d/ID/edit#gid=N) becomes its CSV export address,
 * every other https address is used as it is (for example a sheet "published to the web" as CSV). null when it is not an http(s) address.
 */
export function webCsvUrl(input: string): string | null {
  const t = input.trim();
  if (!/^https?:\/\//i.test(t)) return null;
  const m = /^https?:\/\/docs\.google\.com\/spreadsheets\/d\/(?!e\/)([A-Za-z0-9_-]+)\/(?:edit|view|htmlview|copy)?([^\s]*)$/i.exec(t);
  if (m) {
    const gid = /[?#&]gid=(\d+)/.exec(m[2]);
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? '&gid=' + gid[1] : ''}`;
  }
  return t;
}

/** Downloads text for an explicit user action (an import). Refuses while Internet functions are off. */
export async function fetchWebText(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) throw new Error('bad address');
  if (!onlineOn()) throw new Error('offline');
  return fetchFn(url);
}

interface Entry { at: number; state: 'pending' | 'ok' | 'err'; text: string }
const cache = new Map<string, Entry>();
const TTL = 10 * 60 * 1000;

/** Text of `url`. Throws #OFFLINE! when internet functions are off or the request failed, #GETTING_DATA while it is running. */
export function onlineText(url: string): string {
  if (!/^https?:\/\//i.test(url)) throw new XlError('#VALUE!');
  if (!onlineOn()) throw new XlError('#OFFLINE!');
  const e = cache.get(url);
  if (e && e.state === 'ok' && Date.now() - e.at < TTL) return e.text;
  if (e && e.state === 'pending') throw new XlError('#GETTING_DATA');
  if (e && e.state === 'err' && Date.now() - e.at < 60_000) throw new XlError('#OFFLINE!');
  const entry: Entry = { at: Date.now(), state: 'pending', text: '' };
  cache.set(url, entry);
  fetchFn(url).then((t) => { entry.state = 'ok'; entry.text = t; entry.at = Date.now(); }, () => { entry.state = 'err'; entry.at = Date.now(); }).finally(() => udfRefresh());
  throw new XlError('#GETTING_DATA');
}
