import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { aiConfig, setAiConfig, setAiFetch, buildRequest, parseResponse, AI_PRESETS, clearAiCache, aiLastError, aiReady } from '../src/core/ai';

const mk = (cells: [number, number, string][]) => setCells(newSheet('s', 'S'), cells.map(([r, c, raw]) => ({ r, c, raw })));
const wait = () => new Promise((r) => setTimeout(r, 25));
type Req = { url: string; init: { headers: Record<string, string>; body: string } };
const fake = (reply: (r: Req, n: number) => { ok?: boolean; status?: number; body: string }) => {
  const seen: Req[] = [];
  setAiFetch(async (url, init) => { const r = reply({ url, init }, seen.length); seen.push({ url, init }); return { ok: r.ok ?? true, status: r.status ?? 200, text: async () => r.body }; });
  return seen;
};
const openai = (t: string) => JSON.stringify({ choices: [{ message: { content: t } }] });
const on = (p: Partial<ReturnType<typeof aiConfig>> = {}) => setAiConfig({ on: true, provider: 'openai', base: 'https://api.openai.com/v1', model: 'm', key: 'sk-test', remember: false, ...p });

test('off by default: no request is made, the cell says #AI_OFF!', () => {
  const seen = fake(() => ({ body: openai('x') }));
  setAiConfig({ on: false, key: 'k', remember: false });
  assert.equal(String(new Workbook([mk([[0, 0, '=AI("hi")']])]).get(0, 0, 0)), '#AI_OFF!');
  assert.equal(seen.length, 0);
});

test('on without a key is not ready (except a model on this computer)', () => {
  assert.equal(aiReady({ on: true, provider: 'openai', base: 'https://api.openai.com/v1', model: 'm', key: '', remember: false }), false);
  assert.equal(aiReady({ on: true, provider: 'openai', base: 'http://localhost:11434/v1', model: 'm', key: '', remember: false }), true);
});

test('AI(): pending first, answer later, same question is answered from memory', async () => {
  const seen = fake(() => ({ body: openai('  Tehran  ') })); on(); clearAiCache();
  const sh = mk([[0, 0, 'Iran'], [0, 1, '=AI("capital city of", A1)']]);
  assert.equal(String(new Workbook([sh]).get(0, 0, 1)), '#GETTING_DATA');
  await wait();
  assert.equal(new Workbook([sh]).get(0, 0, 1), 'Tehran');
  new Workbook([sh]).get(0, 0, 1);
  assert.equal(seen.length, 1);
  const body = JSON.parse(seen[0].init.body);
  assert.ok(body.messages[1].content.includes('capital city of') && body.messages[1].content.includes('Iran'));
  assert.equal(seen[0].init.headers.authorization, 'Bearer sk-test');
  assert.equal(seen[0].url, 'https://api.openai.com/v1/chat/completions');
});

test('ranges are sent as tab-separated rows; COPILOT is the same function', async () => {
  const seen = fake(() => ({ body: openai('ok') })); on(); clearAiCache();
  const sh = mk([[0, 0, 'a'], [0, 1, '1'], [1, 0, 'b'], [1, 1, '2'], [0, 3, '=COPILOT("sum it", A1:B2)']]);
  new Workbook([sh]).get(0, 0, 3); await wait();
  assert.equal(new Workbook([sh]).get(0, 0, 3), 'ok');
  assert.ok(JSON.parse(seen[0].init.body).messages[1].content.endsWith('Data:\na\t1\nb\t2'));
});

test('AI_LIST spreads one item per row and strips bullets', async () => {
  fake(() => ({ body: openai('- red\n2) green\n\nblue') })); on(); clearAiCache();
  const sh = mk([[0, 0, '=AI_LIST("colors")']]);
  new Workbook([sh]).get(0, 0, 0); await wait();
  const wb = new Workbook([sh]);
  assert.deepEqual([0, 1, 2].map((r) => wb.get(0, r, 0)), ['red', 'green', 'blue']);
});

test('a failing service gives #AI_ERROR! and the reason is available', async () => {
  fake(() => ({ ok: false, status: 401, body: JSON.stringify({ error: { message: 'Incorrect API key' } }) })); on(); clearAiCache();
  const sh = mk([[0, 0, '=AI("x")']]);
  new Workbook([sh]).get(0, 0, 0); await wait();
  assert.equal(String(new Workbook([sh]).get(0, 0, 0)), '#AI_ERROR!');
  assert.ok(aiLastError().includes('401') && aiLastError().includes('Incorrect API key'));
});

test('request and response formats of the three kinds of service', () => {
  const base = { on: true, key: 'KEY', remember: false } as const;
  const a = buildRequest({ ...base, provider: 'anthropic', base: 'https://api.anthropic.com/v1/', model: 'claude-x' }, 'SYS', 'USER');
  assert.equal(a.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(a.init.headers['x-api-key'], 'KEY');
  assert.equal(a.init.headers['anthropic-version'], '2023-06-01');
  const ab = JSON.parse(a.init.body); assert.equal(ab.system, 'SYS'); assert.equal(ab.messages[0].content, 'USER'); assert.ok(ab.max_tokens > 0);
  assert.equal(parseResponse('anthropic', JSON.stringify({ content: [{ type: 'text', text: 'hi ' }, { type: 'text', text: 'there' }] })), 'hi there');
  const g = buildRequest({ ...base, provider: 'gemini', base: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' }, 'SYS', 'USER');
  assert.equal(g.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(g.init.headers['x-goog-api-key'], 'KEY');
  assert.ok(!g.url.includes('KEY'), 'the key is never put in the address');
  assert.equal(parseResponse('gemini', JSON.stringify({ candidates: [{ content: { parts: [{ text: 'yo' }] } }] })), 'yo');
  const o = buildRequest({ ...base, provider: 'openai', base: 'http://localhost:11434/v1', model: 'llama3.2', key: '' }, 'SYS', 'USER');
  assert.equal(o.init.headers.authorization, undefined);
  assert.throws(() => parseResponse('openai', JSON.stringify({ error: { message: 'quota' } })), /quota/);
  assert.ok(AI_PRESETS.every((p) => p.id && p.label));
});

test('too much data is refused before anything is sent', () => {
  const seen = fake(() => ({ body: openai('x') })); on(); clearAiCache();
  const sh = mk([[0, 0, 'x'.repeat(21000)], [0, 1, '=AI("sum", A1)']]);
  assert.equal(String(new Workbook([sh]).get(0, 1, 1) ?? new Workbook([sh]).get(0, 0, 1)), '#VALUE!');
  assert.equal(seen.length, 0);
});
