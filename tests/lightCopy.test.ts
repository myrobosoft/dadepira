import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIGHT_GROUPS, parseLight, trimTemplate } from '../src/core/lightCopy';
import { inMenu } from '../src/core/simpleMode';

const plugins = [{ id: 'wd.data-analyst', code: 'A'.repeat(500) }, { id: 'wd.formula-library', code: 'x<y' }];
const PAGE = `<!DOCTYPE html><html><head><script id="dd-wd-js" type="text/plain">EDITOR</script><script id="dd-wd-css" type="text/plain">CSS</script><script id="dd-wd-plugins" type="text/plain">${JSON.stringify(plugins).replace(/</g, '\\u003c')}</script></head><body><div id="root"></div></body></html>`;
const recorded = (html: string) => parseLight(/<script id="dd-light"[^>]*>(.*?)<\/script>/.exec(html)?.[1]);

test('a light copy drops the editor and the assistant, and keeps the small style sheet', () => {
  const out = trimTemplate(PAGE, { views: ['sheets'], editor: false, analyst: true });
  assert.ok(!out.includes('EDITOR') && !out.includes('dd-wd-plugins') && out.includes('CSS'));
  assert.deepEqual(recorded(out), { views: ['sheets'], editor: false, analyst: false });
  assert.ok(PAGE.includes('EDITOR'), 'the original text is not changed');
});

test('the editor can stay without the assistant; choosing again replaces the record', () => {
  const out = trimTemplate(PAGE, { views: ['report'], editor: true, analyst: false });
  assert.ok(out.includes('EDITOR') && !out.includes('AAAA') && out.includes('wd.formula-library') && out.includes('x\\u003cy'));
  const again = trimTemplate(out, { views: ['data'], editor: true, analyst: false });
  assert.equal(again.match(/id="dd-light"/g)?.length, 1);
  assert.deepEqual(recorded(again)?.views, ['data']);
});

test('the menu of a light copy lists the chosen pages (and the open one)', () => {
  assert.equal(inMenu('sheets', false, 'sheets', ['sheets']), true);
  assert.equal(inMenu('query', false, 'sheets', ['sheets']), false);
  assert.equal(inMenu('query', false, 'query', ['sheets']), true);
  assert.equal(new Set(LIGHT_GROUPS.flatMap((g) => [...g.views])).size, 12);
  assert.equal(parseLight('{"views":[]}'), null);
});
