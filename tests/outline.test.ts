import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlineOf, setOutlineBody, setOutlineTitle } from '../src/core/outline';
import { makeSlide } from '../src/core/slides';

test('outline of a content slide: title and bulleted body', () => {
  const s = makeSlide('content', { title: 'Sales grew', subtitle: '', body: 'a\nb\nc' });
  const [r] = outlineOf([s]);
  assert.equal(r.title, 'Sales grew');
  assert.equal(r.body, 'a\nb\nc');
  assert.ok(r.titleId && r.bodyId && r.titleId !== r.bodyId);
});

test('title slide: the subtitle is its body', () => {
  const [r] = outlineOf([makeSlide('title', { title: 'Report', subtitle: 'Q4', body: '' })]);
  assert.equal(r.title, 'Report');
  assert.equal(r.body, 'Q4');
});

test('editing changes the text in place and keeps everything else', () => {
  const s = makeSlide('content', { title: 'Old', subtitle: '', body: 'x' });
  const t = setOutlineBody(setOutlineTitle(s, 'New'), 'y\nz');
  const [r] = outlineOf([t]);
  assert.equal(r.title, 'New');
  assert.equal(r.body, 'y\nz');
  assert.equal(t.elements.length, s.elements.length);
  assert.equal(t.id, s.id);
  assert.equal(outlineOf([s])[0].title, 'Old'); // the original is untouched
});

test('a blank slide gets a title and a bulleted body only when text is typed', () => {
  const s = makeSlide('blank', { title: '', subtitle: '', body: '' });
  assert.equal(setOutlineTitle(s, '  '), s);
  assert.equal(setOutlineBody(s, ''), s);
  const t = setOutlineBody(setOutlineTitle(s, 'Hello'), 'one\ntwo');
  const [r] = outlineOf([t]);
  assert.equal(r.title, 'Hello');
  assert.equal(r.body, 'one\ntwo');
  const body = t.elements.find((e) => e.kind === 'text' && e.id === r.bodyId) as { list?: string };
  assert.equal(body.list, 'bullet');
});

test('other text boxes are counted as hidden', () => {
  const [r] = outlineOf([makeSlide('twoCol', { title: 'T', subtitle: '', body: 'a' })]);
  assert.ok(r.hidden >= 1);
});
