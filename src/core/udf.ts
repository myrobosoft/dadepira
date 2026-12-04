import type { FnDoc } from './formulaDocs';
import { looseNumber } from './typeDetect';
import { setCustomDocs } from './formulaDocs';
// Custom JavaScript functions (user-defined functions, "UDF") shared by every module.
//
// Safety model: user code NEVER runs on the page. In the browser it runs inside a sandboxed iframe (opaque origin: no
// cookies, storage or DOM of the app) that carries a CSP with no network access, and inside that iframe in a Web Worker
// (no DOM at all). A call that does not answer within the time limit gets the iframe destroyed (infinite loops cannot
// freeze the app). Calls are asynchronous: a formula sees `#BUSY!` until the answer arrives, then recalculates.
// Projects opened from a file keep their functions switched off until the user allows them.
import { XlError, parseRangeText } from './a1';
import type { Arr, Res, Val } from './formula';

export interface CustomFn {
  id: string;
  /** upper-case identifier used in formulas / SQL / templates */
  name: string;
  /** a function expression, e.g. `(x, rate = 0.09) => x * (1 + rate)` or `function (a, b) { return a + b; }` */
  code: string;
  /** what the function does (shown in the function box / hints) */
  desc?: string;
  /** help for each parameter, by name; the names themselves are read from the code */
  paramDocs?: Record<string, string>;
  /** fn (default): a function for formulas / SQL · macro: a script that may write to tables and sheets · lib: shared helper code placed before every function and macro */
  kind?: 'fn' | 'macro' | 'lib';
  /** macro only: name of a table; the macro runs after a new record is added to it through an app form, a survey entry or app.insert (ctx.record holds the record) */
  onAdd?: string;
  /** macro only: a sheet range such as `Orders!B2:D50` (or just a sheet name); the macro runs after cells there are edited by hand in Sheets (ctx.cell, ctx.value, ctx.old, ctx.cells) */
  onCellChange?: string;
}

/** Parameter names of a function expression: `(x, rate = 0.09, ...rest) => …` → x, [rate], rest… */
export function parseParams(code: string): { name: string; optional: boolean; variadic: boolean }[] {
  const m = /^\s*(?:async\s*)?(?:function\s*[\w$]*\s*)?\(([^)]*)\)/.exec(code) ?? /^\s*(?:async\s*)?([A-Za-z_$][\w$]*)\s*=>/.exec(code);
  if (!m) return [];
  const out: { name: string; optional: boolean; variadic: boolean }[] = [];
  for (const raw of m[1].split(',')) {
    const t = raw.trim();
    if (!t) continue;
    const rest = t.startsWith('...');
    const nm = t.replace(/^\.\.\./, '').split('=')[0].trim();
    if (/^[A-Za-z_$][\w$]*$/.test(nm)) out.push({ name: nm, optional: t.includes('=') || rest, variadic: rest });
  }
  return out;
}

export function docOfCustom(f: CustomFn): FnDoc {
  const ps = parseParams(f.code);
  return {
    sig: `${f.name.toUpperCase()}(${ps.map((p) => (p.optional ? `[${p.name}]` : p.name) + (p.variadic ? ', …' : '')).join(', ')})`,
    en: f.desc ?? '',
    fa: f.desc ?? '',
    params: ps.map((p) => ({ name: p.name, optional: p.optional, variadic: p.variadic, en: f.paramDocs?.[p.name], fa: f.paramDocs?.[p.name] })),
  };
}

export const UDF_NAME_RE = /^[A-Z_][A-Z0-9_]{0,39}$/;
export const UDF_TIMEOUT_MS = 1500;
/** functions that read project data (DD.query …) may take longer */
export const UDF_DATA_TIMEOUT_MS = 12000;
/** a macro may run much longer than a formula call */
export const MACRO_TIMEOUT_MS = 30000;
const DD_RE = /\bDD\b/;

/** What a function may read from the project through the `DD` object (read-only). */
export interface UdfData {
  tables(): string[];
  table(name: string): { columns: string[]; rows: unknown[][] } | null;
  query(sql: string): Promise<{ columns: string[]; rows: unknown[][] }>;
  /** Runs a saved query (by name or id) with parameter values for its `:name` placeholders. */
  savedQuery?(name: string, params: Record<string, unknown>): Promise<{ columns: string[]; rows: unknown[][] }>;
  sheets(): string[];
  /** computed values of the used area of a sheet */
  sheet(name: string): unknown[][] | null;
  /** changes whenever project data changes (results of data-reading functions are cached per epoch) */
  epoch(): string;
}
let bridge: UdfData | null = null;
export function setUdfData(d: UdfData | null): void {
  bridge = d;
}
/** Re-evaluates data-reading functions after the project data changed. */
export const udfRefresh = () => notify();
export const hasDataFns = () => dataFns.size > 0;
const dataFns = new Set<string>();

async function answerRpc(op: string, a: unknown[]): Promise<unknown> {
  const d = bridge;
  if (!d) throw new Error('no project data available');
  const nm = String(a[0] ?? '');
  switch (op) {
    case 'tables': return d.tables();
    case 'table': { const t = d.table(nm); if (!t) throw new Error('no table "' + nm + '"'); return t; }
    case 'query': return d.query(nm);
    case 'savedQuery': { if (!d.savedQuery) throw new Error('saved queries are not available here'); return d.savedQuery(nm, (a[1] ?? {}) as Record<string, unknown>); }
    case 'sheets': return d.sheets();
    case 'sheet': { const t = d.sheet(nm); if (!t) throw new Error('no sheet "' + nm + '"'); return t; }
    case 'range': {
      const bang = nm.lastIndexOf('!');
      const sn = bang >= 0 ? nm.slice(0, bang).replace(/^'|'$/g, '') : d.sheets()[0];
      const rc = parseRangeText(bang >= 0 ? nm.slice(bang + 1) : nm);
      const t = sn ? d.sheet(sn) : null;
      if (!t || !rc) throw new Error('bad range "' + nm + '"');
      const out: unknown[][] = [];
      for (let r = rc.r1; r <= rc.r2; r++) out.push(Array.from({ length: rc.c2 - rc.c1 + 1 }, (_, i) => t[r]?.[rc.c1 + i] ?? null));
      return out;
    }
    default: throw new Error('unknown DD call ' + op);
  }
}
const objs = (r: { columns: string[]; rows: unknown[][] }) => r.rows.map((row) => Object.fromEntries(r.columns.map((c, i) => [c, row[i]])));
/** DD for code running in this thread (tests / inline runner) */
function inlineDD() {
  const rpc = (op: string, ...a: unknown[]) => answerRpc(op, a);
  return {
    tables: () => rpc('tables'),
    columns: async (n: string) => ((await rpc('table', n)) as { columns: string[] }).columns,
    table: async (n: string) => objs((await rpc('table', n)) as never),
    query: async (q: string) => objs((await rpc('query', q)) as never),
    sheets: () => rpc('sheets'),
    sheet: (n: string) => rpc('sheet', n),
    range: (r: string) => rpc('range', r),
    num: (v: unknown) => (typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'string' ? looseNumber(v) : null),
  };
}

export interface CallResult {
  ok: boolean;
  v?: unknown;
  e?: string;
}
export interface MacroRequest { code: string; lib: string; ctx: unknown }
export interface MacroOp { op: 'cells' | 'format' | 'struct' | 'add' | 'set' | 'toast'; [k: string]: unknown }
export interface MacroResult { ok: boolean; e?: string; line?: number; ops: MacroOp[]; logs: string[]; value?: unknown }
export interface Runner {
  run(fns: CustomFn[], calls: { name: string; args: unknown[] }[], lib?: string): Promise<CallResult[] | 'timeout'>;
  macro?(req: MacroRequest): Promise<MacroResult | 'timeout'>;
}

const fns = new Map<string, CustomFn>();
let macros: CustomFn[] = [];
let library = '';
let trusted = false;
let version = 0;
const cache = new Map<string, Res>();
const misses = new Map<string, { name: string; args: unknown[] }>();
const listeners = new Set<() => void>();
const lastError = new Map<string, string>();
/** functions that exceeded the time limit: answered with #TIMEOUT! without running until the code changes */
const slow = new Set<string>();
let runner: Runner | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;

export const hasUdf = (name: string) => fns.has(name.toUpperCase());
export const macroList = () => macros;
export const libraryCode = () => library;
export const udfNames = () => [...fns.keys()];
export const udfTrusted = () => trusted;
export const lastUdfError = (name: string) => lastError.get(name.toUpperCase());
export const onUdfChange = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const notify = () => listeners.forEach((f) => f());

export function setCustomFunctions(all: CustomFn[]): void {
  const list = all.filter((f) => !f.kind || f.kind === 'fn');
  macros = all.filter((f) => f.kind === 'macro');
  library = all.filter((f) => f.kind === 'lib').map((f) => f.code).join('\n');
  fns.clear();
  dataFns.clear();
  setCustomDocs(list.filter((f) => UDF_NAME_RE.test(f.name.toUpperCase())).map((f) => [f.name.toUpperCase(), docOfCustom(f)]));
  for (const f of list) if (UDF_NAME_RE.test(f.name.toUpperCase())) { fns.set(f.name.toUpperCase(), f); if (DD_RE.test(f.code)) dataFns.add(f.name.toUpperCase()); }
  version++;
  cache.clear();
  misses.clear();
  lastError.clear();
  slow.clear();
  notify();
}

export function setUdfTrusted(v: boolean): void {
  if (trusted === v) return;
  trusted = v;
  version++;
  cache.clear();
  misses.clear();
  notify();
}

export function setUdfRunner(r: Runner | null): void {
  runner = r;
}

/** Runs the code in this thread. For tests and non-browser use only: it is NOT a sandbox. */
export const inlineRunner: Runner = {
  async run(list, calls, lib = '') {
    const table: Record<string, (...a: unknown[]) => unknown> = {};
    const DD = inlineDD();
    for (const f of list) {
      try {
        table[f.name.toUpperCase()] = new Function('DD', lib + '\nreturn (' + f.code + ')')(DD);
      } catch {
        /* reported per call */
      }
    }
    return Promise.all(
      calls.map(async (c): Promise<CallResult> => {
        try {
          const fn = table[c.name];
          if (typeof fn !== 'function') return { ok: false, e: 'not a function' };
          return { ok: true, v: await fn(...c.args) };
        } catch (e) {
          return { ok: false, e: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
  },
  async macro(req) {
    const exec = new Function(MACRO_SRC + '\nreturn execMacro;')() as (r: MacroRequest, rpc: (op: string, a: unknown[]) => Promise<unknown>) => Promise<MacroResult>;
    return exec(req, (op, a) => answerRpc(op, a));
  },
};

const keyOf = (name: string, args: unknown[]) => `${version}|${dataFns.has(name) && bridge ? bridge.epoch() : ''}|${name}|${JSON.stringify(args)}`;

function clean(v: unknown): Res {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : new XlError('#NUM!');
  if (typeof v === 'string') return v.length > 32000 ? v.slice(0, 32000) : v;
  if (typeof v === 'boolean') return v;
  if (Array.isArray(v)) {
    const rows: unknown[][] = v.length && v.every((r) => Array.isArray(r)) ? (v as unknown[][]) : [v as unknown[]];
    if (rows.length * (rows[0]?.length ?? 0) > 100000) return new XlError('#VALUE!');
    return rows.map((r) => r.map((x) => (Array.isArray(x) ? '' : (clean(x) as Val)))) as Arr;
  }
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function toPlain(v: Res): unknown {
  if (Array.isArray(v)) return v.map((r) => r.map((x) => (x instanceof XlError ? x.code : x)));
  return v instanceof XlError ? v.code : v;
}

async function runBatch(): Promise<void> {
  if (!misses.size) return;
  const batch = [...misses.entries()];
  misses.clear();
  const r = runner;
  const list = [...fns.values()];
  const ver = version;
  if (!r) {
    for (const [k] of batch) cache.set(k, new XlError('#NAME?'));
    return;
  }
  const settle = (k: string, c: { name: string }, res: CallResult | undefined) => {
    if (res?.ok) cache.set(k, clean(res.v));
    else {
      cache.set(k, new XlError('#ERROR!'));
      lastError.set(c.name, res?.e ?? 'error');
    }
  };
  const live = batch.filter(([k, c]) => {
    if (!slow.has(c.name)) return true;
    cache.set(k, new XlError('#TIMEOUT!'));
    return false;
  });
  if (!live.length) return;
  const out = await r.run(list, live.map(([, c]) => c), library);
  if (ver !== version) return; // functions changed meanwhile: results are stale
  if (out !== 'timeout') {
    live.forEach(([k, c], i) => settle(k, c, out[i]));
    return;
  }
  // Something looped. Find out which function by running each one on its own; the guilty ones are shut off.
  const byName = new Map<string, typeof live>();
  for (const e of live) byName.set(e[1].name, [...(byName.get(e[1].name) ?? []), e]);
  for (const [name, group] of byName) {
    const o2 = byName.size === 1 ? 'timeout' : await r.run(list, group.map(([, c]) => c), library);
    if (ver !== version) return;
    if (o2 === 'timeout') {
      slow.add(name);
      lastError.set(name, 'timeout');
      for (const [k] of group) cache.set(k, new XlError('#TIMEOUT!'));
    } else group.forEach(([k, c], i) => settle(k, c, o2[i]));
  }
}

/** Runs every call that is waiting. Resolves once the answers are in the cache. */
export function udfFlush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!inflight) {
    inflight = (async () => {
      try {
        while (misses.size) await runBatch();
      } finally {
        inflight = null;
        notify();
      }
    })();
  }
  return inflight;
}

/** Number of calls waiting for an answer. */
export const udfPending = () => misses.size + (inflight ? 1 : 0);

/**
 * Synchronous lookup used by formulas / SQL / templates. Returns the cached answer, or `undefined` while the call is
 * queued (a notification follows when it is answered).
 */
export function udfPeek(name: string, args: Res[]): Res | undefined {
  const up = name.toUpperCase();
  if (!fns.has(up)) return new XlError('#NAME?');
  if (!trusted) return new XlError('#BLOCKED!');
  const plain = args.map(toPlain);
  const k = keyOf(up, plain);
  const hit = cache.get(k);
  if (hit !== undefined) return hit;
  if (misses.size > 50000) return new XlError('#VALUE!');
  misses.set(k, { name: up, args: plain });
  if (!timer && !inflight) timer = setTimeout(() => void udfFlush(), 0);
  return undefined;
}

/** For formulas: like udfPeek but pending becomes the #BUSY! error. */
export function udfCall(name: string, args: Res[]): Res {
  return udfPeek(name, args) ?? new XlError('#BUSY!');
}

/** Runs one call right now (the editor's "Test" button). */
export async function udfTest(code: string, args: unknown[]): Promise<{ ok: boolean; text: string }> {
  const x = await udfRunRaw(code, args);
  return x.ok ? { ok: true, text: JSON.stringify(x.v) ?? 'undefined' } : { ok: false, text: x.text };
}

/** Runs the code once and returns the raw (structured-clone) value, e.g. to turn it into a table. */
export async function udfRunRaw(code: string, args: unknown[]): Promise<{ ok: true; v: unknown } | { ok: false; text: string }> {
  const r = runner;
  if (!r) return { ok: false, text: 'no runner' };
  const out = await r.run([{ id: 't', name: 'TESTFN', code }], [{ name: 'TESTFN', args }], library);
  if (out === 'timeout') return { ok: false, text: 'timeout (> ' + (DD_RE.test(code) ? UDF_DATA_TIMEOUT_MS : UDF_TIMEOUT_MS) + ' ms)' };
  const x = out[0];
  return x?.ok ? { ok: true, v: x.v } : { ok: false, text: x?.e ?? 'error' };
}

/** Runs a macro in the sandbox; writes are returned as operations (nothing is changed here). */
export async function runMacroRaw(code: string, ctx: unknown): Promise<MacroResult | 'timeout'> {
  const r = runner;
  if (!r?.macro) return { ok: false, e: 'no runner', ops: [], logs: [] };
  return r.macro({ code, lib: library, ctx });
}

/**
 * SQLite binds a function to a fixed number of arguments, so every call TAX(a, b) of a custom function is renamed to
 * TAX__2 (the alias is registered with that arity). String literals, quoted identifiers and comments are left alone.
 */
export function rewriteUdfCalls(sql: string, names: string[]): { sql: string; aliases: Map<string, { name: string; arity: number }> } {
  const aliases = new Map<string, { name: string; arity: number }>();
  const set = new Set(names.map((n) => n.toUpperCase()));
  let out = '';
  const n = sql.length;
  const arityAt = (open: number): number => {
    let depth = 0;
    let commas = 0;
    let any = false;
    for (let i = open; i < n; i++) {
      const c = sql[i];
      if (c === "'" || c === '"' || c === '`') {
        const q = c;
        i++;
        while (i < n && (sql[i] !== q || sql[i + 1] === q)) i += sql[i] === q ? 2 : 1;
        any = true;
        continue;
      }
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0) return any ? commas + 1 : 0;
      } else if (c === ',' && depth === 1) commas++;
      else if (depth >= 1 && !/\s/.test(c)) any = true;
    }
    return 0;
  };
  for (let i = 0; i < n; ) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      let j = i + 1;
      while (j < n && (sql[j] !== q || sql[j + 1] === q)) j += sql[j] === q ? 2 : 1;
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (c === '-' && sql[i + 1] === '-') {
      let j = sql.indexOf('\n', i);
      if (j < 0) j = n;
      out += sql.slice(i, j);
      i = j;
    } else if (c === '/' && sql[i + 1] === '*') {
      let j = sql.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      out += sql.slice(i, j);
      i = j;
    } else if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      let k = j;
      while (k < n && /\s/.test(sql[k])) k++;
      if (set.has(word.toUpperCase()) && sql[k] === '(' && !/[.]$/.test(out)) {
        const ar = arityAt(k);
        const alias = `${word.toUpperCase()}__${ar}`;
        aliases.set(alias, { name: word.toUpperCase(), arity: ar });
        out += alias;
      } else out += word;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  return { sql: out, aliases };
}

// ------------------------------------------------------------------ browser sandbox

/**
 * Code shared by the sandbox worker and the in-thread runner: the read side of `DD`, and the macro executor.
 * Plain JavaScript in a string (no backticks / dollar-braces inside).
 */
const MACRO_SRC = String.raw`
function makeReadDD(rpc) {
  const objs = (r) => r.rows.map((row) => { const o = {}; r.columns.forEach((c, i) => { o[c] = row[i]; }); return o; });
  return {
    tables: () => rpc('tables', []),
    columns: async (n) => (await rpc('table', [n])).columns,
    table: async (n) => objs(await rpc('table', [n])),
    query: async (q) => objs(await rpc('query', [q])),
    runQuery: async (n, p) => objs(await rpc('savedQuery', [n, p || {}])),
    sheets: () => rpc('sheets', []),
    sheet: (n) => rpc('sheet', [n]),
    range: (r) => rpc('range', [r]),
    num: (v) => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : null;
      if (typeof v !== 'string') return null;
      let t = v.trim(); if (!t) return null;
      const pc = t.endsWith('%'); if (pc) t = t.slice(0, -1).trim();
      t = t.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632)).replace(/[٬،,]/g, '').replace(/٫/g, '.');
      if (!/^[+-]?([0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(t)) return null;
      const n = Number(t); return Number.isFinite(n) ? (pc ? n / 100 : n) : null;
    },
  };
}
async function lineOffset(AF) {
  try { await new AF('DD', 'ctx', 'console', 'throw new Error("x")')(); }
  catch (e) { const m = /<anonymous>:(\d+):\d+/.exec(String((e && e.stack) || '')); return m ? Number(m[1]) - 1 : null; }
  return null;
}
async function execMacro(req, rpc) {
  const ops = []; const logs = [];
  const show = (x) => { if (typeof x === 'string') return x; try { return JSON.stringify(x); } catch (e) { return String(x); } };
  const log = (...a) => { if (logs.length < 500) logs.push(a.map(show).join(' ')); };
  const DD = makeReadDD(rpc);
  DD.log = log;
  DD.toast = (m, k) => { ops.push({ op: 'toast', msg: String(m), kind: k || 'info' }); };
  const colName = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
  DD.at = (dr, dc, dr2, dc2) => {
    const a = req.ctx && req.ctx.active;
    if (!a) throw new Error('DD.at needs an active cell: open Sheets and select a cell, then run the macro');
    const one = (r, c) => { const rr = a.row - 1 + r, cc = a.col - 1 + c; if (rr < 0 || cc < 0) throw new Error('DD.at(' + r + ', ' + c + ') falls outside the sheet when started from ' + a.ref); return colName(cc) + (rr + 1); };
    const nm = /[^\w]/.test(a.sheet) ? "'" + a.sheet + "'" : a.sheet;
    const x = one(Number(dr) || 0, Number(dc) || 0);
    return nm + '!' + (dr2 === undefined ? x : x + ':' + one(Number(dr2) || 0, Number(dc2) || 0));
  };
  DD.setCell = (addr, v) => { ops.push({ op: 'cells', addr: String(addr), values: [[v]] }); };
  DD.setRange = (addr, vals) => { ops.push({ op: 'cells', addr: String(addr), values: vals }); };
  DD.insertRows = (sheet, row, n) => { ops.push({ op: 'struct', sheet: String(sheet), axis: 'row', at: row, n: n === undefined ? 1 : n }); };
  DD.deleteRows = (sheet, row, n) => { ops.push({ op: 'struct', sheet: String(sheet), axis: 'row', at: row, n: -(n === undefined ? 1 : n) }); };
  DD.insertCols = (sheet, col, n) => { ops.push({ op: 'struct', sheet: String(sheet), axis: 'col', at: col, n: n === undefined ? 1 : n }); };
  DD.deleteCols = (sheet, col, n) => { ops.push({ op: 'struct', sheet: String(sheet), axis: 'col', at: col, n: -(n === undefined ? 1 : n) }); };
  DD.setFormat = (addr, fmt) => { ops.push({ op: 'format', addr: String(addr), fmt }); };
  DD.addRows = (t, rows) => { ops.push({ op: 'add', table: String(t), rows: rows }); };
  DD.setTable = (t, rows) => { ops.push({ op: 'set', table: String(t), rows: rows }); };
  const con = { log, info: log, debug: log, warn: (...a) => log('[warn]', ...a), error: (...a) => log('[error]', ...a) };
  const AF = Object.getPrototypeOf(async function () {}).constructor;
  const libLines = req.lib ? String(req.lib).split('\n').length : 0;
  let off = null;
  try {
    const fn = new AF('DD', 'ctx', 'console', (req.lib ? req.lib + '\n' : '') + req.code);
    const value = await fn(DD, req.ctx, con);
    let out; try { out = value === undefined ? undefined : JSON.parse(JSON.stringify(value)); } catch (e3) { out = undefined; }
    return { ok: true, ops, logs, value: out };
  } catch (e) {
    let line;
    try {
      off = await lineOffset(AF);
      const m = /<anonymous>:(\d+):\d+/.exec(String((e && e.stack) || ''));
      if (m && off !== null) { const l = Number(m[1]) - off - libLines; if (l >= 1) line = l; }
    } catch (e2) {}
    return { ok: false, e: String((e && e.message) || e), line, ops: [], logs };
  }
}
`;

const WORKER_SRC = MACRO_SRC + String.raw`
const LOCK = ['fetch','XMLHttpRequest','WebSocket','EventSource','importScripts','indexedDB','caches','Worker','SharedWorker','BroadcastChannel'];
for (const k of LOCK) { try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) {} }
const post = self.postMessage.bind(self);
let table = {}; let ver = -1;
let rid = 0; const pend = new Map();
const rpc = (op, args) => new Promise((res, rej) => { const id = ++rid; pend.set(id, { res, rej }); post({ type: 'rpc', id, op, args }); });
const DD = makeReadDD(rpc);
self.onmessage = (ev) => {
  const m = ev.data;
  if (m && m.type === 'rpcres') { const w = pend.get(m.id); pend.delete(m.id); if (w) { if (m.ok) w.res(m.v); else w.rej(new Error(m.e)); } return; }
  if (m && m.type === 'macro') {
    execMacro(m.req, rpc).then((r) => {
      try { post({ type: 'mres', id: m.id, result: r }); }
      catch (e) { post({ type: 'mres', id: m.id, result: { ok: false, e: 'result is not serializable', ops: [], logs: r.logs || [] } }); }
    });
    return;
  }
  if (!m || m.type !== 'run') return;
  if (m.ver !== ver) {
    table = {};
    for (const f of m.fns) { try { table[f.name.toUpperCase()] = new Function('DD', (m.lib || '') + '\nreturn (' + f.code + ')')(DD); } catch (e) { table[f.name.toUpperCase()] = e; } }
    ver = m.ver;
  }
  Promise.all(m.calls.map(async (c) => {
    try {
      const fn = table[c.name];
      if (typeof fn !== 'function') return { ok: false, e: fn instanceof Error ? 'syntax: ' + fn.message : 'not a function' };
      return { ok: true, v: await fn.apply(null, c.args) };
    } catch (e) { return { ok: false, e: String((e && e.message) || e) }; }
  })).then((results) => {
    try { post({ type: 'res', batch: m.batch, results }); }
    catch (e) { post({ type: 'res', batch: m.batch, results: results.map(() => ({ ok: false, e: 'result is not serializable' })) }); }
  });
};
`;

function frameHtml(): string {
  const w = JSON.stringify(WORKER_SRC).replace(/</g, '\\u003c');
  return (
    '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\' blob:; worker-src blob:">' +
    '<script>(function(){var src=' + w + ';var w=new Worker(URL.createObjectURL(new Blob([src],{type:"text/javascript"})));' +
    'w.onmessage=function(e){parent.postMessage(e.data,"*")};w.onerror=function(e){parent.postMessage({type:"err",message:String(e.message)},"*")};' +
    'window.addEventListener("message",function(e){if(e.source===parent)w.postMessage(e.data)});parent.postMessage({type:"ready"},"*");})();<\/script>'
  );
}

export function createSandboxRunner(): Runner {
  let frame: HTMLIFrameElement | null = null;
  let ready: Promise<void> | null = null;
  let batchId = 0;
  const waiting = new Map<number, (r: CallResult[]) => void>();
  const macroWait = new Map<number, (r: MacroResult) => void>();
  let onReady: (() => void) | null = null;
  let sig = '';
  let defsVer = 0;

  const destroy = () => {
    frame?.remove();
    frame = null;
    ready = null;
    waiting.clear();
    macroWait.forEach((f) => f({ ok: false, e: 'stopped', ops: [], logs: [] }));
    macroWait.clear();
  };
  const onMsg = (e: MessageEvent) => {
    if (!frame || e.source !== frame.contentWindow) return;
    const d = e.data as { type?: string; batch?: number; results?: CallResult[]; id?: number; op?: string; args?: unknown[]; result?: MacroResult };
    if (d?.type === 'rpc' && typeof d.id === 'number') {
      const reply = (m: object) => frame?.contentWindow?.postMessage({ type: 'rpcres', id: d.id, ...m }, '*');
      answerRpc(String(d.op), Array.isArray(d.args) ? d.args : []).then(
        (v) => reply({ ok: true, v }),
        (er) => reply({ ok: false, e: er instanceof Error ? er.message : String(er) }),
      );
    } else if (d?.type === 'mres' && typeof d.id === 'number') {
      const w = macroWait.get(d.id);
      macroWait.delete(d.id);
      if (d.result) w?.(d.result);
    } else if (d?.type === 'ready') onReady?.();
    else if (d?.type === 'res' && typeof d.batch === 'number') {
      const w = waiting.get(d.batch);
      waiting.delete(d.batch);
      w?.(d.results ?? []);
    }
  };
  window.addEventListener('message', onMsg);
  const ensure = (): Promise<void> => {
    if (ready) return ready;
    frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;left:-10px;top:-10px';
    ready = new Promise<void>((res) => (onReady = res));
    frame.srcdoc = frameHtml();
    document.body.appendChild(frame);
    return ready;
  };

  return {
    async run(list, calls, lib = '') {
      await Promise.race([ensure(), new Promise<void>((_, rej) => setTimeout(() => rej(new Error('sandbox')), 4000))]).catch(() => destroy());
      if (!frame?.contentWindow) return calls.map(() => ({ ok: false, e: 'sandbox unavailable' }));
      const id = ++batchId;
      const nsig = JSON.stringify([lib, list.map((f) => [f.name, f.code])]);
      if (nsig !== sig) {
        sig = nsig;
        defsVer++;
      }
      return new Promise<CallResult[] | 'timeout'>((resolve) => {
        const heavy = list.some((f) => DD_RE.test(f.code) && calls.some((c) => c.name === f.name.toUpperCase()));
        const t = setTimeout(() => {
          destroy();
          resolve('timeout');
        }, (heavy ? UDF_DATA_TIMEOUT_MS : UDF_TIMEOUT_MS) + Math.min(3000, calls.length));
        waiting.set(id, (r) => {
          clearTimeout(t);
          resolve(r);
        });
        frame!.contentWindow!.postMessage({ type: 'run', batch: id, ver: defsVer, fns: list, calls, lib }, '*');
      });
    },
    async macro(req) {
      await Promise.race([ensure(), new Promise<void>((_, rej) => setTimeout(() => rej(new Error('sandbox')), 4000))]).catch(() => destroy());
      if (!frame?.contentWindow) return { ok: false, e: 'sandbox unavailable', ops: [], logs: [] };
      const id = ++batchId;
      return new Promise<MacroResult | 'timeout'>((resolve) => {
        const t = setTimeout(() => {
          destroy();
          resolve('timeout');
        }, MACRO_TIMEOUT_MS);
        macroWait.set(id, (r) => {
          clearTimeout(t);
          resolve(r);
        });
        frame!.contentWindow!.postMessage({ type: 'macro', id, req }, '*');
      });
    },
  };
}

/** Installs the sandbox runner when running in a browser (called once at startup). */
export function installBrowserRunner(): void {
  if (typeof document !== 'undefined' && !runner) runner = createSandboxRunner();
}
