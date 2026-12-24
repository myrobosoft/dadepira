import test from 'node:test';
import assert from 'node:assert/strict';
import { Workbook, newSheet, setCells } from '../src/core/sheet';
import { forceOnline, setOnlineFetch } from '../src/core/online';
import { bahtText, detectLanguage } from '../src/core/formulaExtra5';
import { onUdfChange } from '../src/core/udf';

const mk = (f: string) => setCells(newSheet('s', 'S'), [{ r: 0, c: 0, raw: f }]);
const val = (f: string): unknown => new Workbook([mk(f)]).get(0, 0, 0);
const wait = () => new Promise((r) => setTimeout(r, 20));

test('internet functions are off by default and say so', () => {
  forceOnline(null);
  assert.equal(String(val('=WEBSERVICE("https://example.com/x")')), '#OFFLINE!');
  assert.equal(String(val('=WEBSERVICE("ftp://x")')), '#VALUE!');
});

test('WEBSERVICE: #GETTING_DATA first, then the text, and the sheet is told to recalculate', async () => {
  forceOnline(true); let calls = 0; let refreshed = 0;
  setOnlineFetch(async (u) => { calls++; return 'hello ' + u.slice(-1); });
  const off = onUdfChange(() => refreshed++);
  assert.equal(String(val('=WEBSERVICE("https://example.com/a")')), '#GETTING_DATA');
  await wait();
  assert.ok(refreshed >= 1);
  assert.equal(val('=WEBSERVICE("https://example.com/a")'), 'hello a');
  assert.equal(calls, 1, 'second evaluation uses the cache');
  off(); forceOnline(null); setOnlineFetch(null);
});

test('a failed request shows #OFFLINE!', async () => {
  forceOnline(true); setOnlineFetch(async () => { throw new Error('net'); });
  val('=WEBSERVICE("https://example.com/b")'); await wait();
  assert.equal(String(val('=WEBSERVICE("https://example.com/b")')), '#OFFLINE!');
  forceOnline(null); setOnlineFetch(null);
});

test('TRANSLATE (MyMemory format) and STOCKHISTORY (Stooq CSV) parse their answers', async () => {
  forceOnline(true);
  setOnlineFetch(async (u) => u.includes('mymemory')
    ? JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'سلام' } })
    : 'Date,Open,High,Low,Close,Volume\n2024-01-02,10,12,9,11,1000\n2024-01-03,11,13,10,12,2000\n');
  val('=TRANSLATE("hello","en","fa")'); val('=STOCKHISTORY("AAPL",DATE(2024,1,1),DATE(2024,1,5))'); await wait();
  assert.equal(val('=TRANSLATE("hello","en","fa")'), 'سلام');
  assert.equal(val('=TRANSLATE("same","en","en")'), 'same');
  const sh = mk('=STOCKHISTORY("AAPL",DATE(2024,1,1),DATE(2024,1,5),0,1,0,1,2)');
  new Workbook([sh]); await wait();
  const wb2 = new Workbook([sh]);
  assert.equal(wb2.get(0, 0, 1), 'Close');
  assert.equal(wb2.get(0, 1, 1), 11);
  assert.equal(wb2.get(0, 2, 2), 11);
  forceOnline(null); setOnlineFetch(null);
});

test('DETECTLANGUAGE guesses by script and common words', () => {
  assert.equal(detectLanguage('سلام، حال شما چطور است؟ گچ'), 'fa');
  assert.equal(detectLanguage('مرحبا كيف حالك'), 'ar');
  assert.equal(detectLanguage('Привет мир'), 'ru');
  assert.equal(detectLanguage('こんにちは'), 'ja');
  assert.equal(detectLanguage('the cat is in the house and it is happy'), 'en');
  assert.equal(detectLanguage('le chat est dans la maison et il est content'), 'fr');
  assert.equal(detectLanguage('der Hund ist nicht in dem Haus und ich bin da'), 'de');
});

test('EUROCONVERT uses the fixed euro rates (Excel documentation example)', () => {
  assert.equal(val('=EUROCONVERT(1.2,"DEM","EUR")'), 0.61);
  assert.equal(val('=EUROCONVERT(100,"EUR","DEM")'), 195.58);
  assert.equal(val('=EUROCONVERT(100,"FRF","DEM")'), 29.82);
  assert.equal(String(val('=EUROCONVERT(1,"USD","EUR")')), '#VALUE!');
});

test('BAHTTEXT spells amounts in Thai', () => {
  assert.equal(bahtText(1234), 'หนึ่งพันสองร้อยสามสิบสี่บาทถ้วน');
  assert.equal(bahtText(11), 'สิบเอ็ดบาทถ้วน');
  assert.equal(bahtText(21), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.equal(bahtText(101), 'หนึ่งร้อยเอ็ดบาทถ้วน');
  assert.equal(bahtText(1000000), 'หนึ่งล้านบาทถ้วน');
  assert.equal(bahtText(25.5), 'ยี่สิบห้าบาทห้าสิบสตางค์');
  assert.equal(bahtText(0), 'ศูนย์บาทถ้วน');
  assert.equal(bahtText(1), 'หนึ่งบาทถ้วน');
  assert.equal(val('=INFO("recalc")'), 'Automatic');
});

test('IMAGE: web pictures need Internet functions (alt text shows when off); embedded pictures and bad addresses', () => {
  forceOnline(null);
  assert.equal(String(val('=IMAGE("https://example.com/a.png")')), '#OFFLINE!');
  assert.equal(val('=IMAGE("https://example.com/a.png","Logo")'), 'Logo');
  const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  assert.equal(val(`=IMAGE("${dataUrl}")`), dataUrl, 'an embedded picture needs no network');
  assert.equal(String(val('=IMAGE("javascript:alert(1)")')), '#VALUE!');
  assert.equal(String(val('=IMAGE("data:image/svg+xml;base64,AAAA")')), '#VALUE!', 'svg is not accepted');
  forceOnline(true);
  assert.equal(val('=IMAGE("https://example.com/a.png","Logo")'), 'https://example.com/a.png');
  forceOnline(null);
});

test('web CSV address: Google Sheets links become export links, other https addresses stay, others are refused', async () => {
  const { webCsvUrl, fetchWebText } = await import('../src/core/online');
  assert.equal(webCsvUrl('https://docs.google.com/spreadsheets/d/AbC_123-x/edit#gid=456'), 'https://docs.google.com/spreadsheets/d/AbC_123-x/export?format=csv&gid=456');
  assert.equal(webCsvUrl('https://docs.google.com/spreadsheets/d/AbC_123-x/edit?usp=sharing'), 'https://docs.google.com/spreadsheets/d/AbC_123-x/export?format=csv');
  const pub = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQ/pub?output=csv';
  assert.equal(webCsvUrl(pub), pub);
  assert.equal(webCsvUrl('  https://example.com/a.csv '), 'https://example.com/a.csv');
  assert.equal(webCsvUrl('file:///etc/passwd'), null);
  assert.equal(webCsvUrl('javascript:alert(1)'), null);
  forceOnline(false);
  await assert.rejects(() => fetchWebText('https://example.com/a.csv'), /offline/);
  forceOnline(true);
  setOnlineFetch(async (u) => `a,b\n${u},2`);
  assert.equal(await fetchWebText('https://example.com/a.csv'), 'a,b\nhttps://example.com/a.csv,2');
  await assert.rejects(() => fetchWebText('ftp://x'), /bad address/);
  setOnlineFetch(null);
  forceOnline(null);
});

test('IRNATIONALID: valid Iranian national IDs only; a number gets its leading zero back; empty is FALSE', () => {
  assert.equal(val('=IRNATIONALID("0499370899")'), true);
  assert.equal(val('=IRNATIONALID(499370899)'), true);
  assert.equal(val('=IRNATIONALID("۰۴۹۹۳۷۰۸۹۹")'), true);
  assert.equal(val('=IRNATIONALID("0499370898")'), false);
  assert.equal(val('=IRNATIONALID("1111111111")'), false);
  assert.equal(val('=IRNATIONALID("")'), false);
});

test('TRKIMLIK, USSSN, INAADHAAR and BRCPF: valid numbers true, wrong ones and empty false; numbers get their zeros back', () => {
  assert.equal(val('=TRKIMLIK("10000000146")'), true);
  assert.equal(val('=TRKIMLIK("10000000147")'), false);
  assert.equal(val('=TRKIMLIK("")'), false);
  assert.equal(val('=USSSN("123-45-6789")'), true);
  assert.equal(val('=USSSN(1234567)'), true, '001-23-4567');
  assert.equal(val('=USSSN("666-12-3456")'), false);
  assert.equal(val('=INAADHAAR("2341 2341 2346")'), true);
  assert.equal(val('=INAADHAAR(234123412346)'), true);
  assert.equal(val('=INAADHAAR("2341 2341 2347")'), false);
  assert.equal(val('=BRCPF("529.982.247-25")'), true);
  assert.equal(val('=BRCPF(191)'), true, '00000000191');
  assert.equal(val('=BRCPF("111.111.111-11")'), false);
  assert.equal(val('=BRCPF("")'), false);
});
