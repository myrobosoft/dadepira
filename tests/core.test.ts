import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { coerce, detectType, normalizeDigits } from '../src/core/typeDetect';
import {
  buildCsvDraft, buildDraft, buildJsonDraft, decodeBytes, detectDelimiter, draftToTable, ImportError, parseCsv,
  tableFromResult,
} from '../src/core/importers';
import { toCsv, toJson } from '../src/core/exporters';
import { uniqueName } from '../src/core/ids';

describe('type detection', () => {
  test('integers, reals, booleans, dates, text', () => {
    assert.equal(detectType(['1', '2', '-3']), 'integer');
    assert.equal(detectType(['1', '2.5']), 'real');
    assert.equal(detectType(['true', 'FALSE', '']), 'boolean');
    assert.equal(detectType(['2024-01-31', '2024-02-01 10:30:00']), 'date');
    assert.equal(detectType(['2024-13-01']), 'text');
    assert.equal(detectType(['a', '1']), 'text');
    assert.equal(detectType([null, '', '  ']), 'text');
  });
  test('leading zeros stay text (phone numbers, zip codes)', () => {
    assert.equal(detectType(['0912345', '0935']), 'text');
    assert.equal(detectType(['0', '10']), 'integer');
  });
  test('Persian digits count as numbers', () => {
    assert.equal(normalizeDigits('۱۲٫۵'), '12.5');
    assert.equal(detectType(['۱۲', '۳']), 'integer');
    assert.equal(coerce('۱۲۳', 'integer'), 123);
  });
  test('coerce', () => {
    assert.equal(coerce('', 'integer'), null);
    assert.equal(coerce('abc', 'integer'), undefined);
    assert.equal(coerce('3.9', 'integer'), 3);
    assert.equal(coerce('yes', 'boolean'), 1);
    assert.equal(coerce('2024-02-30x', 'date'), undefined);
    assert.equal(coerce(7, 'text'), '7');
  });
});

describe('csv', () => {
  test('quotes, embedded newlines, escaped quotes, CRLF, blank lines', () => {
    const rows = parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n\r\n"multi\nline",z\r\n');
    assert.deepEqual(rows, [['a', 'b'], ['x,1', 'he said "hi"'], ['multi\nline', 'z']]);
  });
  test('no trailing newline and empty trailing field', () => {
    assert.deepEqual(parseCsv('a,b\n1,'), [['a', 'b'], ['1', '']]);
  });
  test('delimiter detection', () => {
    assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
    assert.equal(detectDelimiter('a\tb\n1\t2'), '\t');
    assert.equal(detectDelimiter('"a;b",c\n"1;2",3'), ',');
    assert.equal(detectDelimiter('single'), ',');
  });
  test('draft: header cleaning, ragged rows, types', () => {
    const d = buildCsvDraft('people.csv', 'id,name,,name\n1,Ann,x,y\n2,Bob\n');
    assert.deepEqual(d.headers, ['id', 'name', 'column_3', 'name_2']);
    assert.deepEqual(d.types, ['integer', 'text', 'text', 'text']);
    assert.equal(d.raw[1][2], null);
    assert.equal(d.name, 'people');
  });
  test('draft without header row', () => {
    const d = buildCsvDraft('x.csv', '1,2\n3,4', { delimiter: 'auto', hasHeader: false });
    assert.deepEqual(d.headers, ['column_1', 'column_2']);
    assert.equal(d.raw.length, 2);
  });
  test('Persian content round-trips', () => {
    const d = buildCsvDraft('مشتریان.csv', 'نام,شهر\nعلی,تهران\nسارا,شیراز');
    const t = draftToTable(d);
    assert.equal(t.name, 'مشتریان');
    assert.deepEqual(t.rows[1], ['سارا', 'شیراز']);
  });
  test('empty file', () => {
    assert.throws(() => buildCsvDraft('e.csv', ''), (e) => e instanceof ImportError && e.code === 'empty');
  });
  test('byte decoding: utf-8 BOM and windows-1256 fallback', () => {
    const utf8 = new TextEncoder().encode('﻿سلام');
    assert.equal(decodeBytes(utf8.buffer.slice(utf8.byteOffset, utf8.byteOffset + utf8.byteLength) as ArrayBuffer), 'سلام');
    // "سلام" in windows-1256
    const w = new Uint8Array([0xd3, 0xe1, 0xc7, 0xe3]);
    assert.equal(decodeBytes(w.buffer as ArrayBuffer), 'سلام');
  });
});

describe('json', () => {
  test('array of objects with nested objects and arrays', () => {
    const d = buildJsonDraft('o.json', JSON.stringify([
      { id: 1, user: { name: 'A', age: 30 }, tags: ['x', 'y'], ok: true },
      { id: 2, user: { name: 'B' }, extra: null },
    ]));
    assert.deepEqual(d.headers, ['id', 'user.name', 'user.age', 'tags', 'ok', 'extra']);
    assert.deepEqual(d.types.slice(0, 5), ['integer', 'text', 'integer', 'text', 'boolean']);
    assert.equal(d.raw[0][3], '["x","y"]');
    assert.equal(d.raw[1][2], null);
  });
  test('wrapped array under a known key', () => {
    const d = buildJsonDraft('w.json', JSON.stringify({ meta: { n: 1 }, data: [{ a: 1 }, { a: 2 }] }));
    assert.equal(d.raw.length, 2);
  });
  test('columnar object', () => {
    const d = buildJsonDraft('c.json', JSON.stringify({ a: [1, 2, 3], b: ['x', 'y', 'z'] }));
    assert.deepEqual(d.headers, ['a', 'b']);
    assert.equal(d.raw.length, 3);
  });
  test('array of arrays uses first row as header', () => {
    const d = buildJsonDraft('r.json', JSON.stringify([['a', 'b'], [1, 2], [3, 4]]));
    assert.deepEqual(d.headers, ['a', 'b']);
    assert.equal(d.raw.length, 2);
  });
  test('ndjson', () => {
    const d = buildJsonDraft('l.ndjson', '{"a":1}\n{"a":2,"b":"x"}\n');
    assert.deepEqual(d.headers, ['a', 'b']);
    assert.equal(d.raw.length, 2);
  });
  test('invalid json and unsupported extension', () => {
    assert.throws(() => buildJsonDraft('x.json', '{oops'), (e) => e instanceof ImportError && e.code === 'json_invalid');
    assert.throws(() => buildDraft('x.bin', 'hello'), (e) => e instanceof ImportError && e.code === 'unsupported');
  });
  test('large integers beyond 2^53 fall back to text instead of losing digits', () => {
    const d = buildJsonDraft('big.json', '[{"id":"90071992547409930"}]');
    assert.equal(d.types[0], 'text');
  });
});

describe('export', () => {
  test('csv quoting and BOM', () => {
    const csv = toCsv(['a', 'b'], [['x,y', 'say "hi"'], [null, 'line\nbreak']]);
    assert.ok(csv.startsWith('﻿a,b\r\n'));
    assert.ok(csv.includes('"x,y","say ""hi"""'));
    assert.ok(csv.includes(',"line\nbreak"'));
  });
  test('csv export re-imports to the same data', () => {
    const rows = [['x,y', 'say "hi"'], ['multi\nline', 'ok']];
    const back = parseCsv(toCsv(['a', 'b'], rows, false));
    assert.deepEqual(back.slice(1), rows);
  });
  test('json export keeps duplicate column names distinct', () => {
    const j = JSON.parse(toJson(['id', 'id'], [[1, 2]]));
    assert.deepEqual(j, [{ id: 1, id_2: 2 }]);
  });
  test('tableFromResult detects types', () => {
    const t = tableFromResult('r', ['n', 'label'], [[1, 'a'], [2, 'b']]);
    assert.deepEqual(t.columns.map((c) => c.type), ['integer', 'text']);
  });
  test('uniqueName', () => {
    assert.equal(uniqueName('orders', ['Orders']), 'orders_2');
    assert.equal(uniqueName('x', []), 'x');
  });
});
