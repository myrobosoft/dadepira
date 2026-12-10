import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';

/** value of a formula placed in I1, with optional data cells */
const calc = (formula: string, cells: [number, number, string][] = []) => {
  const sh = setCells(newSheet('s', 'S'), ([...cells, [0, 8, formula]] as [number, number, string][]).map(([r, c, raw]) => ({ r, c, raw })));
  return new Workbook([sh]).get(0, 0, 8);
};
const grid = (formula: string, cells: [number, number, string][] = []) => {
  const sh = setCells(newSheet('s', 'S'), ([...cells, [0, 8, formula]] as [number, number, string][]).map(([r, c, raw]) => ({ r, c, raw })));
  const wb = new Workbook([sh]);
  const out: unknown[][] = [];
  for (let r = 0; r < 6; r++) { const row: unknown[] = []; for (let c = 8; c < 13; c++) row.push(wb.get(0, r, c)); out.push(row); }
  return out;
};
const col = (vals: (number | string)[], c = 0): [number, number, string][] => vals.map((v, i) => [i, c, String(v)]);
const near = (a: unknown, b: number, eps = 1e-6) => assert.ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${a} vs ${b}`);

test('finance: values from the Excel documentation', () => {
  const cf = [...col([-10000, 2750, 4250, 3250, 2750]), ...col([39448, 39508, 39751, 39859, 39904], 1)] as [number, number, string][];
  near(calc('=XNPV(0.09,A1:A5,B1:B5)', cf), 2086.647602, 1e-5);
  near(calc('=XIRR(A1:A5,B1:B5)', cf), 0.373362535, 1e-8);
  near(calc('=RATE(48,-200,8000)'), 0.0077014725, 1e-9);
  near(calc('=NPER(0.12/12,-100,-1000,10000,1)'), 59.6738657, 1e-6);
  near(calc('=IPMT(0.1/12,1,36,8000)'), -66.666667, 1e-5);
  near(calc('=PPMT(0.1/12,1,36,8000)'), -191.47, 0.01);
  near(calc('=SLN(30000,7500,10)'), 2250);
  near(calc('=SYD(30000,7500,10,1)'), 4090.909091, 1e-5);
  near(calc('=DDB(2400,300,10,1)'), 480);
  near(calc('=DDB(2400,300,10,2)'), 384);
  near(calc('=DDB(2400,300,10,10)'), 22.12, 0.01);
  near(calc('=DB(1000000,100000,6,1,7)'), 186083.33, 0.01);
  near(calc('=DB(1000000,100000,6,2,7)'), 259639.42, 0.01);
  near(calc('=DB(1000000,100000,6,7,7)'), 15845.10, 0.01);
  near(calc('=MIRR(A1:A6,0.1,0.12)', col([-120000, 39000, 30000, 21000, 37000, 46000])), 0.126094, 1e-6);
  near(calc('=EFFECT(0.0525,4)'), 0.053542667, 1e-8);
  near(calc('=NOMINAL(0.053543,4)'), 0.0525, 1e-6);
});

test('dates: workdays, weeks, year fractions', () => {
  assert.equal(calc('=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31))'), 23);
  assert.equal(calc('=NETWORKDAYS(DATE(2024,1,1),DATE(2024,1,31),DATE(2024,1,15))'), 22);
  assert.equal(calc('=WORKDAY(DATE(2024,1,1),10)'), calc('=DATE(2024,1,15)'));
  assert.equal(calc('=WORKDAY(DATE(2024,1,15),-10)'), calc('=DATE(2024,1,1)'));
  assert.equal(calc('=NETWORKDAYS.INTL(DATE(2024,1,1),DATE(2024,1,7),11)'), 6);
  assert.equal(calc('=ISOWEEKNUM(DATE(2021,1,3))'), 53);
  assert.equal(calc('=WEEKNUM(DATE(2024,1,1))'), 1);
  assert.equal(calc('=WEEKNUM(DATE(2024,3,15))'), 11);
  near(calc('=YEARFRAC(DATE(2012,1,1),DATE(2012,7,30))'), 0.58055556, 1e-7);
  near(calc('=YEARFRAC(DATE(2012,1,1),DATE(2012,7,30),3)'), 211 / 365, 1e-9);
});

test('statistics: distributions and regression', () => {
  near(calc('=NORM.DIST(42,40,1.5,TRUE)'), 0.9087888, 1e-6);
  near(calc('=NORM.DIST(42,40,1.5,FALSE)'), 0.10934, 1e-5);
  near(calc('=NORM.S.INV(0.908789)'), 1.33334, 1e-4);
  near(calc('=NORM.INV(0.908789,40,1.5)'), 42, 1e-3);
  near(calc('=NORM.S.DIST(1.96,TRUE)'), 0.9750021, 1e-6);
  near(calc('=CONFIDENCE.NORM(0.05,2.5,50)'), 0.692952, 1e-5);
  near(calc('=T.DIST.2T(1.959999474,60)'), 0.0546449, 1e-6);
  near(calc('=T.INV.2T(0.054645,60)'), 1.959974, 1e-4);
  near(calc('=T.DIST(1,10,TRUE)'), 0.829553, 1e-5);
  const tt = [...col([3, 4, 5, 8, 9, 1, 2, 4, 5]), ...col([6, 19, 3, 2, 14, 4, 5, 17, 1], 1)] as [number, number, string][];
  near(calc('=T.TEST(A1:A9,B1:B9,2,2)', tt), 0.1919959, 1e-6); // checked against scipy.stats.ttest_ind
  near(calc('=T.TEST(A1:A9,B1:B9,2,3)', tt), 0.2022939, 1e-6); // Welch
  const xy = [...col([1, 2, 3, 4, 5]), ...col([2.1, 3.9, 6.2, 7.8, 10.1], 1)] as [number, number, string][];
  const l = grid('=LINEST(B1:B5,A1:A5)', xy);
  near(l[0][0], 1.99, 1e-9); near(l[0][1], 0.05, 1e-9);
  const ls = grid('=LINEST(B1:B5,A1:A5,TRUE,TRUE)', xy);
  near(ls[2][0], 0.997305, 1e-5); // r² = Sxy²/(Sxx·Syy)
  assert.equal(ls[3][1], 3);     // degrees of freedom
  near(grid('=TREND(B1:B5,A1:A5,6)', xy)[0][0] as number, 11.99, 1e-9);
  near(calc('=STEYX(B1:B5,A1:A5)', xy), Math.sqrt((39.708 - 19.9 ** 2 / 10) / 3), 1e-9);
  near(calc('=COVARIANCE.S(A1:A5,B1:B5)', xy), 4.975, 1e-9);
  near(calc('=PERCENTILE.EXC(A1:A5,0.5)', xy), 3);
  assert.deepEqual(grid('=FREQUENCY(A1:A5,{2,4})', xy).slice(0, 3).map((r) => r[0]), [2, 2, 1]);
});

test('matrices', () => {
  const m = [[0, 0, '1'], [0, 1, '2'], [1, 0, '3'], [1, 1, '4']] as [number, number, string][];
  assert.equal(calc('=MDETERMINANT(A1:B2)', m), -2);
  const inv = grid('=MINVERSE(A1:B2)', m);
  near(inv[0][0], -2); near(inv[0][1], 1); near(inv[1][0], 1.5); near(inv[1][1], -0.5);
  const pr = grid('=MMULT(A1:B2,A1:B2)', m);
  assert.deepEqual([pr[0][0], pr[0][1], pr[1][0], pr[1][1]], [7, 10, 15, 22]);
  assert.equal(grid('=MUNIT(3)')[2][2], 1);
});

test('dynamic arrays', () => {
  const m = [[0, 0, '1'], [0, 1, '2'], [0, 2, '3'], [1, 0, '4'], [1, 1, '5'], [1, 2, '6']] as [number, number, string][];
  assert.deepEqual(grid('=TAKE(A1:C2,1,2)', m)[0].slice(0, 3), [1, 2, null]);
  assert.deepEqual(grid('=TAKE(A1:C2,-1)', m)[0].slice(0, 4), [4, 5, 6, null]);
  assert.deepEqual(grid('=DROP(A1:C2,1,1)', m)[0].slice(0, 3), [5, 6, null]);
  assert.deepEqual(grid('=VSTACK(A1:C1,A2:C2)', m).slice(0, 2).map((r) => r.slice(0, 3)), [[1, 2, 3], [4, 5, 6]]);
  assert.deepEqual(grid('=HSTACK(A1:A2,B1:B2)', m).slice(0, 2).map((r) => r.slice(0, 2)), [[1, 2], [4, 5]]);
  assert.deepEqual(grid('=CHOOSECOLS(A1:C2,3,1)', m).slice(0, 2).map((r) => r.slice(0, 2)), [[3, 1], [6, 4]]);
  assert.deepEqual(grid('=CHOOSEROWS(A1:C2,-1)', m)[0].slice(0, 3), [4, 5, 6]);
  assert.deepEqual(grid('=TOCOL(A1:C2)', m).map((r) => r[0]).slice(0, 6), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(grid('=TOCOL(A1:C2,0,TRUE)', m).map((r) => r[0]).slice(0, 4), [1, 4, 2, 5]);
  assert.deepEqual(grid('=TOROW(A1:B2)', m)[0].slice(0, 5), [1, 2, 4, 5, null]);
  assert.deepEqual(grid('=WRAPROWS(A1:C2,2,0)', m).slice(0, 3).map((r) => r.slice(0, 2)), [[1, 2], [3, 4], [5, 6]]);
  assert.deepEqual(grid('=EXPAND(A1:B1,2,3,0)', m).slice(0, 2).map((r) => r.slice(0, 3)), [[1, 2, 0], [0, 0, 0]]);
  assert.equal(calc('=XMATCH(5,A2:C2)', m), 2);
  assert.equal(calc('=XMATCH(2.5,A1:C1,1)', m), 3);
  assert.equal(calc('=XMATCH(2.5,A1:C1,-1)', m), 2);
  assert.equal(calc('=SUM(RANDARRAY(2,3,1,1))'), 6);
  assert.equal(calc('=ROWS(RANDARRAY(4,2))'), 4);
});

test('text', () => {
  assert.deepEqual(grid('=TEXTSPLIT("a,b;c,d",",",";")').slice(0, 2).map((r) => r.slice(0, 2)), [['a', 'b'], ['c', 'd']]);
  assert.equal(calc('=TEXTBEFORE("red-green-blue","-",2)'), 'red-green');
  assert.equal(calc('=TEXTAFTER("red-green-blue","-")'), 'green-blue');
  assert.equal(calc('=TEXTAFTER("red-green-blue","-",-1)'), 'blue');
  assert.equal(calc('=TEXTAFTER("abc","x","1",0,0,"none")'), 'none');
  assert.equal(calc('=REGEXEXTRACT("abc123def45","\\d+")'), '123');
  assert.deepEqual(grid('=REGEXEXTRACT("abc123def45","\\d+",1)').slice(0, 2).map((r) => r[0]), ['123', '45']);
  assert.equal(calc('=REGEXTEST("Hello","^hello$",1)'), true);
  assert.equal(calc('=REGEXREPLACE("a1b22","\\d+","#")'), 'a#b#');
  assert.equal(calc('=NUMBERVALUE("1.234,5",",",".")'), 1234.5);
  assert.equal(calc('=NUMBERVALUE("50%")'), 0.5);
  assert.equal(calc('=DOLLAR(1234.567,1)'), '$1,234.6');
  assert.equal(calc('=UNICODE("A")'), 65);
  assert.equal(calc('=UNICHAR(97)'), 'a');
  assert.equal(calc('=ARRAYTOTEXT(A1:B1)', [[0, 0, '1'], [0, 1, 'x']]), '1, x');
});

test('number systems and engineering', () => {
  assert.equal(calc('=ROMAN(1999)'), 'MCMXCIX');
  assert.equal(calc('=ARABIC("MCMXCIX")'), 1999);
  assert.equal(calc('=BASE(255,16)'), 'FF');
  assert.equal(calc('=BASE(5,2,8)'), '00000101');
  assert.equal(calc('=DECIMAL("FF",16)'), 255);
  assert.equal(calc('=BITAND(13,25)'), 9);
  assert.equal(calc('=BITOR(13,25)'), 29);
  assert.equal(calc('=BITXOR(13,25)'), 20);
  assert.equal(calc('=BITLSHIFT(4,2)'), 16);
  assert.equal(calc('=BITRSHIFT(16,2)'), 4);
  assert.equal(calc('=DEC2BIN(10)'), '1010');
  assert.equal(calc('=DEC2BIN(10,8)'), '00001010');
  assert.equal(calc('=DEC2BIN(-1)'), '1111111111');
  assert.equal(calc('=BIN2DEC("1111111111")'), -1);
  assert.equal(calc('=HEX2DEC("FF")'), 255);
  assert.equal(calc('=DEC2HEX(255)'), 'FF');
  assert.equal(calc('=OCT2DEC("17")'), 15);
  near(calc('=CONVERT(1,"mi","km")'), 1.609344, 1e-9);
  near(calc('=CONVERT(100,"C","F")'), 212, 1e-9);
  near(calc('=CONVERT(1,"hr","min")'), 60, 1e-9);
  assert.equal(String(calc('=CONVERT(1,"m","kg")')).startsWith('#N/A'), true);
});

test('AGGREGATE', () => {
  const c = [[0, 0, '1'], [1, 0, '=1/0'], [2, 0, '5'], [3, 0, '9']] as [number, number, string][];
  assert.equal(calc('=AGGREGATE(9,6,A1:A4)', c), 15);
  assert.equal(calc('=AGGREGATE(4,6,A1:A4)', c), 9);
  assert.equal(calc('=AGGREGATE(14,6,A1:A4,2)', c), 5);
  assert.equal(calc('=AGGREGATE(12,6,A1:A4)', c), 5);
  assert.ok(String(calc('=AGGREGATE(9,4,A1:A4)', c)).startsWith('#'));
});

test('LET, LAMBDA, MAP, REDUCE, SCAN, BYROW, BYCOL, MAKEARRAY', () => {
  const nums: [number, number, string][] = [[0, 0, '1'], [1, 0, '2'], [2, 0, '3'], [3, 0, '4'], [0, 1, '10'], [1, 1, '20'], [2, 1, '30'], [3, 1, '40']];
  assert.equal(calc('=LET(x,5,y,x*2,x+y)'), 15);
  assert.equal(calc('=LET(x,A1:A4,SUM(x*x))', nums), 30);
  assert.equal(calc('=LET(f,LAMBDA(a,b,a*b+1),f(3,4))'), 13);
  assert.equal(calc('=LET(x,2,f,LAMBDA(a,a+x),LET(x,100,f(1)))'), 3); // lambda keeps the x it was made with
  assert.deepEqual(grid('=MAP(A1:A4,LAMBDA(v,v*v))', nums).slice(0, 4).map((r) => r[0]), [1, 4, 9, 16]);
  assert.deepEqual(grid('=MAP(A1:A4,B1:B4,LAMBDA(p,q,p+q))', nums).slice(0, 4).map((r) => r[0]), [11, 22, 33, 44]);
  assert.equal(calc('=REDUCE(0,A1:A4,LAMBDA(acc,v,acc+v))', nums), 10);
  assert.equal(calc('=REDUCE(A1:A4,LAMBDA(acc,v,acc*v))', nums), 24); // no initial value: first item
  assert.deepEqual(grid('=SCAN(0,A1:A4,LAMBDA(acc,v,acc+v))', nums).slice(0, 4).map((r) => r[0]), [1, 3, 6, 10]);
  assert.deepEqual(grid('=BYROW(A1:B4,LAMBDA(r,SUM(r)))', nums).slice(0, 4).map((r) => r[0]), [11, 22, 33, 44]);
  assert.deepEqual(grid('=BYCOL(A1:B4,LAMBDA(c,MAX(c)))', nums)[0].slice(0, 2), [4, 40]);
  const mk = grid('=MAKEARRAY(2,3,LAMBDA(r,c,r*10+c))');
  assert.deepEqual(mk.slice(0, 2).map((r) => r.slice(0, 3)), [[11, 12, 13], [21, 22, 23]]);
  assert.deepEqual(grid('=LET(s,SEQUENCE(3),MAP(s,LAMBDA(v,v*2)))').slice(0, 3).map((r) => r[0]), [2, 4, 6]);
  // errors: wrong number of parameters, duplicate parameter, a lambda left in a cell
  assert.equal(String(calc('=LET(f,LAMBDA(a,a),f(1,2))')), '#VALUE!');
  assert.equal(String(calc('=LAMBDA(a,a+1)')), '#CALC!');
  assert.equal(String(calc('=LET(x,1)')), '#VALUE!');
  assert.equal(String(calc('=LET(x,1,y)')), '#NAME?');
});

test('OFFSET, ISFORMULA, FORMULATEXT, SHEET, SHEETS', () => {
  const d: [number, number, string][] = [[0, 0, '1'], [1, 0, '2'], [2, 0, '3'], [3, 0, '4'], [1, 1, '=A2*2']];
  assert.equal(calc('=OFFSET(A1,2,0)', d), 3);
  assert.equal(calc('=SUM(OFFSET(A1,1,0,3,1))', d), 9);
  assert.equal(calc('=SUM(OFFSET(A1:A2,2,0))', d), 7); // keeps the 2-row height
  assert.equal(calc('=SUM(OFFSET(A4,-3,0,2))', d), 3);
  assert.equal(String(calc('=OFFSET(A1,-1,0)', d)), '#REF!');
  assert.equal(calc('=ISFORMULA(B2)', d), true);
  assert.equal(calc('=ISFORMULA(A1)', d), false);
  assert.equal(calc('=FORMULATEXT(B2)', d), '=A2*2');
  assert.equal(String(calc('=FORMULATEXT(A1)', d)), '#N/A');
  assert.equal(calc('=SHEET()'), 1);
  assert.equal(calc('=SHEETS()'), 1);
});

const people: [number, number, string][] = [
  [0, 0, 'Dept'], [0, 1, 'Sales'], [0, 2, 'Qtr'],
  [1, 0, 'B'], [1, 1, '10'], [1, 2, 'Q1'],
  [2, 0, 'A'], [2, 1, '20'], [2, 2, 'Q2'],
  [3, 0, 'B'], [3, 1, '30'], [3, 2, 'Q2'],
  [4, 0, 'A'], [4, 1, '5'], [4, 2, 'Q1'],
];
test('GROUPBY and PIVOTBY', () => {
  const g = grid('=GROUPBY(A2:A5,B2:B5,SUM)', people);
  assert.deepEqual(g.slice(0, 3).map((r) => r.slice(0, 2)), [['A', 25], ['B', 40], ['Total', 65]]);
  const h = grid('=GROUPBY(A1:A5,B1:B5,SUM)', people); // headers detected and shown
  assert.deepEqual(h.slice(0, 4).map((r) => r.slice(0, 2)), [['Dept', 'Sales'], ['A', 25], ['B', 40], ['Total', 65]]);
  const d = grid('=GROUPBY(A2:A5,B2:B5,SUM,0,0,-2)', people); // no total, sort by value desc
  assert.deepEqual(d.slice(0, 2).map((r) => r.slice(0, 2)), [['B', 40], ['A', 25]]);
  const f = grid('=GROUPBY(A2:A5,B2:B5,LAMBDA(v,MAX(v)),0,0,1,C2:C5="Q2")', people);
  assert.deepEqual(f.slice(0, 2).map((r) => r.slice(0, 2)), [['A', 20], ['B', 30]]);
  const p = grid('=PIVOTBY(A2:A5,C2:C5,B2:B5,SUM)', people);
  assert.deepEqual(p.slice(0, 4).map((r) => r.slice(0, 4)), [['', 'Q1', 'Q2', 'Total'], ['A', 5, 20, 25], ['B', 10, 30, 40], ['Total', 15, 50, 65]]);
  const q = grid('=PIVOTBY(A2:A5,C2:C5,B2:B5,COUNT,0,0,1,0)', people);
  assert.deepEqual(q.slice(0, 3).map((r) => r.slice(0, 3)), [['', 'Q1', 'Q2'], ['A', 1, 1], ['B', 1, 1]]);
});

test('PIVOTBY with several functions at once', () => {
  // the test grid shows 5 columns: with no column totals that is label + 2 columns × 2 functions
  const m = grid('=PIVOTBY(A2:A5,C2:C5,B2:B5,HSTACK(SUM,COUNT),0,0,1,0)', people);
  assert.deepEqual(m[0], ['', 'Q1 (SUM)', 'Q1 (COUNT)', 'Q2 (SUM)', 'Q2 (COUNT)']);
  assert.deepEqual(m[1], ['A', 5, 1, 20, 1]);
  assert.deepEqual(m[2], ['B', 10, 1, 30, 1]);
  // with column totals: label + one column × 2 functions + total × 2 functions (filtered to Q1)
  const t = grid('=PIVOTBY(A2:A5,C2:C5,B2:B5,HSTACK(SUM,COUNT),0,1,1,1,1,C2:C5="Q1")', people);
  assert.deepEqual(t[0], ['', 'Q1 (SUM)', 'Q1 (COUNT)', 'Total (SUM)', 'Total (COUNT)']);
  assert.deepEqual(t[3], ['Total', 15, 2, 15, 2]);
});

test('GROUPBY with several functions at once', () => {
  const m = grid('=GROUPBY(A1:A5,B1:B5,HSTACK(SUM,COUNT,AVERAGE))', people);
  assert.deepEqual(m[0].slice(0, 4), ['Dept', 'Sales (SUM)', 'Sales (COUNT)', 'Sales (AVERAGE)']);
  assert.deepEqual(m[1].slice(0, 4), ['A', 25, 2, 12.5]);
  assert.deepEqual(m[2].slice(0, 4), ['B', 40, 2, 20]);
  assert.deepEqual(m[3].slice(0, 4), ['Total', 65, 4, 16.25]);
  const n = grid('=GROUPBY(A2:A5,B2:B5,HSTACK(MIN,MAX),0,0,1)', people);
  assert.deepEqual(n.slice(0, 2).map((r) => r.slice(0, 3)), [['A', 5, 20], ['B', 10, 30]]);
});

const geo: [number, number, string][] = [
  [0, 0, 'N'], [0, 1, 'x'], [0, 2, '1'],
  [1, 0, 'S'], [1, 1, 'y'], [1, 2, '2'],
  [2, 0, 'N'], [2, 1, 'z'], [2, 2, '4'],
  [3, 0, 'N'], [3, 1, 'x'], [3, 2, '8'],
];
test('GROUPBY subtotals (total depth 2) and Persian labels', () => {
  const r = grid('=GROUPBY(A1:B4,C1:C4,SUM,0,2)', geo).slice(0, 7).map((x) => x.slice(0, 3));
  assert.deepEqual(r.slice(0, 6), [['N', 'x', 9], ['N', 'z', 4], ['N Total', '', 13], ['S', 'y', 2], ['S Total', '', 2], ['Total', '', 15]]);
  const top = grid('=GROUPBY(A1:B4,C1:C4,SUM,0,-2)', geo).slice(0, 6).map((x) => x.slice(0, 3));
  assert.deepEqual(top, [['Total', '', 15], ['N Total', '', 13], ['N', 'x', 9], ['N', 'z', 4], ['S Total', '', 2], ['S', 'y', 2]]);
  const d1 = grid('=GROUPBY(A1:B4,C1:C4,SUM,0,1)', geo).slice(0, 4).map((x) => x.slice(0, 3));
  assert.equal(d1[3][0], 'Total');
  // right-to-left sheet writes the labels in Persian
  let sh = setCells(newSheet('s', 'S'), [...geo, [0, 8, '=GROUPBY(A1:B4,C1:C4,SUM,0,2)']].map(([r0, c, raw]) => ({ r: r0 as number, c: c as number, raw: raw as string })));
  sh = { ...sh, rtl: true };
  const wb = new Workbook([sh]);
  assert.equal(wb.get(0, 2, 8), 'جمع N');
  assert.equal(wb.get(0, 5, 8), 'جمع کل');
  const pv = setCells({ ...newSheet('s', 'S'), rtl: true }, [[0, 0, 'a'], [0, 1, 'p'], [0, 2, '1'], [1, 0, 'b'], [1, 1, 'q'], [1, 2, '2'], [0, 8, '=PIVOTBY(A1:A2,B1:B2,C1:C2,SUM)']].map(([r0, c, raw]) => ({ r: r0 as number, c: c as number, raw: raw as string })));
  assert.equal(new Workbook([pv]).get(0, 0, 11), 'جمع کل');
});

test('LAMBDA called directly, recursion through LET, ISOMITTED', () => {
  assert.equal(calc('=LAMBDA(x, y, x*y+1)(3, 4)'), 13);
  assert.equal(calc('=LET(f, LAMBDA(x, x+1), f(1)+LAMBDA(a, a*2)(5))'), 12);
  assert.equal(calc('=LET(fact, LAMBDA(n, IF(n<=1, 1, n*fact(n-1))), fact(6))'), 720);
  assert.equal(calc('=LET(fib, LAMBDA(n, IF(n<2, n, fib(n-1)+fib(n-2))), fib(12))'), 144);
  assert.equal(calc('=LET(f, LAMBDA(x, y, IF(ISOMITTED(y), x, x+y)), f(5)*100+f(5,1))'), 506);
  const code = (f: string) => String((calc(f) as { code?: string })?.code ?? calc(f));
  assert.equal(code('=LET(loop, LAMBDA(n, loop(n+1)), loop(1))'), '#NUM!'); // endless recursion is stopped
  assert.equal(code('=LAMBDA(x, x)(1, 2)'), '#VALUE!');
  assert.equal(code('=SUM(1,2)(3)'), '#VALUE!');
});

test('SUDOKU / SUDOKU_SOLVE sheet functions', () => {
  assert.equal(calc('=ROWS(SUDOKU(2,5))'), 9);
  assert.equal(calc('=COLUMNS(SUDOKU("hard",5))'), 9);
  // a seeded puzzle solved gives a full valid grid: every row sums to 45
  assert.equal(calc('=SUM(SUDOKU_SOLVE(SUDOKU(3,42)))'), 405);
  assert.equal(calc('=COUNT(SUDOKU(1,9))'), 40);
  assert.ok(calc('=SUDOKU(9)') instanceof Error || String(calc('=SUDOKU(9)')).includes('#'));
});

test('batch 4: Bessel, base conversion, complex trig, depreciation, misc — values from the Excel documentation', () => {
  near(calc('=BESSELI(1.5,1)'), 0.981666428, 1e-8);
  near(calc('=BESSELJ(1.9,2)'), 0.329925829, 2e-7); // Excel's own value is only good to ~1e-7; ours is the exact one
  near(calc('=BESSELK(1.5,1)'), 0.277387804, 1e-8);
  near(calc('=BESSELY(2.5,1)'), 0.145918138, 1e-8);
  assert.equal(calc('=BIN2OCT("1111",3)'), '017');
  assert.equal(calc('=OCT2BIN("3",3)'), '011');
  assert.equal(calc('=OCT2HEX("100",4)'), '0040');
  assert.equal(calc('=HEX2OCT("F",3)'), '017');
  assert.equal(calc('=IMSIN("3+4i")'), '3.85373803791938-27.0168132580039i');
  assert.equal(calc('=IMCOS("1+i")'), '0.833730025131149-0.988897705762865i');
  assert.equal(calc('=IMLOG2("3+4i")'), '2.32192809488736+1.33780421245098i');
  assert.equal(calc('=IMTAN("1+i")'), '0.271752585319512+1.08392332733869i');
  assert.equal(calc('=IMSINH("4+3i")'), '-27.0168132580039+3.85373803791938i');
  near(calc('=AMORLINC(2400,39679,39813,300,1,0.15,1)'), 360);
  near(calc('=AMORDEGRC(2400,39679,39813,300,1,0.15,1)'), 776);
  near(calc('=ROUND(VDB(2400,300,3650,0,1),2)'), 1.32);
  near(calc('=ROUND(VDB(2400,300,120,6,18),2)'), 396.31);
  near(calc('=BETADIST(2,8,10,1,3)'), 0.685470581, 1e-8);
  assert.equal(calc('=LEFTB("abc",2)'), 'ab');
  assert.equal(calc('=ENCODEURL("a b/c?")'), 'a%20b%2Fc%3F');
  assert.equal(calc('=FORMATNUMBER(1234.5,1)'), '1,234.5');
  assert.equal(calc('=FORMATNUMBER(-0.5,2,FALSE,TRUE)'), '(.50)');
  near(calc('=PERCENTOF(A1:A2,A1:A4)', col([1, 1, 2, 4])), 0.25);
  near(calc('=PCTCHANGE(125,100)'), 0.25);
  near(calc('=PCTCHANGE(80,100)'), -0.2);
  near(calc('=PCTCHANGE(-50,-100)'), 0.5); // less negative = improvement
  assert.equal(String(calc('=PCTCHANGE(5,0)')), '#DIV/0!');
  assert.equal(String(calc('=PCTCHANGE("x",1)')), '#VALUE!');
  assert.equal(calc('=ISREF(A1)'), true);
  assert.equal(calc('=ISREF(5)'), false);
  assert.equal(calc('=CELL("address",B3)'), '$B$3');
  assert.equal(calc('=CELL("row",B3)'), 3);
  assert.equal(calc('=AREAS(A1:B3)'), 1);
  const lg = calc('=INDEX(LOGEST(A1:A4,B1:B4),1,1)', [...col([1, 2, 4, 8]), ...col([1, 2, 3, 4], 1)]);
  near(lg, 2, 1e-9);
  assert.equal(calc('=ROWS(TRIMRANGE(A1:A5))', [[1, 0, '7'], [2, 0, '8']]), 2);
});

test('ODDF* / ODDL* bonds (Excel documentation examples)', () => {
  const D = (y: number, m: number, d: number) => `DATE(${y},${m},${d})`;
  near(calc(`=ODDFPRICE(${D(2008, 11, 11)},${D(2021, 3, 1)},${D(2008, 10, 15)},${D(2009, 3, 1)},0.0785,0.0625,100,2,1)`), 113.597717, 1e-5);
  near(calc(`=ODDFYIELD(${D(2008, 11, 11)},${D(2021, 3, 1)},${D(2008, 10, 15)},${D(2009, 3, 1)},0.0575,84.5,100,2,0)`), 0.0772455, 1e-6);
  near(calc(`=ODDLPRICE(${D(2008, 2, 7)},${D(2008, 6, 15)},${D(2007, 10, 15)},0.0375,0.0405,100,2,0)`), 99.87829, 1e-5);
  near(calc(`=ODDLYIELD(${D(2008, 4, 20)},${D(2008, 6, 15)},${D(2007, 12, 24)},0.0375,99.875,100,2,0)`), 0.045192, 1e-6);
  // price ↔ yield round trip
  const p = calc(`=ODDFPRICE(${D(2008, 11, 11)},${D(2021, 3, 1)},${D(2008, 10, 15)},${D(2009, 3, 1)},0.0785,0.0625,100,2,1)`) as number;
  near(calc(`=ODDFYIELD(${D(2008, 11, 11)},${D(2021, 3, 1)},${D(2008, 10, 15)},${D(2009, 3, 1)},0.0785,${p},100,2,1)`), 0.0625, 1e-8);
  assert.equal(String(calc(`=ODDFPRICE(${D(2009, 1, 1)},${D(2021, 3, 1)},${D(2008, 10, 15)},${D(2008, 12, 1)},0.05,0.05,100,2,1)`)), '#NUM!'); // first coupon before settlement
});
