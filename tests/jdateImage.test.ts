import test from 'node:test';
import assert from 'node:assert/strict';
import { coerce, detectType, normalizeJdate, isImageData } from '../src/core/typeDetect';
import { sqlLiteral } from '../src/core/sqlBuilder';
import { fitSize, baseName, bestKeyColumn } from '../src/core/imageData';
import { fillTemplate } from '../src/core/forms';

const PX = 'data:image/png;base64,iVBORw0KGgo=';

test('jalali dates: normalise, validate, detect', () => {
  assert.equal(normalizeJdate('1405/1/5'), '1405/01/05');
  assert.equal(normalizeJdate('۱۴۰۵-۰۱-۳۱'), '1405/01/31');
  assert.equal(normalizeJdate('1405/07/31'), null); // Mehr has 30 days
  assert.equal(normalizeJdate('1403/12/30'), '1403/12/30'); // leap year
  assert.equal(normalizeJdate('1404/12/30'), null);
  assert.equal(detectType(['1405/01/31', '۱۴۰۴/۱۲/۰۱']), 'jdate');
  assert.equal(detectType(['2026-01-31', '2025-12-01']), 'date');
  assert.equal(coerce('۱۴۰۵/۱/۵', 'jdate'), '1405/01/05');
  assert.equal(coerce('abc', 'jdate'), undefined);
});

test('jalali text sorts and compares correctly in SQL', () => {
  assert.equal(sqlLiteral('۱۴۰۵/۱/۵', 'jdate'), "'1405/01/05'");
  const a = ['1404/12/29', '1405/01/02', '1403/05/09'].sort();
  assert.deepEqual(a, ['1403/05/09', '1404/12/29', '1405/01/02']);
});

test('images: detect, coerce, helpers', () => {
  assert.ok(isImageData(PX));
  assert.equal(detectType([PX, PX]), 'image');
  assert.equal(coerce(PX, 'image'), PX);
  assert.equal(coerce('http://x/y.png', 'image'), undefined);
  assert.deepEqual(fitSize(1600, 800, 320), { w: 320, h: 160 });
  assert.deepEqual(fitSize(100, 50, 320), { w: 100, h: 50 });
  assert.equal(baseName('C:\\p\\1023.JPG'), '1023');
  const cols = [{ name: 'id', type: 'integer' }, { name: 'photo', type: 'image' }];
  assert.deepEqual(bestKeyColumn(cols, [[1023, null], [1024, null]], ['1023', 'zzz']), { col: 0, hits: 1 });
  assert.equal(bestKeyColumn(cols, [[1, null]], ['9']), null);
});

test('mail-merge renders a picture column as an image', () => {
  const out = fillTemplate('<p>{{name}} {{photo}}</p>', ['name', 'photo'], ['Ali', PX], { index: 0, total: 1, date: '' });
  assert.match(out, /<img src="data:image\/png;base64,/);
});

import { canonJalaliLiterals } from '../src/core/engine';
import { buildSql } from '../src/core/sqlBuilder';

test('hand-written Jalali literals are canonicalised, identifiers and other strings untouched', () => {
  assert.equal(canonJalaliLiterals(`SELECT * FROM t WHERE "d" = '1405-01-31' AND n = 'x-1405-01-31' AND "1405-01-31" = 1`), `SELECT * FROM t WHERE "d" = '1405/01/31' AND n = 'x-1405-01-31' AND "1405-01-31" = 1`);
  assert.equal(canonJalaliLiterals(`WHERE d = '۱۴۰۵.۱.۵'`), `WHERE d = '1405/01/05'`);
  assert.equal(canonJalaliLiterals(`WHERE d = '2026-01-31'`), `WHERE d = '2026-01-31'`);
});

test('a calculated field containing an aggregate is not a GROUP BY key', () => {
  const tables = [
    { name: 'c', columns: [{ name: 'id', type: 'integer' as const }, { name: 'nm', type: 'text' as const }], rows: [] },
    { name: 'o', columns: [{ name: 'id', type: 'integer' as const }, { name: 'cid', type: 'integer' as const }], rows: [] },
  ];
  const q: any = {
    id: 'q', name: 'q', base: 'c', joins: [{ id: 'j', type: 'LEFT', table: 'o', leftTable: 'c', leftColumn: 'id', rightColumn: 'cid' }],
    fields: [
      { id: 'a', table: 'c', column: 'nm', agg: '', alias: '' },
      { id: 'b', table: 'o', column: 'id', agg: 'count', alias: 'n' },
      { id: 'e', table: '', column: '', agg: '', alias: 'vip', expr: 'CASE WHEN COUNT("o"."id") >= 2 THEN 1 ELSE 0 END' },
    ],
    filters: [], orders: [], limit: null,
  };
  const sql = buildSql(q, tables);
  const grp = sql.split('GROUP BY')[1] ?? '';
  assert.ok(!/COUNT/i.test(grp), sql);
  assert.match(grp, /"c"\."nm"/);
});

import { parseDiagram, layoutDiagram, diagramSvg } from '../src/core/diagram';

test('flowchart text: nodes, shapes, links, labels, chains, cycles', () => {
  const d = parseDiagram('flowchart LR\nA([Go]) --> B{ok?}\nB -->|yes| C((End))\nB -.->|no| A\nA & B --> D\nbad ((');
  assert.equal(d.dir, 'LR');
  assert.deepEqual(d.nodes.slice(0, 4).map((n) => n.shape), ['pill', 'diamond', 'circle', 'rect']);
  assert.equal(d.edges.length, 5);
  assert.equal(d.edges[1].label, 'yes');
  assert.equal(d.edges[2].style, 'dash');
  assert.equal(d.errors.length, 1);
  const L = layoutDiagram(d); // contains a cycle: must still lay out
  assert.ok(L.nodes.length >= 4);
  assert.ok(L.w > 0 && L.h > 0);
  assert.match(diagramSvg('A-->B', { node: '#fff', stroke: '#000', text: '#000', line: '#000', accent: '#00f', bg: '#fff' }).svg, /<svg/);
});

import { DIAGRAM_TEMPLATES, diagramFromRows } from '../src/core/diagram';

test('flowchart: more shapes, styles, classes, templates, org chart from rows', () => {
  const d = parseDiagram('A{{hex}} --> B[/in/] --> C[(db)] --> D[[sub]]\nstyle A fill:#f00,color:#fff\nclassDef k fill:#0f0\nD:::k\nclass B,C k');
  assert.deepEqual(d.nodes.map((n) => n.shape), ['hex', 'para', 'db', 'sub']);
  assert.equal(d.nodes[0].style?.fill, '#f00');
  assert.equal(d.nodes[3].style?.fill, '#0f0');
  assert.equal(d.nodes[1].style?.fill, '#0f0');
  assert.equal(parseDiagram('A --> B\nstyle A fill:url(javascript:1)').nodes[0].style?.fill, undefined);
  for (const t of DIAGRAM_TEMPLATES) {
    const p = parseDiagram(t.code);
    assert.equal(p.errors.length, 0, t.id);
    assert.ok(diagramSvg(t.code, { node: '#fff', stroke: '#000', text: '#000', line: '#000', accent: '#00f', bg: '#fff' }).svg.includes('<svg'));
  }
  const code = diagramFromRows([[1, null, 'CEO'], [2, 1, 'CTO "x"'], [3, 1, 'CFO'], [4, 2, 'Dev']], { id: 0, parent: 1, label: 2 });
  const o = parseDiagram(code);
  assert.equal(o.nodes.length, 4);
  assert.equal(o.edges.length, 3);
  assert.equal(o.errors.length, 0);
});

import { buildConfig, buildAppHtml } from '../src/core/appBuilder';
import { widgetInsert } from '../src/core/reportInsert';
import { newBlock } from '../src/core/appPage';

test('flowchart reaches apps (svg in the config) and reports (picture)', () => {
  const b = newBlock('diagram', '', 'en');
  const app: any = { id: 'a', name: 'A', lang: 'en', mode: 'static', page: { header: [], body: [b], footer: [], style: { accent: '#4f46e5', theme: 'auto', font: 'system', radius: 'm', width: 'normal', headerBg: 'surface', footerBg: 'surface' } } };
  const cfg = buildConfig({ app, data: {} } as any);
  assert.match(cfg.svgs[b.id], /<svg/);
  assert.match(buildAppHtml({ app, data: {} } as any), /R\.diagram/);
  const ins = widgetInsert({ id: 'w', type: 'diagram', title: 'Flow', queryId: null, x: '', y: [], text: 'A-->B', agg: 'sum', stacked: false, sort: 'none', limit: 0, rect: { x: 0, y: 0, w: 4, h: 4 } } as any, { columns: [] }, [], { otherLabel: '', totalLabel: '' });
  assert.equal(ins?.kind, 'html');
  assert.match((ins as any).html, /<img[^>]+data:image\/svg\+xml/);
});

import { serializeDiagram } from '../src/core/diagram';

test('designer code round-trips with manual positions', () => {
  for (const t of DIAGRAM_TEMPLATES) {
    const d = parseDiagram(t.code);
    for (const p of layoutDiagram(d).nodes) { p.node.x = Math.round(p.x); p.node.y = Math.round(p.y); }
    const d2 = parseDiagram(serializeDiagram(d));
    assert.equal(d2.errors.length, 0, t.id);
    const key = (x: typeof d) => x.nodes.map((n) => [n.id, n.label, n.shape, n.x, n.y] as const).sort((p, q) => String(p[0]).localeCompare(String(q[0])));
    assert.deepEqual(key(d2), key(d), t.id);
    assert.equal(d2.edges.length, d.edges.length);
  }
  const d = parseDiagram('A-->B\n%% pos A 300,40\n%% pos B 40,200');
  const L = layoutDiagram(d);
  const a = L.nodes.find((p) => p.node.id === 'A')!, b = L.nodes.find((p) => p.node.id === 'B')!;
  assert.ok(a.x > b.x && a.y < b.y, 'pinned positions are used');
});
