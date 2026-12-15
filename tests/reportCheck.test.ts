import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkReport } from '../src/core/reportCheck';

const words = (n: number, w = 'word') => Array.from({ length: n }, () => w).join(' ');
const kinds = (html: string) => checkReport(html).map((i) => i.kind);

test('a short report has nothing to complain about', () => {
  assert.deepEqual(kinds('<h1>Report</h1><p>Sales grew.</p>'), []);
});

test('a long report without a summary gets a tip; with one it does not', () => {
  const body = `<h2>Sales grew 12% in Q4</h2><p>${words(300)}</p><h2>Costs fell</h2><p>${words(200)}</p>`;
  assert.ok(kinds(body).includes('noSummary'));
  assert.ok(!kinds(`<h2>Executive summary</h2><p>${words(60)}</p>` + body).includes('noSummary'));
  assert.ok(!kinds(`<h2>خلاصهٔ مدیریتی</h2><p>${words(60)}</p>` + body).includes('noSummary'));
});

test('a summary that is too long is flagged, a short one is not', () => {
  assert.ok(kinds(`<h2>Summary</h2><p>${words(200)}</p><p>${words(100)}</p><h2>Details matter a lot</h2><p>x</p>`).includes('longSummary'));
  assert.ok(!kinds(`<h2>Summary</h2><p>${words(120)}</p><h2>Details matter a lot</h2><p>x</p>`).includes('longSummary'));
});

test('topic-only headings are flagged, findings and standard parts are not', () => {
  const k = (h: string) => kinds(`<h1>T</h1><h2>${h}</h2><p>x</p>`);
  assert.ok(k('Sales').includes('topicHeading'));
  assert.ok(k('فروش').includes('topicHeading'));
  assert.ok(!k('Sales grew 12% in Q4').includes('topicHeading'));
  assert.ok(!k('Methods').includes('topicHeading'));
  assert.ok(!k('منابع').includes('topicHeading'));
  assert.ok(!k('Summary').includes('topicHeading'));
  assert.ok(!kinds('<h1>Sales</h1><p>x</p>').includes('topicHeading'));
});

test('a heading that reads like a paragraph is flagged', () => {
  assert.ok(kinds(`<h2>${words(16)}</h2><p>x</p>`).includes('longHeading'));
});

test('very long paragraphs: tip over 150 words, warning over 280', () => {
  assert.ok(kinds(`<p>${words(151)}</p>`).includes('longParagraph'));
  assert.ok(!kinds(`<p>${words(100)}</p>`).includes('longParagraph'));
  const k = checkReport(`<p>${words(300)}</p>`);
  assert.equal(k[0].kind, 'veryLongParagraph');
  assert.equal(k[0].level, 'warn');
  assert.equal(k[0].n, 300);
});

test('a long report with no headings is a warning', () => {
  const k = checkReport(`<p>${words(300)}</p><p>${words(300)}</p>`);
  assert.ok(k.some((i) => i.kind === 'noHeadings' && i.level === 'warn'));
});

test('tables and source notes do not count as prose', () => {
  const html = `<table><tr><td><p>${words(400)}</p></td></tr></table><p class="dd-src">${words(400)}</p>`;
  assert.deepEqual(kinds(html), []);
});

test('pictures need a description that is not a file name', () => {
  assert.ok(kinds('<p><img src="x.png"></p>').includes('noAlt'));
  assert.ok(kinds('<p><img src="x.png" alt=""></p>').includes('noAlt'));
  assert.ok(kinds('<p><img src="x.png" alt="IMG_0042"></p>').includes('badAlt'));
  assert.deepEqual(kinds('<p><img src="x.png" alt="Sales by month"></p>'), []);
});

test('HTML entities and tags are not counted as words', () => {
  // 70 × "a&nbsp;b" is 140 words plus "bold" = 141: under the limit; the tags add nothing
  assert.deepEqual(kinds('<p>' + 'a&nbsp;b '.repeat(70) + '<b>bold</b></p>'), []);
  assert.deepEqual(kinds('<p>' + 'a&nbsp;b '.repeat(76) + '</p>'), ['longParagraph']);
});
