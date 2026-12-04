import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Workbook, newSheet, setCells } from '../src/core/sheet';

const calc = (formula: string, cells: [number, number, string][] = []) => {
  const sh = setCells(newSheet('s', 'S'), ([...cells, [0, 8, formula]] as [number, number, string][]).map(([r, c, raw]) => ({ r, c, raw })));
  return new Workbook([sh]).get(0, 0, 8);
};
const col = (vals: (number | string)[], c = 0): [number, number, string][] => vals.map((v, i) => [i, c, String(v)]);
const near = (f: string, b: number, eps = 1e-6, cells: [number, number, string][] = []) => { const a = calc(f, cells); assert.ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${f}: ${a} vs ${b}`); };

test('combinatorics and number functions', () => {
  near('=COMBIN(8,2)', 28); near('=COMBINA(4,3)', 20); near('=PERMUT(100,3)', 970200); near('=PERMUTATIONA(3,2)', 9);
  near('=MULTINOMIAL(2,3,4)', 1260); near('=FACTDOUBLE(7)', 105); near('=SQRTPI(2)', 2.5066282746);
  near('=CEILING.MATH(-5.5,2,-1)', -6); near('=CEILING.MATH(-5.5,2)', -4); near('=FLOOR.MATH(-5.5,2)', -6); near('=FLOOR.MATH(-5.5,2,-1)', -4);
  near('=CEILING.MATH(24.3,5)', 25); near('=DELTA(5,4)', 0); near('=GESTEP(5,4)', 1);
});

test('hyperbolic and special', () => {
  near('=SINH(1)', 1.1752011936); near('=COSH(1)', 1.5430806348); near('=TANH(0.5)', 0.4621171573);
  near('=ASINH(1)', 0.8813735870); near('=ACOSH(2)', 1.3169578969); near('=ATANH(0.5)', 0.5493061443);
  near('=COT(1)', 0.6420926159); near('=ACOT(1)', Math.PI / 4); near('=SEC(0)', 1);
  near('=ERF(1)', 0.8427007929, 1e-9); near('=ERF(0,1)', 0.8427007929, 1e-9); near('=ERFC(1)', 0.1572992071, 1e-9);
  near('=GAMMALN(4.5)', 2.4537365708, 1e-9); near('=GAMMA(5)', 24); near('=GAMMA(0.5)', Math.sqrt(Math.PI), 1e-9);
  near('=GAUSS(1)', 0.3413447461, 1e-9); near('=PHI(0)', 0.3989422804, 1e-9);
  near('=FISHER(0.75)', 0.9729550745, 1e-9); near('=FISHERINV(0.9729550745)', 0.75, 1e-9);
  near('=STANDARDIZE(42,40,1.5)', 1.3333333333);
});

test('descriptive statistics', () => {
  const d = col([4, 5, 8, 7, 11, 4, 3]);
  near('=GEOMEAN(A1:A7)', 5.4766, 1e-3, d); near('=HARMEAN(A1:A7)', 5.028376, 1e-5, d);
  near('=AVEDEV(A1:A7)', 2.2857142857, 1e-9, d); near('=DEVSQ(A1:A7)', 48, 1e-9, d);
  const k = col([3, 4, 5, 2, 3, 4, 5, 6, 4, 7]);
  near('=KURT(A1:A10)', -0.151799637, 1e-8, k); near('=SKEW(A1:A10)', 0.3595430, 1e-6, k); near('=SKEW.P(A1:A10)', 0.3033, 1e-3, k);
  near('=TRIMMEAN(A1:A10,0.2)', 4.25, 1e-9, k);
  near('=SUMX2MY2(A1:A3,B1:B3)', 25 + 4 + 1 - 1 - 4 - 9, 1e-9, [...col([5, 2, 1]), ...col([1, 2, 3], 1)]);
  near('=SUMXMY2(A1:A3,B1:B3)', 20, 1e-9, [...col([5, 2, 1]), ...col([1, 2, 3], 1)]);
  near('=PERCENTRANK.INC(A1:A10,2)', 0.333, 1e-9, col([13, 12, 11, 8, 4, 3, 2, 1, 1, 1]));
  near('=PERCENTRANK.INC(A1:A10,8)', 0.666, 1e-9, col([13, 12, 11, 8, 4, 3, 2, 1, 1, 1]));
  near('=RANK.AVG(3,A1:A5)', 3.5, 1e-9, col([1, 3, 3, 5, 7]).reverse());
  near('=MAXA(A1:A3)', 1, 1e-9, [[0, 0, 'x'], [1, 0, 'TRUE'], [2, 0, '-3']]);
  near('=PEARSON(A1:A3,B1:B3)', 1, 1e-9, [...col([1, 2, 3]), ...col([2, 4, 6], 1)]);
});

test('discrete distributions', () => {
  near('=BINOM.DIST(6,10,0.5,FALSE)', 0.2050781250, 1e-9); near('=BINOM.DIST(6,10,0.5,TRUE)', 0.8281250, 1e-9);
  near('=BINOM.DIST.RANGE(60,0.75,45,50)', 0.5236, 1e-3); near('=BINOM.INV(6,0.5,0.75)', 4);
  near('=POISSON.DIST(2,5,FALSE)', 0.0842243, 1e-6); near('=POISSON.DIST(2,5,TRUE)', 0.1246520, 1e-6);
  near('=NEGBINOM.DIST(10,5,0.25,FALSE)', 0.0550487, 1e-6); near('=NEGBINOM.DIST(10,5,0.25,TRUE)', 0.3135141, 1e-6);
  near('=HYPGEOM.DIST(1,4,8,20,FALSE)', 0.3632610, 1e-6); near('=HYPGEOM.DIST(1,4,8,20,TRUE)', 0.4654283, 1e-6);
});

test('continuous distributions', () => {
  near('=EXPON.DIST(0.2,10,TRUE)', 0.8646647, 1e-6); near('=EXPON.DIST(0.2,10,FALSE)', 1.3533528, 1e-6);
  near('=WEIBULL.DIST(105,20,100,TRUE)', 0.9295813, 1e-6); near('=WEIBULL.DIST(105,20,100,FALSE)', 0.0355889, 1e-6);
  near('=GAMMA.DIST(10.00001131,9,2,TRUE)', 0.0681, 1e-3); near('=GAMMA.DIST(10.00001131,9,2,FALSE)', 0.0326, 1e-3);
  near('=GAMMA.INV(0.068094,9,2)', 10, 1e-3);
  near('=BETA.DIST(2,8,10,TRUE,1,3)', 0.6854706, 1e-6); near('=BETA.DIST(2,8,10,FALSE,1,3)', 1.4837646, 1e-6);
  near('=BETA.INV(0.6854706,8,10,1,3)', 2, 1e-5);
  near('=CHISQ.DIST(0.5,1,TRUE)', 0.5205, 1e-3); near('=CHISQ.DIST(0.5,1,FALSE)', 0.4393913, 1e-6);
  near('=CHISQ.DIST.RT(18.307,10)', 0.0500006, 1e-5); near('=CHISQ.INV(0.93,1)', 3.283020, 1e-5); near('=CHISQ.INV.RT(0.050001,10)', 18.306973, 1e-4);
  near('=F.DIST(15.2069,6,4,TRUE)', 0.99, 1e-4); near('=F.DIST(15.2069,6,4,FALSE)', 0.0012238, 1e-6);
  near('=F.DIST.RT(15.2069,6,4)', 0.01, 1e-4); near('=F.INV(0.01,6,4)', 0.10930991, 1e-6); near('=F.INV.RT(0.01,6,4)', 15.206865, 1e-4);
  near('=LOGNORM.DIST(4,3.5,1.2,TRUE)', 0.0390836, 1e-6); near('=LOGNORM.DIST(4,3.5,1.2,FALSE)', 0.0176176, 1e-6);
  near('=LOGNORM.INV(0.0390836,3.5,1.2)', 4, 1e-5);
  near('=CONFIDENCE.T(0.05,1,50)', 0.2841961, 1e-6);
  near('=Z.TEST(A1:A10,4)', 0.090574, 1e-5, col([3, 6, 7, 8, 6, 5, 4, 2, 1, 9]));
  near('=CHISQ.TEST(A1:B3,C1:D3)', 0.0003082, 1e-6, [[0, 0, '58'], [0, 1, '35'], [1, 0, '11'], [1, 1, '25'], [2, 0, '10'], [2, 1, '23'], [0, 2, '45.35'], [0, 3, '47.65'], [1, 2, '17.56'], [1, 3, '18.44'], [2, 2, '16.09'], [2, 3, '16.91']]);
});

test('legacy aliases agree with modern names', () => {
  near('=NORMSDIST(1)', 0.8413447, 1e-6); near('=NORMDIST(42,40,1.5,TRUE)', 0.9087888, 1e-6);
  near('=FDIST(15.2069,6,4)', 0.01, 1e-4); near('=CHIDIST(18.307,10)', 0.0500006, 1e-5);
  near('=TDIST(1.959999998,60,2)', 0.0546449, 1e-5); near('=BINOMDIST(6,10,0.5,FALSE)', 0.205078125, 1e-9);
  near('=POISSON(2,5,FALSE)', 0.0842243, 1e-6); near('=CRITBINOM(6,0.5,0.75)', 4); near('=CONFIDENCE(0.05,2.5,50)', 0.6929519, 1e-6);
});

test('finance helpers', () => {
  near('=PDURATION(0.025,2000,2200)', 3.8598662, 1e-6); near('=RRI(96,10000,11000)', 0.0009933, 1e-6);
  near('=FVSCHEDULE(1,A1:A3)', 1.3308, 1e-4, col([0.09, 0.11, 0.1]));
  near('=ISPMT(0.1,1,3,8000000)', -533333.33, 1e-1);
  near('=DOLLARDE(1.02,16)', 1.125, 1e-9); near('=DOLLARFR(1.125,16)', 1.02, 1e-9);
  near('=CUMIPMT(0.09/12,360,125000,1,1,0)', -937.5, 1e-6); near('=CUMPRINC(0.09/12,360,125000,13,24,0)', -934.1071, 1e-3);
  near('=TBILLPRICE(DATE(2008,3,31),DATE(2008,6,1),0.09)', 98.45, 1e-2); near('=TBILLYIELD(DATE(2008,3,31),DATE(2008,6,1),98.45)', 0.0914, 1e-3);
  near('=TBILLEQ(DATE(2008,3,31),DATE(2008,6,1),0.0914)', 0.0942, 1e-3);
  near('=DISC(DATE(2018,1,25),DATE(2018,6,15),97.975,100,1)', 0.052420, 1e-5);
  near('=INTRATE(DATE(2008,2,15),DATE(2008,5,15),1000000,1014420,2)', 0.05768, 1e-4);
  near('=RECEIVED(DATE(2008,2,15),DATE(2008,5,15),1000000,0.0575,2)', 1014584.65, 1);
  near('=DAYS360(DATE(2011,1,30),DATE(2011,2,1))', 1); near('=DAYS360(DATE(2011,1,1),DATE(2011,12,31))', 360);
});

test('info and time', () => {
  assert.equal(calc('=ISNONTEXT(5)'), true); assert.equal(calc('=TYPE("a")'), 2); assert.equal(calc('=TYPE(1)'), 1); assert.equal(calc('=ERROR.TYPE(1/0)'), 2);
  near('=TIMEVALUE("2:24 AM")', 0.1, 1e-9); near('=TIMEVALUE("18:30:15")', (18 * 3600 + 30 * 60 + 15) / 86400, 1e-9);
});

test('database functions', () => {
  const db: [number, number, string][] = [];
  const rows = [['Tree', 'Height', 'Age', 'Yield'], ['Apple', '18', '20', '14'], ['Pear', '12', '12', '10'], ['Cherry', '13', '14', '9'], ['Apple', '14', '15', '10'], ['Pear', '9', '8', '8'], ['Apple', '8', '9', '6']];
  rows.forEach((r, i) => r.forEach((v, j) => db.push([i, j, v])));
  db.push([0, 5, 'Tree'], [1, 5, 'Apple'], [0, 6, 'Height'], [1, 6, '>10']);
  near('=DSUM(A1:D7,"Yield",F1:F2)', 30, 1e-9, db);
  near('=DCOUNT(A1:D7,"Age",F1:G2)', 2, 1e-9, db);
  near('=DAVERAGE(A1:D7,"Yield",F1:G2)', 12, 1e-9, db);
  near('=DMAX(A1:D7,3,F1:G2)', 20, 1e-9, db); near('=DMIN(A1:D7,"Age",F1:F2)', 9, 1e-9, db);
  near('=DPRODUCT(A1:D7,"Yield",F1:G2)', 140, 1e-9, db);
  assert.ok(String(calc('=DGET(A1:D7,"Yield",F1:F2)', db)).startsWith('#'));
  near('=DGET(A1:D7,"Yield",F1:G2)', 14, 1e-9, [...db.filter((c) => !(c[0] === 1 && c[1] === 6)), [1, 6, '>15']]);
});

test('complex numbers', () => {
  assert.equal(calc('=COMPLEX(3,4)'), '3+4i'); assert.equal(calc('=COMPLEX(0,-1,"j")'), '-j'); assert.equal(calc('=COMPLEX(5,0)'), '5');
  near('=IMABS("5+12i")', 13); near('=IMREAL("6-9i")', 6); near('=IMAGINARY("3+4i")', 4); near('=IMARGUMENT("3+4i")', 0.927295218, 1e-8);
  assert.equal(calc('=IMSUM("3+4i","5-3i")'), '8+i'); assert.equal(calc('=IMSUB("13+4i","5+3i")'), '8+i');
  assert.equal(calc('=IMPRODUCT("3+4i","5-3i")'), '27+11i'); assert.equal(calc('=IMDIV("-238+240i","10+24i")'), '5+12i');
  assert.equal(calc('=IMCONJUGATE("3+4i")'), '3-4i'); assert.equal(calc('=IMSQRT("1+i")'), '1.09868411346781+0.455089860562227i');
  assert.equal(calc('=IMPOWER("2+3i",2)'), '-5+12i'.replace('12', '12'));
});

test('MODE.MULT spills; MDETERM works', () => {
  const sh = setCells(newSheet('s', 'S'), [...col([1, 2, 2, 3, 3, 4]), [0, 8, '=MODE.MULT(A1:A6)']].map((x) => { const [r, c, raw] = x as [number, number, string]; return { r, c, raw }; }));
  const wb = new Workbook([sh]);
  assert.deepEqual([wb.get(0, 0, 8), wb.get(0, 1, 8)], [2, 3]);
  near('=MDETERM(A1:B2)', -2, 1e-9, [[0, 0, '1'], [0, 1, '2'], [1, 0, '3'], [1, 1, '4']]);
});

test('bond functions (values from Excel documentation)', () => {
  near('=PRICE(DATE(2008,2,15),DATE(2017,11,15),0.0575,0.065,100,2,0)', 94.63436162, 1e-6);
  near('=YIELD(DATE(2008,2,15),DATE(2016,11,15),0.0575,95.04287,100,2,0)', 0.065, 1e-6);
  near('=COUPNUM(DATE(2007,1,25),DATE(2008,11,15),2,1)', 4); near('=COUPDAYBS(DATE(2007,1,25),DATE(2008,11,15),2,1)', 71);
  near('=COUPDAYS(DATE(2007,1,25),DATE(2008,11,15),2,1)', 181); near('=COUPDAYSNC(DATE(2007,1,25),DATE(2008,11,15),2,1)', 110);
  near('=COUPPCD(DATE(2007,1,25),DATE(2008,11,15),2,1)-DATE(2006,11,15)', 0); near('=COUPNCD(DATE(2007,1,25),DATE(2008,11,15),2,1)-DATE(2007,5,15)', 0);
  near('=DURATION(DATE(2008,1,1),DATE(2016,1,1),0.08,0.09,2,1)', 5.993775, 1e-5); near('=MDURATION(DATE(2008,1,1),DATE(2016,1,1),0.08,0.09,2,1)', 5.73567, 1e-4);
  near('=ACCRINT(DATE(2008,3,1),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0)', 16.666667, 1e-5);
  near('=ACCRINTM(DATE(2008,4,1),DATE(2008,6,15),0.1,1000,3)', 20.54795, 1e-5);
  near('=PRICEDISC(DATE(2008,2,16),DATE(2008,3,1),0.0525,100,2)', 99.79583, 1e-5); near('=YIELDDISC(DATE(2008,2,16),DATE(2008,3,1),99.795,100,2)', 0.052823, 1e-5);
  near('=PRICEMAT(DATE(2008,2,15),DATE(2008,4,13),DATE(2007,11,11),0.061,0.061,0)', 99.98449888, 1e-6);
});
