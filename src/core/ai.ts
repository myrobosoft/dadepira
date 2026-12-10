// Optional AI functions for the sheet: =AI("prompt", range…), =COPILOT(…), =AI_LIST(…).
// Nothing is sent anywhere until the user turns the feature on in the About dialog, picks a service and types his own API key.
// The service is chosen by the user: any OpenAI-compatible endpoint (OpenAI, OpenRouter, Groq, Ollama and LM Studio on the same computer, …),
// Anthropic (Claude) or Google Gemini. Answers are remembered on this device so reopening a file does not call the service again.
import { XlError } from './a1';
import { udfRefresh } from './udf';

export type AiProvider = 'openai' | 'anthropic' | 'gemini';
export interface AiConfig { on: boolean; provider: AiProvider; base: string; model: string; key: string; remember: boolean }

export const AI_PRESETS: { id: string; label: string; provider: AiProvider; base: string; model: string; needsKey: boolean }[] = [
  { id: 'openai', label: 'OpenAI', provider: 'openai', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true },
  { id: 'anthropic', label: 'Anthropic (Claude)', provider: 'anthropic', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5', needsKey: true },
  { id: 'gemini', label: 'Google Gemini', provider: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', needsKey: true },
  { id: 'openrouter', label: 'OpenRouter', provider: 'openai', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true },
  { id: 'groq', label: 'Groq', provider: 'openai', base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needsKey: true },
  { id: 'ollama', label: 'Ollama (this computer)', provider: 'openai', base: 'http://localhost:11434/v1', model: 'llama3.2', needsKey: false },
  { id: 'lmstudio', label: 'LM Studio (this computer)', provider: 'openai', base: 'http://localhost:1234/v1', model: 'local-model', needsKey: false },
  { id: 'custom', label: 'Other (OpenAI-compatible)', provider: 'openai', base: '', model: '', needsKey: true },
];

const CFG = 'dadepira.ai', CACHE = 'dadepira.ai.cache';
const DEFAULT: AiConfig = { on: false, provider: 'openai', base: AI_PRESETS[0].base, model: AI_PRESETS[0].model, key: '', remember: true };
let mem: AiConfig | null = null;
let sessionKey = '';
let lastError = '';

export function aiConfig(): AiConfig {
  if (mem) return mem;
  let c = { ...DEFAULT };
  try { const j = JSON.parse(localStorage.getItem(CFG) ?? 'null'); if (j && typeof j === 'object') c = { ...c, ...j }; } catch { /* none */ }
  if (!c.remember) c.key = sessionKey;
  mem = c; return c;
}
export function setAiConfig(p: Partial<AiConfig>): void {
  const c = { ...aiConfig(), ...p }; mem = c;
  if (!c.remember) sessionKey = c.key;
  try { localStorage.setItem(CFG, JSON.stringify({ ...c, key: c.remember ? c.key : '' })); } catch { /* private mode */ }
  udfRefresh();
}
export const aiLastError = (): string => lastError;
export const aiReady = (c = aiConfig()): boolean => c.on && !!c.base && !!c.model && (!!c.key || /localhost|127\.0\.0\.1/.test(c.base));

export type AiFetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;
let fetchFn: AiFetch = (url, init) => fetch(url, init);
let calls = 0;
const MAX_CALLS = 200;
/** tests only */
export const setAiFetch = (f: AiFetch | null): void => { fetchFn = f ?? ((u, i) => fetch(u, i)); mem = null; calls = 0; pending.clear(); mcache.clear(); };

const SYSTEM = 'You are an assistant inside a spreadsheet cell. Answer with only the result that belongs in the cell: no preface, no explanation, no markdown, no quotation marks. Keep it short. Answer in the language of the request.';
const LIST_SYSTEM = SYSTEM + ' Return one item per line, without numbering or bullets.';

/** Request in the format of the chosen service. Exported for tests. */
export function buildRequest(c: AiConfig, system: string, user: string): { url: string; init: { method: string; headers: Record<string, string>; body: string } } {
  const base = c.base.replace(/\/+$/, '');
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (c.provider === 'anthropic') {
    h['x-api-key'] = c.key; h['anthropic-version'] = '2023-06-01'; h['anthropic-dangerous-direct-browser-access'] = 'true';
    return { url: `${base}/messages`, init: { method: 'POST', headers: h, body: JSON.stringify({ model: c.model, max_tokens: 1024, system, messages: [{ role: 'user', content: user }] }) } };
  }
  if (c.provider === 'gemini') {
    h['x-goog-api-key'] = c.key;
    return { url: `${base}/models/${encodeURIComponent(c.model)}:generateContent`, init: { method: 'POST', headers: h, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }] }) } };
  }
  if (c.key) h.authorization = 'Bearer ' + c.key;
  return { url: `${base}/chat/completions`, init: { method: 'POST', headers: h, body: JSON.stringify({ model: c.model, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) } };
}
/** Text of the answer in the format of the chosen service. Exported for tests. */
export function parseResponse(provider: AiProvider, body: string): string {
  const j = JSON.parse(body);
  const t = provider === 'anthropic' ? (j.content ?? []).map((x: { text?: string }) => x.text ?? '').join('')
    : provider === 'gemini' ? (j.candidates?.[0]?.content?.parts ?? []).map((x: { text?: string }) => x.text ?? '').join('')
      : j.choices?.[0]?.message?.content;
  if (typeof t !== 'string' || !t.trim()) throw new Error(j.error?.message ?? 'empty answer');
  return t.trim();
}

const mcache = new Map<string, string>();
const pending = new Set<string>();
const hash = (s: string): string => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36) + s.length.toString(36); };

function stored(): Record<string, string> { try { return JSON.parse(localStorage.getItem(CACHE) ?? '{}'); } catch { return {}; } }
function store(k: string, v: string): void {
  try {
    const all = stored(); all[k] = v;
    const keys = Object.keys(all); if (keys.length > 300) for (const x of keys.slice(0, keys.length - 300)) delete all[x];
    localStorage.setItem(CACHE, JSON.stringify(all));
  } catch { /* full or private mode: the in-memory copy still works */ }
}
export function clearAiCache(): void { mcache.clear(); try { localStorage.removeItem(CACHE); } catch { /* none */ } udfRefresh(); }

/** The answer for this prompt, or throws: #AI_OFF! (not switched on / no key), #GETTING_DATA (running), #AI_ERROR! (failed), #AI_LIMIT! */
export function aiAnswer(prompt: string, data: string, list = false): string {
  const c = aiConfig();
  if (!aiReady(c)) throw new XlError('#AI_OFF!');
  const user = data ? `${prompt}\n\nData:\n${data}` : prompt;
  const system = list ? LIST_SYSTEM : SYSTEM;
  const k = hash([c.provider, c.base, c.model, system, user].join('\u0001'));
  const hit = mcache.get(k) ?? stored()[k];
  if (hit !== undefined) { mcache.set(k, hit); return hit; }
  if (pending.has(k)) throw new XlError('#GETTING_DATA');
  if (calls >= MAX_CALLS) { lastError = `More than ${MAX_CALLS} requests in one session: stopped to protect your account. Reload to continue.`; throw new XlError('#AI_LIMIT!'); }
  calls++; pending.add(k);
  const { url, init } = buildRequest(c, system, user);
  fetchFn(url, init).then(async (r) => {
    const body = await r.text();
    if (!r.ok) { let m = `HTTP ${r.status}`; try { m += ': ' + (JSON.parse(body).error?.message ?? body.slice(0, 200)); } catch { m += ': ' + body.slice(0, 200); } throw new Error(m); }
    const ans = parseResponse(c.provider, body);
    mcache.set(k, ans); store(k, ans); lastError = '';
  }).catch((e: unknown) => { lastError = e instanceof Error ? e.message : String(e); mcache.set(k, '\u0000error'); }).finally(() => { pending.delete(k); udfRefresh(); });
  throw new XlError('#GETTING_DATA');
}
/** Same as aiAnswer but a failed request surfaces as #AI_ERROR! (the failure marker is only stored in memory, so it is retried after a reload). */
export function aiResult(prompt: string, data: string, list = false): string {
  const a = aiAnswer(prompt, data, list);
  if (a === '\u0000error') throw new XlError('#AI_ERROR!');
  return a;
}
/** One real request, for the "Test connection" button. */
export async function aiTest(): Promise<string> {
  const c = aiConfig();
  if (!c.base || !c.model) throw new Error('base URL and model are required');
  const { url, init } = buildRequest(c, 'Reply with the single word OK.', 'ping');
  const r = await fetchFn(url, init); const body = await r.text();
  if (!r.ok) { let m = `HTTP ${r.status}`; try { m += ': ' + (JSON.parse(body).error?.message ?? ''); } catch { /* raw */ } throw new Error(m); }
  return parseResponse(c.provider, body);
}
