import test from 'node:test';
import assert from 'node:assert/strict';
import { editRow } from '../src/core/rowEdit';
import { planEntryApp } from '../src/core/planViews';
import { readFileSync } from 'node:fs';
import type { Table } from '../src/core/types';

const t: Table = {
  name: 'p', columns: [{ name: 'id', type: 'integer' }, { name: 'n', type: 'real' }, { name: 'k', type: 'integer' }, { name: 'note', type: 'text', spec: { max: 5 } as never }],
  pk: ['id'], rows: [[1, 10, 2, 'a'], [2, null, 3, '']],
};
const shown = (r: number) => Object.fromEntries(t.columns.map((c, i) => [c.name, String(t.rows[r][i] ?? '')]));
const edit = (values: Record<string, string>, r = 1, before = shown(r)) => editRow([t], [], 'p', r, values, before, true);

test('several cells are saved together, numbers as typed in Persian', () => {
  const r = edit({ n: '۱,۵۰۰', k: '-4' });
  assert.ok(r.ok);
  assert.deepEqual(r.row, [2, 1500, -4, '']);
  assert.equal(r.changed, 2);
});

test('one bad value saves nothing; key columns and stale rows are refused', () => {
  assert.equal(edit({ n: '5', k: '2.5' }).ok, false);
  assert.equal(edit({ n: 'abc' }).ok, false);
  assert.equal(edit({ id: '9' }).ok, false);
  assert.equal(edit({ n: '5' }, 1, { n: '7' }).ok, false);
  assert.equal(edit({ n: '5' }, 7, {}).ok, false);
});

test('untouched fields are left alone and an emptied field becomes empty', () => {
  const same = edit(shown(0), 0);
  assert.ok(same.ok && same.changed === 0);
  const cleared = edit({ n: '' }, 0);
  assert.ok(cleared.ok && cleared.row[1] === null);
});

test('entry app: live, over the plan table, opened on the chosen month with the results editable', () => {
  const sample = JSON.parse(readFileSync(new URL('../samples/farsi/plan-vs-actual.dadepira.json', import.meta.url), 'utf8')) as { tables: Table[] };
  const app = planEntryApp(sample.tables, 3, 'fa', 'پروژه')!;
  assert.equal(app.mode, 'live');
  assert.equal(app.sources[0].kind, 'table');
  const plan = sample.tables.find((x) => x.name === app.sources[0].ref)!;
  const [month] = app.page.body.filter((b) => b.type === 'filter');
  assert.equal(month.p.startValue, String(plan.rows.find((r) => r[1] === 3)![2]));
  const list = app.page.body.find((b) => b.type === 'records')!;
  assert.deepEqual(list.p.editCols, [plan.columns[4].name, plan.columns[7].name]);
});
