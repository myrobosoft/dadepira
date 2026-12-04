import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  categories, chi2P, compareGroups, cronbach, crossTab, detectQuestions, fP, frequencies, likert, multiFrequencies, nps, pearson,
  respondentRows, summarize, tCrit95, tP, wordFrequencies, histogram,
} from '../src/core/survey';
import type { Survey, SurveyQuestion } from '../src/core/survey';
import type { Table } from '../src/core/types';

const near = (a: number, b: number, e = 1e-3) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

test('distribution tails match the standard tables', () => {
  near(chi2P(3.841, 1), 0.05, 5e-4);
  near(chi2P(5.991, 2), 0.05, 5e-4);
  near(chi2P(18.307, 10), 0.05, 5e-4);
  near(tP(2.228, 10), 0.05, 5e-4);
  near(tP(1.96, 100000), 0.05, 1e-3);
  near(fP(4.103, 2, 10), 0.05, 5e-4);
  near(tCrit95(10), 2.228, 2e-3);
  near(tCrit95(2000), 1.96);
});

test('summary, frequencies, histogram', () => {
  const s = summarize([1, 2, 3, 4, 5])!;
  near(s.mean, 3); near(s.sd, Math.sqrt(2.5)); near(s.median, 3); near(s.q1, 2); near(s.q3, 4);
  assert.equal(summarize([]), null);
  const f = frequencies(['a', 'b', 'a', 'c', 'a']);
  assert.deepEqual(f.map((x) => [x.label, x.n]), [['a', 3], ['b', 1], ['c', 1]]);
  near(f[0].pct, 60);
  assert.deepEqual(frequencies(['x', 'y'], ['y', 'x']).map((x) => x.label), ['y', 'x']);
  const m = multiFrequencies(['a;b', 'a', 'b ; c'], ';');
  assert.equal(m.respondents, 3);
  assert.deepEqual(m.rows.map((r) => [r.label, r.n]), [['a', 2], ['b', 2], ['c', 1]]);
  assert.equal(histogram([1, 2, 3, 4, 5, 6, 7, 8]).reduce((s, b) => s + b.n, 0), 8);
});

test('likert: reverse coding, top-2 box, out-of-range dropped', () => {
  const q: SurveyQuestion = { id: 'q', col: 'x', label: 'x', type: 'likert', min: 1, max: 5 };
  const r = likert(q, [5, 4, 3, 1, 9, null, '۴'])!;
  assert.equal(r.n, 5);
  near(r.mean, 3.4);
  near(r.top2, 60);
  near(r.bottom2, 20);
  const rv = likert({ ...q, reverse: true }, [5, 4, 3, 1])!;
  near(rv.mean, 3 + 0.0 + (1 + 2 + 3 + 5) / 4 - 3);
  near(rv.mean, 2.75);
});

test('NPS', () => {
  const r = nps([10, 9, 8, 7, 6, 0])!;
  assert.deepEqual([r.promoters, r.passives, r.detractors], [2, 2, 2]);
  near(r.score, 0);
  const r2 = nps([10, 10, 10, 9, 3])!;
  near(r2.score, 60);
  assert.ok(r2.ci > 0);
  assert.equal(nps(['a', null]), null);
});

test('cross-tab with chi-square', () => {
  const a: string[] = [];
  const b: string[] = [];
  const add = (x: string, y: string, n: number) => { for (let i = 0; i < n; i++) { a.push(x); b.push(y); } };
  add('m', 'yes', 10); add('m', 'no', 20); add('f', 'yes', 20); add('f', 'no', 10);
  const c = crossTab(a, b)!;
  assert.equal(c.total, 60);
  near(c.chi2, 6.667, 1e-2);
  assert.equal(c.df, 1);
  near(c.p, 0.0098, 1e-3);
  near(c.v, 1 / 3, 1e-3);
  assert.equal(c.lowExpected, 0);
  assert.equal(crossTab([null], ['x']), null);
  const same = crossTab(['a', 'a', 'b', 'b'], ['x', 'x', 'x', 'x'])!;
  assert.equal(same.df, 0);
  assert.equal(same.p, 1);
});

test('group comparison: t-test and ANOVA', () => {
  const g = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b'];
  const t = compareGroups([5, 6, 7, 6, 1, 2, 3, 2], g)!;
  assert.equal(t.test, 't');
  assert.ok(t.p < 0.001);
  assert.ok(t.effect > 2);
  const same = compareGroups([1, 2, 3, 4, 1, 2, 3, 4], g)!;
  assert.ok(same.p > 0.9);
  const g3 = ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c'];
  const an = compareGroups([1, 2, 3, 2, 3, 4, 8, 9, 10], g3)!;
  assert.equal(an.test, 'anova');
  assert.equal(an.df, 2);
  assert.equal(an.df2, 6);
  assert.ok(an.p < 0.01);
  assert.equal(compareGroups([1, 2], ['a', 'a'])!.test, null);
  assert.equal(compareGroups([], []), null);
});

test('Cronbach alpha and correlation', () => {
  const r = cronbach([[1, 2, 3, 4], [2, 3, 4, 5]])!;
  near(r.alpha, 1);
  assert.equal(r.verdict, 'excellent');
  const noisy = cronbach([[1, 2, 3, 4, 5, 3], [2, 1, 4, 3, 5, 2], [5, 3, 1, 4, 2, 3]])!;
  assert.ok(noisy.alpha < 0.7);
  assert.equal(noisy.ifDeleted.length, 3);
  assert.equal(cronbach([[1, 2, 3]]), null);
  assert.equal(cronbach([[1, null, 3], [1, 2, 3]]), null); // fewer than 3 complete respondents
  const c = pearson([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])!;
  near(c.r, 1); assert.equal(c.p, 0);
  const c2 = pearson([1, 2, 3, 4, 5, 6], [6, 5, 4, 3, 2, 2.5])!;
  assert.ok(c2.r < -0.9 && c2.p < 0.01);
  assert.equal(pearson([1, 1, 1], [1, 2, 3]), null);
});

test('word frequencies ignore stop words and count each answer once', () => {
  const w = wordFrequencies(['Great service great price', 'the service was slow', 'قیمت خوب و خدمات عالی', 'خدمات خوب']);
  assert.equal(w[0].label, 'service');
  assert.equal(w[0].n, 2);
  assert.ok(!w.some((x) => x.label === 'the' || x.label === 'و'));
  assert.equal(w.find((x) => x.label === 'great')!.n, 1);
  assert.equal(w.find((x) => x.label === 'خدمات')!.n, 2);
});

const table: Table = {
  name: 'resp',
  columns: [
    { name: 'id', type: 'integer' }, { name: 'gender', type: 'text' }, { name: 'satisfaction', type: 'integer' },
    { name: 'recommend', type: 'integer' }, { name: 'channels', type: 'text' }, { name: 'comment', type: 'text' }, { name: 'age', type: 'integer' },
  ],
  rows: [
    [1, 'F', 5, 10, 'web;app', 'very nice service and fast delivery of everything I ordered', 31],
    [2, 'M', 4, 9, 'web', 'good overall but the packaging could be better next time for sure', 45],
    [3, 'F', 2, 3, 'app;store', 'slow support team, nobody answered my questions for three days', 28],
    [4, 'M', 3, 7, 'store', 'average experience, nothing special to mention about the product', 52],
    [5, 'F', 5, 10, 'web;store', 'excellent quality, will definitely order again and recommend to friends', 39],
    [6, 'M', 1, 0, 'app', 'terrible, the item arrived broken and the refund took a very long time', 61],
  ],
};

test('detectQuestions guesses types from the data', () => {
  let i = 0;
  const qs = detectQuestions(table, () => 'q' + ++i);
  const by = Object.fromEntries(qs.map((q) => [q.col, q]));
  assert.equal(by.id.type, 'skip');
  assert.equal(by.gender.type, 'single');
  assert.equal(by.satisfaction.type, 'likert');
  assert.equal(by.satisfaction.max, 5);
  assert.equal(by.recommend.type, 'nps');
  assert.equal(by.channels.type, 'multi');
  assert.equal(by.comment.type, 'text');
  assert.equal(by.age.type, 'number');
});

test('respondent filter and category helpers', () => {
  const sv: Survey = { id: 's', name: 's', table: 'resp', questions: [], filter: { col: 'gender', values: ['F'] } };
  assert.deepEqual(respondentRows(table, sv), [0, 2, 4]);
  assert.deepEqual(respondentRows(table, { ...sv, filter: undefined }).length, 6);
  assert.deepEqual(respondentRows(table, { ...sv, filter: { col: 'nope', values: ['x'] } }).length, 6);
  const q: SurveyQuestion = { id: 'q', col: 'recommend', label: 'r', type: 'nps' };
  assert.deepEqual(categories(q, [10, 8, 2, null, 11]), ['promoter', 'passive', 'detractor', null, null]);
});

import { summaryTable } from '../src/core/survey';
import { sampleSurveyTable } from '../scripts/samples/surveySample';

test('sample survey is detected sensibly and summarised', () => {
  for (const lang of ['en', 'fa'] as const) {
    const t = sampleSurveyTable(lang);
    assert.equal(t.rows.length, 140);
    let i = 0;
    const qs = detectQuestions(t, () => 'q' + ++i);
    assert.deepEqual(qs.map((q) => q.type), ['skip', 'single', 'number', 'single', 'likert', 'likert', 'likert', 'likert', 'ordinal', 'nps', 'likert', 'ordinal', 'multi', 'text']);
    const sv: Survey = { id: 's', name: 'x', table: t.name, questions: qs };
    const st = summaryTable(sv, t, { question: 'Q', type: 'T', option: 'O', n: 'N', pct: 'P', mean: 'M', sd: 'S' });
    assert.ok(st.rows.length > 20);
    assert.ok(st.rows.every((r) => r.length === 7));
    const nps = st.rows.find((r) => r[1] === 'nps' && r[2] === 'NPS');
    assert.ok(nps && typeof nps[5] === 'number');
  }
  const a = sampleSurveyTable('en');
  const b = sampleSurveyTable('en');
  assert.deepEqual(a.rows, b.rows);
});

import {
  compositeScores, defaultScores, letterScores, matchPreset, normalizedValues, numericValues, ordinal, presetScores, quizScores, scoreKey,
  scoreOrder, validateResponses, categoryOrder,
} from '../src/core/survey';
import type { SurveyCheck } from '../src/core/survey';

const ord = (scores: Record<string, number>, extra: Partial<SurveyQuestion> = {}): SurveyQuestion => ({ id: 'o', col: 'x', label: 'x', type: 'ordinal', scores, ...extra });

test('labelled answers (low / medium / high) become scores in the right order', () => {
  const m = matchPreset(['زیاد', 'کم', 'متوسط', 'کم'])!;
  assert.equal(m.id, 'level3');
  assert.deepEqual(m.scores, { زیاد: 3, کم: 1, متوسط: 2 });
  const q = ord(m.scores);
  assert.deepEqual(scoreOrder(q), ['کم', 'متوسط', 'زیاد']);
  const r = ordinal(q, ['زیاد', 'کم', 'متوسط', 'کم', 'زیاد', 'زیاد', null])!;
  assert.equal(r.n, 6);
  assert.deepEqual(r.dist.map((d) => d.label), ['کم', 'متوسط', 'زیاد']);
  near(r.mean, (3 + 1 + 2 + 1 + 3 + 3) / 6);
  near(r.top2, (100 * 4) / 6); // medium + high: 3, 2, 3, 3 of 6
  assert.deepEqual(categoryOrder(q), ['کم', 'متوسط', 'زیاد']);
  // Arabic/Persian letter variants and case/space differences still match
  assert.equal(scoreKey(q, '  زياد '), 'زیاد');
  assert.equal(scoreKey(ord({ Good: 4 }), 'good'), 'Good');
});

test('bad / neutral / good / excellent and English agreement scales', () => {
  const q = matchPreset(['Bad', 'Neutral', 'Good', 'Excellent', 'good'])!;
  assert.equal(q.id, 'quality5');
  assert.deepEqual([q.scores.Bad, q.scores.Neutral, q.scores.Good, q.scores.Excellent], [2, 3, 4, 5]);
  assert.equal(matchPreset(['Strongly agree', 'Agree', 'Disagree'])!.id, 'agree5');
  assert.equal(matchPreset(['red', 'green']), null);
  assert.equal(matchPreset(['yes', 'no'])!.scores.yes, 1); // yes/no is 0/1
  assert.equal(presetScores('yesno', ['no', 'yes'])!.no, 0);
  assert.equal(presetScores('level3', ['low', 'weird']), null);
});

test('letters, unequal weights and quiz answers', () => {
  assert.deepEqual(letterScores(['b', 'a', 'd', 'c'], false), { a: 1, b: 2, c: 3, d: 4 });
  assert.deepEqual(letterScores(['b', 'a', 'd', 'c'], true), { a: 4, b: 3, c: 2, d: 1 });
  assert.deepEqual(quizScores(['a', 'b', 'c', 'B'], ['b']), { a: 0, b: 1, c: 0, B: 1 });
  assert.deepEqual(defaultScores(['z', 'a']), { a: 1, z: 2 });
  const w = ord({ a: 10, b: 3, c: 0 }); // options with very different weights
  const r = ordinal(w, ['a', 'b', 'b', 'c'])!;
  near(r.mean, 4);
  assert.deepEqual(numericValues(w, ['a', 'zzz', 'c']), [10, null, 0]);
  assert.deepEqual(numericValues({ ...w, reverse: true }, ['a', 'c']), [0, 10]);
  assert.deepEqual(normalizedValues(w, ['a', 'b', 'c']), [1, 0.3, 0]);
  const g = categories(w, ['a', 'x', 'B']);
  assert.deepEqual(g, ['a', null, 'b']);
});

test('weighted composite score is on a common 0-100 scale', () => {
  const t: Table = { name: 't', columns: [{ name: 'a', type: 'integer' }, { name: 'b', type: 'text' }, { name: 'c', type: 'integer' }], rows: [[5, 'good', 10], [1, 'bad', 0], [3, null, null], [null, null, 5]] };
  const qa: SurveyQuestion = { id: '1', col: 'a', label: 'a', type: 'likert', min: 1, max: 5 };
  const qb: SurveyQuestion = { id: '2', col: 'b', label: 'b', type: 'ordinal', scores: { bad: 1, good: 3 }, weight: 2 };
  const qc: SurveyQuestion = { id: '3', col: 'c', label: 'c', type: 'nps' };
  const c = compositeScores(t, [0, 1, 2, 3], [qa, qb, qc]);
  near(c[0]!, 100);
  near(c[1]!, 0);
  assert.equal(c[2], null); // only a answered: weight 1 of 4 → below half of the weight
  assert.equal(c[3], null);
});

test('verification rules flag trap, inconsistent, straight-line and logic breakers', () => {
  const t: Table = {
    name: 'v',
    columns: [{ name: 'trap', type: 'text' }, { name: 'q1', type: 'integer' }, { name: 'q1r', type: 'integer' }, { name: 'g1', type: 'integer' }, { name: 'g2', type: 'integer' }, { name: 'g3', type: 'integer' }, { name: 'uses', type: 'text' }, { name: 'rate', type: 'integer' }],
    rows: [
      ['agree', 5, 1, 4, 2, 5, 'yes', 4], // fine (q1r is reverse-worded: 5 ↔ 1)
      ['agree', 5, 5, 3, 3, 3, 'no', 3], // inconsistent, straight-lined, rated although "no"
      ['disagree', 4, 2, 1, 5, 2, 'no', null], // failed the trap
      [null, 3, 3, 2, 4, 1, 'yes', null], // no answer to the trap; yes but did not rate
    ],
  };
  const q = (id: string, col: string, extra: Partial<SurveyQuestion> = {}): SurveyQuestion => ({ id, col, label: col, type: 'likert', min: 1, max: 5, ...extra });
  const checks: SurveyCheck[] = [
    { id: 'c1', kind: 'attention', q: 'trap', expected: 'Agree' },
    { id: 'c2', kind: 'consistency', a: 'q1', b: 'q1r', tol: 1 },
    { id: 'c3', kind: 'straight', qs: ['g1', 'g2', 'g3'] },
    { id: 'c4', kind: 'logic', a: 'uses', aValues: ['No'], b: 'rate', mode: 'empty' },
    { id: 'c5', kind: 'logic', a: 'uses', aValues: ['yes'], b: 'rate', mode: 'answered' },
  ];
  const sv: Survey = { id: 's', name: 's', table: 'v', checks, questions: [q('trap', 'trap', { type: 'single' }), q('q1', 'q1'), q('q1r', 'q1r', { reverse: true }), q('g1', 'g1'), q('g2', 'g2'), q('g3', 'g3'), q('uses', 'uses', { type: 'single' }), q('rate', 'rate')] };
  const r = validateResponses(t, sv);
  const by = Object.fromEntries(r.results.map((x) => [x.check.id, x.failed]));
  assert.deepEqual(by.c1, [2, 3]);
  assert.deepEqual(by.c2, [1]); // 5 vs reversed 5→1: differs by 4 points; row 2: 4 vs reversed(2)=4 → ok; row 3: 3 vs 3 → ok
  assert.deepEqual(by.c3, [1]);
  assert.deepEqual(by.c4, [1]);
  assert.deepEqual(by.c5, [3]);
  assert.deepEqual(r.failed, [1, 2, 3]);
  assert.deepEqual(respondentRows(t, sv), [0, 1, 2, 3]);
  assert.deepEqual(respondentRows(t, { ...sv, excludeFailed: true }), [0]);
  assert.deepEqual(validateResponses(t, { ...sv, checks: undefined }).failed, []);
});

import { blankTable, compareEntries, duplicateIds, entryText, invalidCells, optionsOf, parseEntry, presetLabels } from '../src/core/survey';

test('typing codes from a paper form', () => {
  const lk: SurveyQuestion = { id: 'a', col: 'a', label: 'a', type: 'likert', min: 1, max: 5 };
  assert.deepEqual(parseEntry(lk, '4', []), { ok: true, value: 4 });
  assert.deepEqual(parseEntry(lk, '۳', []), { ok: true, value: 3 }); // Persian digit
  assert.deepEqual(parseEntry(lk, '', []), { ok: true, value: null });
  assert.deepEqual(parseEntry(lk, '6', []), { ok: false, error: 'range' });
  assert.deepEqual(parseEntry(lk, '3.5', []), { ok: false, error: 'range' });
  assert.deepEqual(parseEntry(lk, 'x', []), { ok: false, error: 'number' });
  assert.deepEqual(parseEntry({ ...lk, type: 'nps' }, '10', []), { ok: true, value: 10 });
  assert.deepEqual(parseEntry({ ...lk, type: 'nps' }, '11', []), { ok: false, error: 'range' });
  const single: SurveyQuestion = { id: 's', col: 's', label: 's', type: 'single', options: ['Red', 'Green', 'Blue'] };
  const so = optionsOf(single);
  assert.deepEqual(parseEntry(single, '2', so), { ok: true, value: 'Green' });
  assert.deepEqual(parseEntry(single, 'blue', so), { ok: true, value: 'Blue' });
  assert.deepEqual(parseEntry(single, '4', so), { ok: false, error: 'option' });
  const letters: SurveyQuestion = { id: 'l', col: 'l', label: 'l', type: 'ordinal', scores: { a: 4, b: 3, c: 2, d: 1 } };
  assert.deepEqual(optionsOf(letters), ['d', 'c', 'b', 'a']); // by score, lowest first
  assert.deepEqual(parseEntry(letters, 'a', optionsOf(letters)), { ok: true, value: 'a' }); // a letter is a label before it is a code
  const multi: SurveyQuestion = { id: 'm', col: 'm', label: 'm', type: 'multi', options: ['Web', 'App', 'Store', 'Phone'], sep: ';' };
  const mo = optionsOf(multi);
  assert.deepEqual(parseEntry(multi, '13', mo), { ok: true, value: 'Web;Store' });
  assert.deepEqual(parseEntry(multi, '1, 2 4', mo), { ok: true, value: 'Web;App;Phone' });
  assert.deepEqual(parseEntry(multi, '1 1 2', mo), { ok: true, value: 'Web;App' });
  assert.deepEqual(parseEntry(multi, 'app', mo), { ok: true, value: 'App' });
  assert.deepEqual(parseEntry(multi, '5', mo), { ok: false, error: 'option' });
  // editing an existing row shows the codes again
  assert.equal(entryText(single, 'Blue', so), '3');
  assert.equal(entryText(multi, 'Web;Store', mo), '1 3');
  assert.equal(entryText(lk, 4, []), '4');
  assert.deepEqual(parseEntry(multi, '10', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']), { ok: true, value: 'j' }); // ten options: "10" is option 10
});

test('typing mistakes already in the table are found', () => {
  const t: Table = { name: 't', columns: [{ name: 'no', type: 'integer' }, { name: 'a', type: 'integer' }, { name: 'b', type: 'text' }, { name: 'c', type: 'text' }], rows: [[1, 5, 'Red', 'x;y'], [2, 55, 'Pink', 'x;z'], [2, 3, 'Blue', 'x']] };
  const qs: SurveyQuestion[] = [
    { id: '1', col: 'a', label: 'a', type: 'likert', min: 1, max: 5 },
    { id: '2', col: 'b', label: 'b', type: 'single', options: ['Red', 'Blue'] },
    { id: '3', col: 'c', label: 'c', type: 'multi', options: ['x', 'y'] },
  ];
  const bad = invalidCells(t, { id: 's', name: 's', table: 't', questions: qs });
  assert.deepEqual(bad.map((b) => [b.row, b.q.col, b.reason]), [[1, 'a', 'range'], [1, 'b', 'option'], [1, 'c', 'option']]);
  assert.deepEqual(duplicateIds(t, 'no').map((d) => [d.value, d.rows]), [['2', [1, 2]]]);
});

test('double entry compares by form number', () => {
  const cols = [{ name: 'no', type: 'integer' as const }, { name: 'a', type: 'integer' as const }, { name: 'b', type: 'text' as const }];
  const A: Table = { name: 'A', columns: cols, rows: [[1, 5, 'x'], [2, 3, 'y'], [3, 1, 'z']] };
  const B: Table = { name: 'B', columns: cols, rows: [[2, 3, 'Y'], [1, 4, 'x'], [9, 1, 'q']] };
  const r = compareEntries(A, B, 'no');
  assert.equal(r.compared, 2);
  assert.deepEqual(r.mismatches.map((m) => [m.col, m.a, m.b, m.rowA, m.rowB]), [['a', '5', '4', 0, 1]]); // 'y' vs 'Y' counts as equal
  assert.deepEqual(r.onlyA, [2]);
  assert.deepEqual(r.onlyB, [2]);
  const byOrder = compareEntries(A, { ...B, rows: [[1, 5, 'x'], [2, 2, 'y']] });
  assert.equal(byOrder.compared, 2);
  assert.equal(byOrder.mismatches.length, 1); // without an id column rows are paired by order; only 'a' of the second form differs
  assert.deepEqual(byOrder.onlyA, [2]);
});

test('a questionnaire designed from scratch gets a blank table', () => {
  const t = blankTable('forms', 'Form no.', [{ id: '1', col: 'Q1', label: 'Q1', type: 'likert' }, { id: '2', col: 'Q2', label: 'Q2', type: 'number' }, { id: '3', col: 'Q3', label: 'Q3', type: 'ordinal' }]);
  assert.deepEqual(t.columns.map((c) => c.type), ['integer', 'integer', 'real', 'text']);
  assert.equal(t.rows.length, 0);
  assert.deepEqual(presetLabels('level3', 'en'), ['Low', 'Medium', 'High']);
  assert.deepEqual(presetLabels('level3', 'fa'), ['کم', 'متوسط', 'زیاد']);
  assert.deepEqual(presetLabels('quality5', 'fa')!.length, 5);
});

import { autoMapping, buildResultTables, planImport, validRows, validateDesign } from '../src/core/surveyIo';
import { surveyPrintHtml } from '../src/core/surveyPrint';

const lab = { score: 'Score', scoreOf: (l: string) => `${l} (score)`, head: { question: 'Q', type: 'T', option: 'O', n: 'N', pct: 'P', mean: 'M', sd: 'S' } };

test('design validation catches what would make a paper form unusable', () => {
  const sv: Survey = { id: 's', name: 's', table: 't', questions: [
    { id: '1', col: 'a', label: 'Colour', type: 'single', options: ['Red'] },
    { id: '2', col: 'b', label: ' ', type: 'likert', min: 5, max: 5 },
    { id: '3', col: 'c', label: 'Colour', type: 'multi', options: ['a;b', 'c'] },
    { id: '4', col: 'd', label: 'Fine', type: 'single', options: ['Yes', 'No'] },
  ] };
  const keys = validateDesign(sv).map((i) => `${i.key}:${i.qId ?? ''}`).sort();
  assert.deepEqual(keys, ['badScale:2', 'dupLabel:3', 'emptyLabel:2', 'fewOptions:1', 'sepInOption:3'].sort());
  assert.equal(validateDesign({ ...sv, questions: [sv.questions[3]] }).length, 0);
  assert.deepEqual(validateDesign({ ...sv, questions: [] }).map((i) => i.key), ['noQuestions']);
});

test('printed form lists numbered questions, option codes and a form-number box', () => {
  const sv: Survey = { id: 's', name: 'Cust <survey>', table: 't', intro: 'Please answer all', questions: [
    { id: '0', col: 'no', label: 'Form no.', type: 'skip' },
    { id: '1', col: 'a', label: 'Colour?', type: 'single', options: ['Red', 'Green & blue'] },
    { id: '2', col: 'b', label: 'Rate us', type: 'likert', min: 1, max: 5, anchors: ['Poor', 'Great'] },
    { id: '3', col: 'c', label: 'Channels', type: 'multi', options: ['Web', 'App'] },
    { id: '4', col: 'd', label: 'Comment', type: 'text' },
  ] };
  const h = surveyPrintHtml(sv, { lang: 'en', codes: true });
  assert.ok(h.includes('Cust &lt;survey&gt;'));
  assert.ok(h.includes('Green &amp; blue'));
  assert.ok(h.includes('<b>1.</b> Colour?') && h.includes('<b>4.</b> Comment'));
  assert.ok(!h.includes('Form no.</div></section>')); // the skip question is not printed as a question
  assert.equal((h.match(/class="cell"/g) ?? []).length, 5);
  assert.ok(h.includes('Poor') && h.includes('Tick all that apply') && h.includes('Please answer all'));
  assert.ok(h.includes('<span class="code">2</span><span>Green &amp; blue</span>'));
  assert.ok(!surveyPrintHtml(sv, { lang: 'en', codes: false }).includes('class="code"'));
  const fa = surveyPrintHtml(sv, { lang: 'fa', codes: true });
  assert.ok(fa.includes('dir="rtl"') && fa.includes('شمارهٔ فرم'));
});

test('importing coded data from another place', () => {
  const sv: Survey = { id: 's', name: 's', table: 'T', idCol: 'no', questions: [
    { id: '0', col: 'no', label: 'no', type: 'skip' },
    { id: '1', col: 'colour', label: 'Colour', type: 'single', options: ['Red', 'Green', 'Blue'] },
    { id: '2', col: 'rate', label: 'Rate', type: 'likert', min: 1, max: 5 },
    { id: '3', col: 'ch', label: 'Channels', type: 'multi', options: ['Web', 'App', 'Store'] },
    { id: '4', col: 'lvl', label: 'Level', type: 'ordinal', scores: { Low: 1, High: 2 } },
  ] };
  const target: Table = { name: 'T', columns: [{ name: 'no', type: 'integer' }, { name: 'colour', type: 'text' }, { name: 'rate', type: 'integer' }, { name: 'ch', type: 'text' }, { name: 'lvl', type: 'text' }], rows: [] };
  const src: Table = { name: 'X', columns: [{ name: 'No', type: 'integer' }, { name: 'COLOUR', type: 'text' }, { name: 'rate', type: 'integer' }, { name: 'ch', type: 'text' }, { name: 'Level', type: 'text' }], rows: [
    [1, 2, 4, '13', 2], [2, 'blue', 5, 'Web;App', 'low'], [3, 9, 4, '1', 1], [4, 1, 7, '2', 'High'], [5, null, null, null, null],
  ] };
  const map = autoMapping(src, sv);
  assert.deepEqual(map, { '0': 'No', '1': 'COLOUR', '2': 'rate', '3': 'ch', '4': 'Level' });
  const skip = planImport(src, sv, target, map, true);
  assert.deepEqual(skip.rows, [[1, 'Green', 4, 'Web;Store', 'High'], [2, 'Blue', 5, 'Web;App', 'Low'], [5, null, null, null, null]]);
  assert.deepEqual(skip.skipped, [2, 3]);
  assert.deepEqual(skip.problems.map((p) => [p.srcRow, p.q.col, p.error]), [[2, 'colour', 'option'], [3, 'rate', 'range']]);
  const keep = planImport(src, sv, target, map, false);
  assert.equal(keep.rows.length, 5);
  assert.deepEqual(keep.rows[2], [3, null, 4, 'Web', 'Low']); // unreadable answer left empty, the rest kept
  assert.deepEqual(autoMapping({ ...src, columns: [{ name: 'z1', type: 'text' }, { name: 'z2', type: 'text' }, { name: 'z3', type: 'text' }, { name: 'z4', type: 'text' }, { name: 'z5', type: 'text' }] }, sv)['2'], 'z3'); // same count → by position
});

test('validated result tables hold only clean respondents, decoded, with scores', () => {
  const sv: Survey = { id: 's', name: 'My survey', table: 'T', idCol: 'no', checks: [{ id: 'c', kind: 'attention', q: '5', expected: 'agree' }], questions: [
    { id: '0', col: 'no', label: 'Form no.', type: 'skip' },
    { id: '1', col: 'rate', label: 'Rate', type: 'likert', min: 1, max: 5 },
    { id: '2', col: 'lvl', label: 'Level', type: 'ordinal', scores: { Low: 1, Mid: 2, High: 3 } },
    { id: '3', col: 'colour', label: 'Colour', type: 'single', options: ['Red', 'Blue'] },
    { id: '4', col: 'note', label: 'Note', type: 'text' },
    { id: '5', col: 'trap', label: 'Trap', type: 'single', options: ['agree', 'disagree'] },
  ] };
  const t: Table = { name: 'T', columns: ['no', 'rate', 'lvl', 'colour', 'note', 'trap'].map((n, i) => ({ name: n, type: i === 0 || i === 1 ? 'integer' as const : 'text' as const })), rows: [
    [1, 5, 'High', 'Red', 'ok', 'agree'],
    [2, 4, 'Low', 'Blue', null, 'disagree'], // fails the trap
    [3, 9, 'Mid', 'Red', null, 'agree'], // 9 is off the scale
    [4, 2, 'Mid', 'Blue', 'fine', 'agree'],
  ] };
  const vr = validRows(t, sv);
  assert.deepEqual(vr.valid, [0, 3]);
  assert.deepEqual(vr.failedRules, [1]);
  assert.deepEqual(vr.badAnswers, [2]);
  const r = buildResultTables(sv, t, lab);
  assert.equal(r.results.name, 'My_survey_results');
  assert.equal(r.summary.name, 'My_survey_summary');
  assert.deepEqual(r.results.columns.map((c) => c.name), ['Form no.', 'Rate', 'Level', 'Level (score)', 'Colour', 'Note', 'Trap', 'Score']);
  assert.deepEqual(r.results.rows.map((x) => x[0]), [1, 4]);
  assert.deepEqual(r.results.rows[0].slice(0, 4), [1, 5, 'High', 3]);
  assert.equal(r.results.rows[1][7], ((2 - 1) / 4 + (2 - 1) / 2) / 2 * 100); // mean of the 0–1 scores, ×100
  assert.equal(r.counts.all, 4);
  assert.ok(r.summary.rows.every((row) => row[0] !== 'Form no.'));
  const n = r.summary.rows.find((row) => row[0] === 'Rate' && row[2] === 'Σ');
  assert.equal(n![3], 2); // only the two clean respondents
  // the analysis view agrees when "leave out invalid respondents" is on
  assert.deepEqual(respondentRows(t, { ...sv, excludeFailed: true }), [0, 3]);
});

import { pickableTables, rawSurveyTables, resultLabels, sameTable } from '../src/core/surveyIo';
test('raw tables of published surveys are hidden from pickers', () => {
  const tb = (name: string) => ({ name, columns: [], rows: [] }) as never;
  const svs = [{ id: 'a', name: 'a', table: 'raw', questions: [], published: { results: 'raw_results', summary: 'raw_summary', n: 1, held: 0 } }, { id: 'b', name: 'b', table: 'draft', questions: [] }] as never[];
  assert.deepEqual([...rawSurveyTables(svs)], ['raw']);
  assert.deepEqual(pickableTables([tb('raw'), tb('raw_results'), tb('draft')], svs).map((x: { name: string }) => x.name), ['raw_results', 'draft']);
  assert.equal(resultLabels('fa').score, 'نمره (۰ تا ۱۰۰)');
  assert.equal(sameTable(undefined, tb('x')), false);
});

import { surveyDashboard } from '../src/core/surveyDash';
import { multiColumn, npsColumn, npsGroupColumn } from '../src/core/surveyIo';
test('one-click dashboard: KPIs, a chart per question, NPS helper column', () => {
  const t = sampleSurveyTable('en', 60);
  let k = 0; const qs = detectQuestions(t, () => 'q' + ++k);
  const sv = { id: 's', name: 'S', table: t.name, questions: qs, excludeFailed: false } as never as Survey;
  const lab = resultLabels('en');
  const built = buildResultTables(sv, t, lab);
  const nq = sv.questions.find((q) => q.type === 'nps');
  if (nq) {
    const col = built.results.columns.findIndex((c) => c.name === npsColumn(nq));
    assert.ok(col >= 0);
    assert.ok(built.results.rows.every((r) => r[col] === null || [100, 0, -100].includes(r[col] as number)));
  }
  const d = surveyDashboard(sv, built.results, built.summary, lab, { respondents: 'R', score: 'S', nps: 'NPS', by: (q) => q, summary: 'Sum', dash: 'D' });
  assert.ok(d.dashboard.widgets.length >= 5);
  assert.ok(d.dashboard.widgets.every((w) => w.queryId && d.queries.some((q) => q.id === w.queryId)));
  assert.ok(d.dashboard.widgets.some((w) => w.type === 'kpi' && w.agg === 'count'));
  assert.ok(d.dashboard.widgets.some((w) => w.type === 'table'));
});

import { categoryData } from '../src/core/chartData';
test('categoryData follows a fixed order and shows missing scale points as 0', () => {
  const rows = [['3'], ['1'], ['3'], ['x']] as never[][];
  const d = categoryData({ columns: ['q'] }, rows, { x: 'q', y: ['q'], agg: 'count', sort: 'none', limit: 0, order: ['1', '2', '3'] });
  assert.deepEqual(d.categories, ['1', '2', '3', 'x']);
  assert.deepEqual(d.series[0].values, [1, 0, 2, 1]);
});

test('results table: 0/1 columns per multiple-choice option and an NPS group column', () => {
  const t = sampleSurveyTable('en', 60);
  let k = 0; const qs = detectQuestions(t, () => 'q' + ++k);
  const sv = { id: 's', name: 'S', table: t.name, questions: qs } as never as Survey;
  const built = buildResultTables(sv, t, resultLabels('en'));
  const multi = sv.questions.find((q) => q.type === 'multi')!;
  const cols = built.results.columns.map((c) => c.name);
  const opt = optionsOf(multi, t);
  assert.ok(opt.length > 1 && opt.every((o) => cols.includes(multiColumn(multi, o))));
  const i = cols.indexOf(multiColumn(multi, opt[0]));
  assert.ok(built.results.rows.every((r) => r[i] === null || r[i] === 0 || r[i] === 1));
  const nq = sv.questions.find((q) => q.type === 'nps')!;
  const g = built.results.rows.map((r) => r[cols.indexOf(npsGroupColumn(nq))]);
  assert.ok(g.every((x) => x === null || ['Detractors', 'Passives', 'Promoters'].includes(x as string)));
});

import { compareGroups as cmpG, crossTab as xt, effN, frequencies as freq, likert as lik, nps as npsF, respondentWeights, summarize as sumz, wMean, wVar } from '../src/core/survey';
test('weighted statistics reduce to the unweighted ones when weights are equal', () => {
  const v = [1, 2, 3, 4, 10];
  const a = sumz(v)!;
  const b = sumz(v, [1, 1, 1, 1, 1])!;
  assert.ok(Math.abs(a.mean - b.mean) < 1e-9 && Math.abs(a.sd - b.sd) < 1e-9 && Math.abs(a.ci - b.ci) < 1e-9);
  assert.equal(effN([2, 2, 2, 2]), 4);
  assert.ok(effN([1, 1, 1, 9]) < 4);
});
test('weighted mean, variance, frequencies and NPS', () => {
  assert.equal(wMean([1, 3], [3, 1]), 1.5);
  assert.ok(Math.abs(wVar([1, 3], [1, 1]) - 2) < 1e-9);
  const f = freq(['a', 'a', 'b'], undefined, [1, 1, 2]);
  assert.equal(f.find((x) => x.label === 'b')!.pct, 50);
  assert.equal(f.find((x) => x.label === 'a')!.n, 2);
  const r = npsF([10, 10, 0, 8], [1, 1, 2, 0])!; // weighted: promoters 2 of 4, detractors 2 of 4
  assert.equal(r.pP, 50); assert.equal(r.pD, 50); assert.equal(r.score, 0); assert.equal(r.n, 4);
  const q = { id: 'q', col: 'q', label: 'q', type: 'likert' } as never as SurveyQuestion;
  const l = lik(q, [1, 5], [3, 1])!;
  assert.equal(l.mean, 2);
});
test('weighted cross-tab keeps the total and corrects chi-square by the design effect', () => {
  const a = ['x', 'x', 'y', 'y', 'x', 'y'], b = ['u', 'v', 'u', 'v', 'u', 'v'];
  const plain = xt(a, b)!;
  const same = xt(a, b, undefined, undefined, [1, 1, 1, 1, 1, 1])!;
  assert.ok(Math.abs(plain.chi2 - same.chi2) < 1e-9);
  const w = xt(a, b, undefined, undefined, [5, 1, 1, 1, 1, 1])!;
  assert.ok(Math.abs(w.total - 6) < 1e-9);
  const groups = cmpG([1, 2, 3, 4, 5, 6], ['g', 'g', 'g', 'h', 'h', 'h'], [1, 1, 1, 1, 1, 1])!;
  assert.deepEqual(groups.groups.map((g) => g.n), [3, 3]);
});
test('raking reaches the population shares; the trim caps weights; a weight column is used as is', () => {
  const t: Table = { name: 'r', columns: [{ name: 'sex', type: 'text' }, { name: 'age', type: 'text' }, { name: 'w', type: 'real' }], rows: [] };
  // sample: 80 women / 20 men; 50 young / 50 old, independent
  for (let i = 0; i < 100; i++) t.rows.push([i < 80 ? 'F' : 'M', i % 2 ? 'Y' : 'O', i < 50 ? 2 : 1]);
  const sv = { id: 's', name: 's', table: 'r', questions: [], weights: { margins: [{ col: 'sex', targets: { F: 50, M: 50 } }, { col: 'age', targets: { Y: 70, O: 30 } }] } } as never as Survey;
  const info = respondentWeights(t, sv)!;
  const share = (col: number, v: string) => info.w.reduce((a, x, i) => a + (t.rows[i][col] === v ? x : 0), 0) / info.w.reduce((a, x) => a + x, 0);
  assert.ok(Math.abs(share(0, 'F') - 0.5) < 1e-4 && Math.abs(share(1, 'Y') - 0.7) < 1e-4);
  assert.ok(info.converged && info.deff > 1 && Math.abs(info.w.reduce((a, x) => a + x, 0) - 100) < 1e-6);
  const capped = respondentWeights(t, { ...sv, weights: { ...sv.weights!, trim: 1.5 } })!;
  assert.ok(capped.max <= 1.5 * 1.0001 * (capped.w.reduce((a, x) => a + x, 0) / capped.w.length) + 1e-6 || capped.max < info.max);
  const col = respondentWeights(t, { ...sv, weights: { col: 'w' } })!;
  assert.ok(Math.abs(col.w[0] / col.w[99] - 2) < 1e-9);
  assert.equal(respondentRows(t, { ...sv, weights: { col: 'w' } }).length, 100);
  t.rows[3][2] = 0;
  assert.equal(respondentRows(t, { ...sv, weights: { col: 'w' } }).length, 99);
});

test('published results carry the weight column and dashboard widgets use it as their weight', () => {
  const t = sampleSurveyTable('en', 80);
  let k = 0; const qs = detectQuestions(t, () => 'q' + ++k);
  const g = qs.find((q) => q.type === 'single')!;
  const vals = [...new Set(t.rows.map((r) => String(r[t.columns.findIndex((c) => c.name === g.col)])))];
  const sv = { id: 's', name: 'S', table: t.name, questions: qs, weights: { margins: [{ col: g.col, targets: Object.fromEntries(vals.map((v, i) => [v, i === 0 ? 70 : 30 / Math.max(1, vals.length - 1)])) }] } } as never as Survey;
  const lab = resultLabels('en');
  const built = buildResultTables(sv, t, lab);
  const wi = built.results.columns.findIndex((c) => c.name === 'Weight');
  assert.ok(wi >= 0);
  const mean = built.results.rows.reduce((a, r) => a + (r[wi] as number), 0) / built.results.rows.length;
  assert.ok(Math.abs(mean - 1) < 0.01);
  const d = surveyDashboard(sv, built.results, built.summary, lab, { respondents: 'R', score: 'S', nps: 'NPS', by: (q) => q, summary: 'Sum', dash: 'D' });
  assert.ok(d.dashboard.widgets.some((w) => w.weight === 'Weight' && w.agg === 'count'));
  assert.ok(d.dashboard.widgets.some((w) => w.type === 'kpi' && w.agg === 'avg' && w.weight === 'Weight'));
});

import { combineW, kpiValue } from '../src/core/chartData';
import { pivotData } from '../src/core/pivot';
test('dashboard weighting: count = Σw, sum = Σw·x, avg = Σw·x / Σw (charts, pivots, KPIs)', () => {
  assert.equal(combineW([1, 1, 1], [1, 2, 3], 'count'), 6);
  assert.equal(combineW([10, 20], [1, 3], 'sum'), 70);
  assert.equal(combineW([10, 20], [1, 3], 'avg'), 17.5);
  assert.equal(combineW([10, 20], undefined, 'avg'), 15);
  const res = { columns: ['g', 'x', 'w'] };
  const rows = [['a', 10, 1], ['a', 20, 3], ['b', 5, 2]] as never[][];
  const d = categoryData(res, rows, { x: 'g', y: ['x'], agg: 'avg', sort: 'none', limit: 0, weight: 'w' });
  assert.deepEqual(d.series[0].values, [17.5, 5]);
  const c = categoryData(res, rows, { x: 'g', y: ['x'], agg: 'count', sort: 'none', limit: 0, weight: 'w' });
  assert.deepEqual(c.series[0].values, [4, 2]);
  assert.equal(kpiValue(res, rows, 'x', 'avg', 'w'), (10 + 60 + 10) / 6);
  assert.equal(kpiValue(res, rows, 'x', 'count', 'w'), 6);
  const p = pivotData(res, rows, { rowField: 'g', valueField: 'x', agg: 'avg', weightField: 'w' });
  assert.equal(p.cells[0][0], 17.5);
  assert.ok(Math.abs((p.grandTotal ?? 0) - 80 / 6) < 1e-9);
  const plain = categoryData(res, rows, { x: 'g', y: ['x'], agg: 'avg', sort: 'none', limit: 0 });
  assert.deepEqual(plain.series[0].values, [15, 5]);
});

import { numOfName } from '../src/views/SurveyScan';
test('form number from a scan file name', () => {
  assert.equal(numOfName('form_012.jpg'), 12);
  assert.equal(numOfName('scan 3 (final).png'), 3);
  assert.equal(numOfName('فرم۱۷.jpg'), 17);
  assert.equal(numOfName('page.jpg'), null);
  assert.equal(numOfName('batch2_form45.png'), 45);
});

import { barChartImg, surveyReportHtml } from '../src/core/surveyReport';
test('survey report: sections, tables, SVG charts, both languages, weights', () => {
  for (const lang of ['en', 'fa'] as const) {
    const t = sampleSurveyTable(lang, 80);
    let k = 0; const qs = detectQuestions(t, () => 'q' + ++k);
    const sv = { id: 's', name: 'S', table: t.name, questions: qs, excludeFailed: false } as never as Survey;
    const h = surveyReportHtml(sv, t, lang, new Date(2026, 10, 13));
    assert.match(h, /<h1/); assert.match(h, /<h2/); assert.match(h, /<table/);
    assert.ok((h.match(/<img[^>]+data:image\/svg\+xml/g) || []).length >= 3);
    assert.ok(!/NaN|undefined|Infinity/.test(h.replace(/<img[^>]*>/g, '')), 'no NaN/undefined in text');
    assert.equal(h, surveyReportHtml(sv, t, lang, new Date(2026, 10, 13)), 'deterministic');
  }
  const img = barChartImg([{ label: 'A<b>', value: 60 }, { label: 'B', value: 40 }] as never, { rtl: false, fmt: (n: number) => `${n}%`, alt: 'x' });
  assert.ok(!/<b>/.test(img) || /&lt;b/.test(decodeURIComponent(img)), 'labels escaped');
});
