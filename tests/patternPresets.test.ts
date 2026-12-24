import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkId, isBrazilCpf, isIndiaAadhaar, isIranNationalId, isTurkeyKimlik, isUsSsn, verhoeffValid } from '../src/core/idCheck';
import { PATTERN_PRESETS, checkValue, describeError, patternOf, presetOf } from '../src/core/tableDesign';
import type { Table } from '../src/core/types';

const GOOD: Record<string, string[]> = {
  email: ['name@example.com', 'a.b+c@mail.co.ir'], 'mobile-ir': ['09121234567'], 'national-id': ['0499370899'], 'tr-kimlik': ['10000000146'], 'in-aadhaar': ['2341 2341 2346', '234123412346'], 'br-cpf': ['529.982.247-25', '52998224725'], 'us-ssn': ['123-45-6789', '123456789'], 'postal-ir': ['1234567890'],
  phone: ['+98 21 1234 5678', '021-12345678', '09121234567'], url: ['https://example.com', 'http://a.b/c?d=1'], ipv4: ['192.168.1.10', '0.0.0.0', '255.255.255.255'],
  digits: ['0', '12345'], letters: ['Ali Reza', 'علی رضا'],
};
const BAD: Record<string, string[]> = {
  email: ['name@', 'a b@c.com', 'x@y'], 'mobile-ir': ['9121234567', '0912123456', '091212345678'], 'tr-kimlik': ['01000000146', '1000000014'], 'in-aadhaar': ['1341 2341 2346', '234123412'], 'br-cpf': ['529.982.247', '5299822472'], 'us-ssn': ['12-345-6789', '123-45-678'], 'national-id': ['123456789', '12345678901', '00123456ab'], 'postal-ir': ['12345'],
  phone: ['abc', '1'], url: ['example.com', 'ftp://x.y'], ipv4: ['256.1.1.1', '1.2.3', '1.2.3.4.5'], digits: ['12a', ''], letters: ['Ali1', ''],
};

test('every ready-made format is a valid expression that accepts its examples and refuses typical mistakes', () => {
  for (const p of PATTERN_PRESETS) {
    const re = patternOf(p.pattern);
    if (!re) throw new Error(`${p.id}: not a valid expression`);
    assert.ok(re.test(p.example), `${p.id} accepts its own example`);
    for (const g of GOOD[p.id] ?? []) assert.ok(re.test(g), `${p.id}: ${g}`);
    for (const b of BAD[p.id] ?? []) assert.ok(!re.test(b), `${p.id} refuses ${b}`);
  }
  assert.equal(presetOf(PATTERN_PRESETS[0].pattern)?.id, 'email');
  assert.equal(presetOf('\\d{10}', 'ir-national-id')?.id, 'national-id');
  assert.equal(presetOf('\\d{10}')?.id, 'postal-ir');
  assert.equal(presetOf('nope'), undefined);
});

/** A valid ID from nine digits: the check digit is computed with the official rule. */
function withCheck(nine: string): string {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(nine[i]) * (10 - i);
  const r = sum % 11;
  return nine + (r < 2 ? r : 11 - r);
}

test('Iranian national ID: check digit, repeated digits, Persian digits, leading zeros', () => {
  assert.ok(isIranNationalId('0499370899'));
  assert.ok(isIranNationalId('۰۴۹۹۳۷۰۸۹۹'), 'Persian digits');
  assert.ok(isIranNationalId(' 0499370899 '), 'spaces around');
  assert.ok(!isIranNationalId('0499370898'), 'wrong check digit');
  assert.ok(!isIranNationalId('1234567890'));
  assert.ok(!isIranNationalId('0000000000') && !isIranNationalId('1111111111'), 'all digits the same');
  assert.ok(!isIranNationalId('499370899'), 'a number lost its leading zero: 9 digits');
  assert.ok(!isIranNationalId('04993708990') && !isIranNationalId('04993708a9') && !isIranNationalId(''));
  let seed = 3, good = 0;
  for (let i = 0; i < 300; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const nine = String(seed % 1000000000).padStart(9, '0');
    if (/^(\d)\1{8}$/.test(nine)) continue;
    const id = withCheck(nine);
    if (/^(\d)\1{9}$/.test(id)) continue;
    assert.ok(isIranNationalId(id), id);
    good++;
    const bad = id.slice(0, 9) + ((Number(id[9]) + 1) % 10);
    assert.ok(!isIranNationalId(bad), `${bad} has a wrong check digit`);
  }
  assert.ok(good > 250);
});

test('table design: the national-ID check refuses wrong IDs, accepts right ones (also a number that lost its zero)', () => {
  const t: Table = { name: 'p', columns: [{ name: 'id', type: 'text', spec: { check: 'ir-national-id' } }], rows: [] };
  assert.equal(checkValue(t, 0, '0499370899', null).length, 0);
  assert.equal(checkValue(t, 0, '0499370898', null)[0].code, 'check');
  const n: Table = { name: 'p', columns: [{ name: 'id', type: 'integer', spec: { check: 'ir-national-id' } }], rows: [] };
  assert.equal(checkValue(n, 0, 499370899, null).length, 0, 'integer column: leading zero restored');
  assert.equal(checkValue(n, 0, 499370898, null)[0].code, 'check');
});

test('Turkish ID number: check digits, first digit, Persian digits', () => {
  assert.ok(isTurkeyKimlik('10000000146'));
  assert.ok(isTurkeyKimlik('۱۰۰۰۰۰۰۰۱۴۶'));
  assert.ok(!isTurkeyKimlik('10000000147'), 'wrong last digit');
  assert.ok(!isTurkeyKimlik('10000000156'), 'wrong tenth digit');
  assert.ok(!isTurkeyKimlik('01000000146'), 'starts with 0');
  assert.ok(!isTurkeyKimlik('1000000014'), 'too short');
});

test('US SSN: structure rules, with or without dashes', () => {
  for (const ok of ['123-45-6789', '123456789', '001-01-0001', '899-99-9999']) assert.ok(isUsSsn(ok), ok);
  for (const bad of ['000-12-3456', '666-12-3456', '900-12-3456', '987-65-4321', '123-00-4567', '123-45-0000', '12345678', '123-456-789']) assert.ok(!isUsSsn(bad), bad);
});

test('table design: the Turkish and US checks work, a number gets its leading zeros back', () => {
  const mk = (check: 'tr-kimlik' | 'us-ssn'): Table => ({ id: 't', name: 'T', columns: [{ name: 'ID', type: 'text', spec: { check } }], rows: [] } as unknown as Table);
  const errs = (check: 'tr-kimlik' | 'us-ssn', v: string | number) => checkValue(mk(check), 0, v, null, [], [], null).filter((e) => e.code === 'check').length;
  assert.equal(errs('tr-kimlik', '10000000146'), 0);
  assert.equal(errs('tr-kimlik', '10000000147'), 1);
  assert.equal(errs('us-ssn', '123-45-6789'), 0);
  assert.equal(errs('us-ssn', 1234567), 0, 'a number gets its zeros back: 001234567 = 001-23-4567');
  assert.equal(errs('us-ssn', 0), 1, 'zero is 000000000');
});

test('table design: an input mask refuses text that does not fit and says how it should look', () => {
  const t = { id: 't', name: 'T', columns: [{ name: 'Phone', type: 'text', spec: { mask: '(000) 000-0000' } }], rows: [] } as unknown as Table;
  const codes = (v: string) => checkValue(t, 0, v, null, [], [], null).map((e) => e.code);
  assert.deepEqual(codes('(123) 456-7890'), []);
  assert.deepEqual(codes('1234567890'), ['mask'], 'not in the masked form');
  assert.deepEqual(codes('(123) 456-78'), ['mask'], 'incomplete');
  const e = checkValue(t, 0, '12', null, [], [], null)[0];
  assert.match(describeError(t, e, false), /\(123\) 456-7890/);
});

test('Verhoeff check: the textbook examples, every single-digit error and neighbour swap is caught', () => {
  assert.ok(verhoeffValid('2363'));
  assert.ok(!verhoeffValid('2364'));
  const n = '234123412346';
  assert.ok(isIndiaAadhaar(n));
  for (let i = 0; i < n.length; i++) for (let d = 0; d < 10; d++) {
    if (String(d) === n[i]) continue;
    assert.ok(!verhoeffValid(n.slice(0, i) + d + n.slice(i + 1)), `digit ${i} → ${d}`);
  }
  for (let i = 0; i + 1 < n.length; i++) if (n[i] !== n[i + 1]) assert.ok(!verhoeffValid(n.slice(0, i) + n[i + 1] + n[i] + n.slice(i + 2)), `swap ${i}`);
});

test('Aadhaar: spaces and dashes allowed, first digit 2–9, Persian digits', () => {
  assert.ok(isIndiaAadhaar('2341 2341 2346'));
  assert.ok(isIndiaAadhaar('2341-2341-2346'));
  assert.ok(isIndiaAadhaar('۲۳۴۱۲۳۴۱۲۳۴۶'));
  assert.ok(!isIndiaAadhaar('034123412346'), 'starts with 0');
  assert.ok(!isIndiaAadhaar('23412341234'), 'too short');
});

test('CPF: published example, dots and dash optional, repeated digits refused, a number gets its zeros back', () => {
  assert.ok(isBrazilCpf('529.982.247-25'));
  assert.ok(isBrazilCpf('52998224725'));
  assert.ok(!isBrazilCpf('529.982.247-35'), 'wrong second check digit');
  assert.ok(!isBrazilCpf('529.982.247-15'), 'wrong first check digit');
  for (let d = 0; d < 10; d++) assert.ok(!isBrazilCpf(String(d).repeat(11)), 'all the same');
  assert.ok(checkId('br-cpf', 52998224725));
  assert.ok(isBrazilCpf('00000000191'), 'leading zeros are kept (a real, valid CPF)');
  assert.ok(checkId('br-cpf', 191), 'a number that lost its zeros: 00000000191');
});
