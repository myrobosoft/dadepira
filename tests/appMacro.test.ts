import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APP_JS } from '../src/core/appRuntime';
import type { Block } from '../src/core/types';
import { MACRO_SAMPLE, defaultPage, hasMacro, newBlock, usedSources } from '../src/core/appPage';

test('macro blocks and macro buttons make the app embed every source', () => {
  const page = { ...defaultPage('T', '', 'en', 'static'), header: [] as Block[], body: [] as Block[], footer: [] as Block[] };
  assert.equal(usedSources(page, ['a', 'b']).size, 0);
  const m = newBlock('macro', 's1', 'en');
  assert.ok(hasMacro(m) && m.p.macro === MACRO_SAMPLE);
  page.body = [...page.body, m];
  assert.deepEqual([...usedSources(page, ['a', 'b'])].sort(), ['a', 'b']);
  const btn = newBlock('button', '', 'en');
  assert.ok(!hasMacro(btn));
  btn.p.macro = '  ';
  assert.ok(!hasMacro(btn));
  btn.p.macro = 'async (app) => 1';
  assert.ok(hasMacro(btn));
});

test('runtime defines the macro API without template markers', () => {
  assert.ok(APP_JS.includes('function macroApi()') && APP_JS.includes('R.macro=') && !APP_JS.includes('${'));
});

test('shared library is embedded for apps with macros and the runtime prepends it', async () => {
  const { setCustomFunctions } = await import('../src/core/udf');
  const { buildConfig } = await import('../src/core/appBuilder');
  setCustomFunctions([{ id: 'l', name: 'lib', kind: 'lib', code: 'function twice(x){return x*2}' } as never]);
  const page = { ...defaultPage('T', '', 'en', 'static'), header: [] as Block[], body: [] as Block[], footer: [] as Block[] };
  const app = { id: 'a', name: 'A', lang: 'en', mode: 'static', page } as never;
  assert.equal((buildConfig({ app, data: {} }) as { lib: string }).lib, '');
  const b = newBlock('macro', 's1', 'en');
  b.p.macro = 'async () => twice(21)';
  page.body = [b];
  const cfg = buildConfig({ app, data: {} }) as { lib: string };
  assert.ok(cfg.lib.includes('function twice'));
  // what the runtime does: library first, then the macro function
  const fn = new Function(cfg.lib + '\nreturn (' + b.p.macro + ')')();
  assert.equal(await fn(), 42);
  assert.ok(APP_JS.includes("String(C.lib||'')"));
  setCustomFunctions([]);
});
