import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayTicks, dayToIso, ganttData } from '../src/core/gantt';
import { Engine } from '../src/core/engine';
import { buildProjectTables, projectQueries } from '../scripts/samples/projectSample';
import { createNodeDriver } from './nodeDriver';

test('dayToIso round-trips SQLite days', () => {
  assert.equal(dayToIso(0), '1970-01-01');
  assert.equal(dayToIso(20777), '2026-11-20');
});
test('ganttData skips bad rows, swaps reversed dates, limits progress, picks today', () => {
  const g = ganttData(['t', 's', 'e', 'p', 'n'], [['a', 10, 20, 50, 15], ['b', 30, 25, 150, 15], ['c', null, 5, 1, 15], ['d', 1, 2, null, 15]], 't', ['s', 'e', 'p', 'n'])!;
  assert.equal(g.items.length, 3);
  assert.deepEqual([g.items[1].start, g.items[1].end, g.items[1].pct], [25, 30, 100]);
  assert.equal(g.items[2].pct, null);
  assert.equal(g.today, 15); assert.equal(g.min, 1); assert.equal(g.max, 30);
  assert.equal(ganttData(['t', 's'], [['a', 1]], 't', ['s']), null);
  assert.equal(ganttData(['t', 's', 'e'], [['a', 'x', 'y']], 't', ['s', 'e']), null);
});
test('dayTicks are on whole steps inside the range', () => {
  const t = dayTicks(100, 200, 5);
  assert.ok(t.length >= 3 && t.every((d) => d >= 100 && d <= 200));
  assert.ok(t.every((d, i) => i === 0 || d - t[i - 1] === t[1] - t[0]));
});
test('project Gantt query gives day numbers that match the task dates', async () => {
  const { tables, names } = buildProjectTables('en');
  const tr: Record<string, string> = new Proxy({}, { get: (_, k) => `T_${String(k)}` }) as never;
  const q = projectQueries(names, tr).find((d) => d.key === 'qGantt')!;
  const r = await new Engine(() => createNodeDriver()).run(q.sql, tables, 1);
  const g = ganttData(r.columns, r.rows, names.task, ['T_startDay', 'T_endDay', names.progress, 'T_todayDay'])!;
  assert.equal(g.items.length, 12);
  assert.equal(dayToIso(g.items[0].start), '2026-10-01');
  assert.equal(dayToIso(g.items[0].end), '2026-10-10');
  assert.equal(dayToIso(g.today!), '2026-11-20');
  assert.equal(g.items[4].pct, 70);
});
