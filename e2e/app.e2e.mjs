// Browser tests: they open the built app in real Chromium and click through the main screens.
//   npm run build && npm run test:e2e
// Needs Playwright once:  npm i -D playwright && npx playwright install chromium   (or CHROME_PATH=/usr/bin/chromium)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SQL, fixture, loadBrowser, newPage, newProfilePage, openApp, openProject, startApp } from './helpers.mjs';

/** Opens a sidebar view by its name (English or Persian); looking by name keeps the tests working when views are added or reordered. */
async function goView(page, name) {
  for (const b of await page.$$('.sidebar nav button')) {
    if (name.test(await b.innerText())) { await b.click(); await page.waitForTimeout(800); return; }
  }
  throw new Error(`no sidebar view matches ${name}`);
}

/** Opens a ribbon tab by its id (the project-wide ones are "file" and "tools"). */
async function openTab(page, id) {
  const tab = page.locator(`[data-testid="rb-tab-${id}"]`);
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
}

let app, browser;
before(async () => {
  app = await startApp();
  browser = app ? await loadBrowser() : null;
  if (!app) console.log('e2e skipped: run "npm run build" first (or set E2E_URL)');
  else if (!browser) console.log('e2e skipped: Playwright is not installed (npm i -D playwright && npx playwright install chromium)');
});
after(async () => { await browser?.close(); await app?.close(); });

// on CI a missing build or browser must fail: skipped tests would otherwise look like a pass
test('the browser tests can run', { skip: !process.env.E2E_REQUIRED }, () => {
  assert.ok(app, 'no build to test');
  assert.ok(browser, 'no browser');
});

const t = (name, opts, fn) => {
  if (typeof opts === 'function') { fn = opts; opts = {}; }
  test(name, opts, async (ctx) => {
    if (!browser) return ctx.skip('no browser / no build');
    // a test that crashed the browser must not take the ones after it down
    if (!browser.isConnected()) browser = await loadBrowser();
    const page = opts.profile ? await newProfilePage() : await newPage(browser, opts.page);
    try { await fn(page); assert.deepEqual(page.errors, [], 'the page threw JavaScript errors'); } finally { await page.context().close(); }
  });
};

t('the app opens and shows the main views', async (page) => {
  await openApp(page, app.url);
  assert.ok((await page.$$('.sidebar nav button')).length >= 8);
});

t('simple mode leaves four pages in the menu, is remembered, and can be turned off', async (page) => {
  await openApp(page, app.url);
  const count = () => page.locator('.sidebar nav button').count();
  const all = await count();
  await page.locator('[data-testid="about-open"]').click();
  await page.locator('[data-testid="about-simple"]').check();
  await page.keyboard.press('Escape');
  assert.equal(await count(), 4);
  await page.reload();
  await page.locator('[data-testid="simple-off"]').waitFor();
  assert.equal(await count(), 4, 'still on after a reload');
  await page.locator('[data-testid="simple-off"]').click();
  assert.equal(await count(), all);
  assert.equal(await page.locator('[data-testid="simple-off"]').count(), 0);
});

for (const [w, h] of [[390, 800], [768, 1024], [1024, 768], [1200, 800], [1366, 768]]) {
  t(`no sideways scrolling on a ${w}px wide screen`, { page: { viewport: { width: w, height: h }, hasTouch: true } }, async (page) => {
    await openApp(page, app.url);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 1, `page is ${over}px wider than the screen`);
  });
}

t('project check lists problems in sheets, tables and queries', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('health.json'));
  await openTab(page, 'tools');
  await page.locator('[data-testid="health-open"]').click();
  const kinds = await page.locator('[data-testid="health"] [data-testid="check-item"]').evaluateAll((es) => es.map((e) => e.getAttribute('data-kind')));
  assert.deepEqual([...kinds].sort(), ['queryMissingTable', 'sheetError', 'sheetTextNum', 'tableDuplicates']);
  assert.equal(kinds.at(-1), 'tableDuplicates', 'warnings come before tips');
  await page.locator('[data-testid="health"] [data-testid="check-item"]').first().click();
  assert.equal(await page.locator('[data-testid="health"]').count(), 0, 'clicking an item closes the dialog');
});

t('presentation: slide check, outline and handout open', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('deck.json'));
  await goView(page, /^\s*(presentations?|ارائه)/i);
  await openTab(page, 'pres-review');
  await page.locator('[data-testid="pres-check"]').click();
  assert.ok(await page.locator('[data-testid="slide-check"]').count() > 0);
  await page.keyboard.press('Escape');
  await page.locator('[data-testid="pres-outline"]').click();
  assert.ok(await page.locator('[data-testid="outline-view"]').count() > 0);
  assert.ok(await page.locator('[data-testid="outline-row"]').count() > 0);
});

t('presentation: handout modal offers notes and lines layouts', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('deck.json'));
  await goView(page, /^\s*(presentations?|ارائه)/i);
  await openTab(page, 'pres-output');
  await page.locator('[data-testid="pres-handout"]').click();
  assert.equal(await page.locator('[data-testid="ho-notes-btn"]').count(), 1);
  assert.equal(await page.locator('[data-testid="ho-lines-btn"]').count(), 1);
});

t('live app: the entry form applies the table rules, marks the fields and shows hints', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('app.json'));
  const nb = await page.$$('.sidebar nav button');
  for (const n of nb) if (/^\s*(Apps|برنامه)/i.test(await n.innerText())) { await n.click(); break; }
  await page.waitForSelector('[data-testid="ab-run"]');
  await page.locator('[data-testid="ab-run"]').click();
  const f = page.frameLocator('[data-testid="app-frame"]');
  const frm = f.locator('.frm');
  await frm.waitFor();
  await page.waitForTimeout(800); // as above: let the preview finish its second draw
  assert.deepEqual(await frm.locator('small.hint').allInnerTexts(), ['First and last name'], 'the column description is shown under its field');
  const send = async () => { await frm.locator('button.btn').click(); await page.waitForTimeout(500); };
  const fill = (label, v) => frm.locator('label.fld', { hasText: label }).locator('input').first().fill(v);
  const bad = () => frm.locator('label.fld.bad span').allInnerTexts();
  await send();
  assert.deepEqual(await bad(), ['Name'], 'an empty required field is marked');
  await fill('Name', 'A'); await fill('Age', '200'); await fill('Email', 'ali@x.com');
  await send();
  assert.deepEqual(await bad(), ['Name', 'Age', 'Email'], 'every field that breaks a rule is marked');
  assert.equal(await f.locator('.tbl tbody tr').count(), 1, 'nothing was added');
  await fill('Name', 'Sara Ahmadi');
  assert.deepEqual(await bad(), ['Age', 'Email'], 'typing in a field clears its mark');
  await fill('Age', '31'); await fill('Email', 'sara@x.com');
  await send();
  assert.deepEqual(await bad(), []);
  assert.equal(await f.locator('.tbl tbody tr').count(), 2, 'the valid record was added');
});

t('live app: the entry form formats the text while typing when the column has an input mask', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('app-mask.json'));
  const nb = await page.$$('.sidebar nav button');
  for (const n of nb) if (/^\s*(Apps|برنامه)/i.test(await n.innerText())) { await n.click(); break; }
  await page.waitForSelector('[data-testid="ab-run"]');
  await page.locator('[data-testid="ab-run"]').click();
  const frm = page.frameLocator('[data-testid="app-frame"]').locator('.frm');
  await frm.waitFor();
  await page.waitForTimeout(800); // the preview draws once more when it reports ready; typing before that is wiped
  const name = frm.locator('label.fld', { hasText: 'Name' }).locator('input').first();
  assert.equal(await name.getAttribute('placeholder'), 'AA 12', 'the example of the mask is shown');
  await name.pressSequentially('ab12', { delay: 30 });
  assert.equal(await name.inputValue(), 'ab 12', 'the space is put in by itself');
  await name.fill('a1b2c3');
  assert.equal(await name.inputValue(), 'ab 23', 'a digit where a letter goes is dropped');
});

t('live app: a long form works in steps, and "only warn" limits ask before saving', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('app-steps.json'));
  for (const n of await page.$$('.sidebar nav button')) if (/^\s*(Apps|برنامه)/i.test(await n.innerText())) { await n.click(); break; }
  await page.waitForSelector('[data-testid="ab-run"]');
  await page.locator('[data-testid="ab-run"]').click();
  const f = page.frameLocator('[data-testid="app-frame"]');
  const frm = f.locator('.frm');
  await frm.waitFor();
  const btn = (name) => frm.locator('.act button', { hasText: name });
  const fields = () => frm.locator('label.fld:visible span').allInnerTexts();
  const fill = (l, v) => frm.locator('label.fld', { hasText: l }).locator('input').first().fill(v);
  assert.deepEqual(await fields(), ['First name *', 'Last name *', 'Phone', 'City'], '12 fields are shown 4 at a time');
  await btn('Next').click();
  assert.deepEqual(await fields(), ['First name *', 'Last name *', 'Phone', 'City'], 'Next is refused while a required field of this step is empty');
  assert.deepEqual(await frm.locator('label.fld.bad span').allInnerTexts(), ['First name *', 'Last name *']);
  await fill('First name', 'Sara'); await fill('Last name', 'Ahmadi');
  await btn('Next').click();
  assert.deepEqual(await fields(), ['Street', 'Zip', 'Job', 'Salary']);
  await fill('Salary', '99999');
  await btn('Next').click();
  assert.equal(await btn('Save').count(), 1, 'Save is on the last step');
  await btn('Save').click();
  await page.waitForTimeout(500);
  assert.match(await frm.locator('.msg').innerText(), /Warning.*Salary.*Save again/s);
  assert.equal(await f.locator('.tbl tbody tr').count(), 0, 'nothing saved before the user confirms');
  await btn('Save').click();
  await page.waitForTimeout(500);
  assert.equal(await frm.locator('.msg').innerText(), 'Saved.');
  assert.equal(await f.locator('.tbl tbody tr').count(), 1);
  assert.deepEqual(await fields(), ['First name *', 'Last name *', 'Phone', 'City'], 'the form returns to step 1');
});

// ---- the tests below run real SQL (sql.js), so they need the real build, not a stub ----
t('dashboard: KPI cards show a change and a small trend line', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="kpi-delta"]', { timeout: 15000 });
  assert.equal(await page.locator('[data-testid="kpi-delta"]').count(), 2);
  assert.equal(await page.locator('[data-testid="kpi-spark"]').count(), 2);
  assert.equal(await page.locator('[data-testid="dash-foot"]').count(), 1, 'the footer with the source is shown');
});

t('dashboard: a box plot draws one box per group, with the outlier as a dot', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('box.json'));
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="box-chart"]', { timeout: 15000 });
  assert.equal(await page.locator('[data-testid="box-chart"] rect[fill-opacity]').count(), 3, 'three groups, three boxes');
  assert.equal(await page.locator('[data-testid="box-chart"] circle').count(), 1, 'only the value 40 in group A is an outlier');
});

t('dashboard: columns + lines draws the first value as columns and the second as a line', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('combo.json'));
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('.chart-svg', { timeout: 15000 });
  assert.equal(await page.locator('.chart-svg path[fill^="var(--series"], .chart-svg path[fill^="#"]').count() >= 3, true, 'three columns');
  assert.equal(await page.locator('.chart-svg polyline').count(), 1, 'one line');
});

t('dashboard: a widget on a query cut at the row limit shows a warning mark', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  const base = JSON.parse(fs.readFileSync(fixture('box.json'), 'utf8'));
  base.tables[0].rows = Array.from({ length: 50_500 }, (_, i) => ['g' + (i % 3), i]);
  const big = `${process.env.TMPDIR ?? '/tmp'}/dd-e2e-big-${process.pid}.json`;
  fs.writeFileSync(big, JSON.stringify(base));
  try {
    await openApp(page, app.url);
    await openProject(page, big);
    await goView(page, /^\s*(dashboards?|داشبورد)/i);
    await page.waitForSelector('[data-testid="widget-truncated"]', { timeout: 60000 });
  } finally { fs.rmSync(big, { force: true }); }
});

t('dashboard: a widget on a normal-sized query has no warning mark', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('box.json'));
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="box-chart"]', { timeout: 15000 });
  assert.equal(await page.locator('[data-testid="widget-truncated"]').count(), 0);
});

t('sheets: sort by cell colour puts the coloured rows first, and the filter drop-down can filter by colour', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('colorsheet.json'));
  await goView(page, /sheets|برگه/i);
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  await cell(0, 0).waitFor();
  const col = async () => (await Promise.all([1, 2, 3, 4].map(async (r) => (await cell(r, 0).innerText()).trim()))).join('');
  assert.equal(await col(), 'abcd');
  await cell(0, 0).click();
  await page.keyboard.press('Control+Shift+8'); // select the current region A1:B5
  await openTab(page, 'sx-data');
  await page.getByRole('button', { name: /Sort & Filter|مرتب‌سازی و فیلتر/ }).first().click();
  await page.getByText(/^(Custom sort|مرتب‌سازی سفارشی)$/).first().click();
  await page.locator('[data-testid="sx-sort-on-0"]').selectOption('bg');
  await page.locator('[data-testid="sx-sort-color-0"]').waitFor();
  await page.locator('[data-testid="sx-sort-ok"]').click();
  await page.waitForTimeout(500);
  assert.equal(await col(), 'acbd', 'the two red rows (a and c) come first and keep their order');
});

t('sheets: custom views remember hidden rows and bring them back; the data is never touched', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  await cell(2, 2).waitFor();
  const saveAs = async (name) => {
    await openTab(page, 'sx-view');
    const cv = page.getByRole('button', { name: /Custom views|نماهای سفارشی/ }).first();
    if (!(await cv.isVisible().catch(() => false))) await page.getByRole('button', { name: /^\s*\S*\s*(Views|نماها)\s*▾/ }).first().click();
    await cv.click();
    await page.locator('[data-testid="sx-view-name"]').fill(name);
    await page.locator('[data-testid="sx-view-save"]').click();
    await page.locator('[data-testid="sx-views-close"]').click();
  };
  await saveAs('All');
  await cell(2, 2).click();
  await page.keyboard.press('Alt+Shift+Digit9');
  assert.equal(await cell(2, 2).count(), 0);
  await saveAs('Short');
  const show = async (name) => {
    await openTab(page, 'sx-view');
    const cv = page.getByRole('button', { name: /Custom views|نماهای سفارشی/ }).first();
    if (!(await cv.isVisible().catch(() => false))) await page.getByRole('button', { name: /^\s*\S*\s*(Views|نماها)\s*▾/ }).first().click();
    await cv.click();
    await page.locator('[data-testid="sx-views-list"] div', { hasText: name }).last().locator('[data-testid="sx-view-show"]').click();
  };
  await show('All');
  await cell(2, 2).waitFor();
  await show('Short');
  await page.waitForTimeout(300);
  assert.equal(await cell(2, 2).count(), 0, 'row 3 is hidden again by the saved view');
});

t('sheets: Quick analysis (Ctrl+Q) adds a chart, a total and a data-bar rule to the selected block', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('colorsheet.json'));
  await goView(page, /sheets|برگه/i);
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  await cell(0, 0).waitFor();
  await cell(1, 1).click();
  await page.keyboard.press('Control+q');
  await page.locator('[data-testid="sx-qa-tab-chart"]').click();
  await page.locator('[data-testid="sx-qa-chart-column"]').click();
  await page.locator('.sx-chart').first().waitFor();
  assert.equal(await page.locator('.sx-chart').count(), 1);
  await cell(1, 1).click();
  await page.keyboard.down('Shift');
  await cell(4, 1).click();
  await page.keyboard.up('Shift');
  await page.keyboard.press('Control+q');
  await page.locator('[data-testid="sx-qa-tab-total"]').click();
  await page.locator('[data-testid="sx-qa-total-SUM"]').click();
  await page.waitForTimeout(400);
  assert.equal((await cell(5, 1).innerText()).trim(), '10', 'the sum of 1+2+3+4 appears under the numbers');
});

t('sheets: IMAGE shows an embedded picture, and a web picture shows its alt text while Internet functions are off', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('imagesheet.json'));
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-img"]').first().waitFor();
  assert.equal(await page.locator('[data-testid="sx-img"]').count(), 1, 'only the embedded picture is drawn');
  assert.equal((await page.locator('.sx-cell[data-r="2"][data-c="0"]').innerText()).trim(), 'Logo');
});

t('sheets: Data validation has a ready-made Iranian national ID check that refuses a wrong ID', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  await cell(0, 0).waitFor();
  await cell(0, 0).click();
  await openTab(page, 'sx-data');
  const dvBtn = page.getByRole('button', { name: /Data validation|اعتبارسنجی/ }).first();
  if (!(await dvBtn.isVisible().catch(() => false))) await page.getByRole('button', { name: /^(Data tools|ابزار داده)/ }).first().click();
  await dvBtn.click();
  await page.locator('[data-testid="dv-kind"]').selectOption('custom');
  await page.locator('[data-testid="dv-preset"]').selectOption('ir-id');
  assert.match(await page.locator('[data-testid="dv-a"]').inputValue(), /IRNATIONALID\(A1\)/);
  await page.locator('[data-testid="dv-ok"]').click();
  await cell(0, 0).click();
  await page.keyboard.type('0499370898');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('textarea.sx-editor').count(), 1, 'a wrong check digit is refused: the editor stays open');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('textarea.sx-editor').count(), 0);
  assert.equal((await cell(0, 0).innerText()).trim(), '', 'nothing was stored');
  await cell(0, 0).click();
  await page.keyboard.type('0499370899');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.match((await cell(0, 0).innerText()).trim(), /0499370899|499370899/);
});

t('sheets: Data ▸ From the web asks before turning the internet on, then imports a CSV address into a new sheet', async (page) => {
  await page.route('https://example.com/data.csv', (route) => route.fulfill({ status: 200, contentType: 'text/csv', headers: { 'access-control-allow-origin': '*' }, body: 'name,n\nx,1\ny,2\n' }));
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  await openTab(page, 'sx-data');
  await page.getByRole('button', { name: /From the web|از وب/ }).first().click();
  await page.locator('[data-testid="sx-webcsv-off"]').waitFor();
  await page.locator('[data-testid="sx-webcsv-url"]').fill('https://example.com/data.csv');
  assert.equal(await page.locator('[data-testid="sx-webcsv-ok"]').isDisabled(), true, 'nothing can be imported while the internet is off');
  await page.locator('[data-testid="sx-webcsv-on"]').click();
  await page.locator('[data-testid="sx-webcsv-url"]').fill('https://example.com/data.csv');
  await page.locator('[data-testid="sx-webcsv-ok"]').click();
  await page.locator('.sx-cell[data-r="1"][data-c="0"]').filter({ hasText: 'x' }).waitFor();
});

t('analysis: ticking "the outcome is a count" runs a Poisson regression and says which predictors change the count', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('counts.json'));
  await goView(page, /^\s*(analysis|تحلیل)/i);
  await page.locator('[data-testid="an-outcome"]').selectOption('events');
  await page.locator('[data-testid="an-preds"]').selectOption(['dose']);
  await page.locator('[data-testid="an-counts"]').check();
  await page.locator('[data-testid="an-mode-auto"]').click().catch(() => {});
  await page.locator('[data-testid="an-run"]').click();
  await page.locator('[data-testid="an-headline"]').waitFor({ timeout: 30000 });
  assert.match(await page.locator('[data-testid="an-headline"]').innerText(), /predictor|پیش‌بین/);
  assert.match(await page.locator('[data-testid="an-road"]').innerText(), /Poisson|پواسون/);
});

t('analysis: ticking "the categories are ordered" runs an ordinal regression', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('ratings.json'));
  await goView(page, /^\s*(analysis|تحلیل)/i);
  await page.locator('[data-testid="an-outcome"]').selectOption('level');
  await page.locator('[data-testid="an-preds"]').selectOption(['hours']);
  await page.locator('[data-testid="an-ordinal"]').check();
  await page.locator('[data-testid="an-mode-auto"]').click().catch(() => {});
  await page.locator('[data-testid="an-run"]').click();
  await page.locator('[data-testid="an-headline"]').waitFor({ timeout: 30000 });
  assert.match(await page.locator('[data-testid="an-headline"]').innerText(), /predictor|پیش‌بین/);
  assert.match(await page.locator('[data-testid="an-road"]').innerText(), /ordinal|ترتیبی/i);
});

t('first-visit tip: shows once per page, can be dismissed, and can be switched off for good', async (page) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('tip-init')) { sessionStorage.setItem('tip-init', '1'); localStorage.removeItem('dd-tips'); } localStorage.setItem('dd-tips-test', '1'); });
  await openApp(page, app.url);
  await page.waitForSelector('[data-testid="page-tip"]', { timeout: 10000 });
  await page.click('[data-testid="page-tip-ok"]');
  assert.equal(await page.locator('[data-testid="page-tip"]').count(), 0, 'gone after "Got it"');
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="page-tip"]', { timeout: 10000 });
  await page.reload();
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="page-tip"]', { timeout: 10000 });
  await page.click('[data-testid="page-tip-off"]');
  await goView(page, /^\s*(queries|کوئری)/i);
  assert.equal(await page.locator('[data-testid="page-tip"]').count(), 0, 'no more tips');
});

t('dashboard: PNG and PDF export download a real file', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(dashboards?|داشبورد)/i);
  await page.waitForSelector('[data-testid="kpi-delta"]', { timeout: 15000 });
  await openTab(page, 'dash-output');
  const png = page.waitForEvent('download', { timeout: 20000 });
  await page.locator('[data-testid="dash-png"]').click();
  const f1 = await (await png).path();
  assert.deepEqual([...fs.readFileSync(f1).subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], 'PNG signature');
  const pdf = page.waitForEvent('download', { timeout: 20000 });
  await page.locator('[data-testid="dash-pdf"]').click();
  const f2 = await (await pdf).path();
  assert.equal(fs.readFileSync(f2).subarray(0, 5).toString(), '%PDF-');
});

t('project check is clean for a healthy project', { skip: !SQL && 'E2E_SQL=0' }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await openTab(page, 'tools');
  await page.locator('[data-testid="health-open"]').click();
  assert.equal(await page.locator('[data-testid="health"] [data-testid="check-ok"]').count(), 1);
});

t('table design: a ready-made format fills the pattern and the message', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('access.json'));
  await goView(page, /^\s*(data|داده)/i);
  await openTab(page, 'data-design');
  await page.locator('[data-testid="data-design"]').click();
  await page.locator('[data-testid="design-col-1"]').click();
  await page.locator('[data-testid="design-preset"]').selectOption('mobile-ir');
  assert.equal(await page.locator('[data-testid="design-pattern"]').inputValue(), '09\\d{9}');
  assert.match(await page.locator('[data-testid="design-message"]').inputValue(), /09121234567/);
  await page.locator('[data-testid="design-preset"]').selectOption('');
  assert.equal(await page.locator('[data-testid="design-pattern"]').inputValue(), '');
});

t('table design: a row rule is checked as you type, kept after saving, and can be reopened', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('access.json'));
  await goView(page, /^\s*(data|داده)/i);
  await openTab(page, 'data-design');
  await page.locator('[data-testid="data-design"]').click();
  await page.locator('[data-testid="design-trule-add"]').click();
  await page.locator('[data-testid="design-trule-0"]').fill('[Nope] > 1');
  assert.equal(await page.locator('[data-testid="design-save"]').isDisabled(), true, 'an unknown column blocks saving');
  await page.locator('[data-testid="design-trule-0"]').fill('[id] > 0');
  await page.locator('[data-testid="design-trule-msg-0"]').fill('Id must be positive');
  assert.equal(await page.locator('[data-testid="design-save"]').isDisabled(), false);
  await page.locator('[data-testid="design-save"]').click();
  await page.locator('[data-testid="data-design"]').click();
  assert.equal(await page.locator('[data-testid="design-trule-0"]').inputValue(), '[id] > 0');
  assert.equal(await page.locator('[data-testid="design-trule-msg-0"]').inputValue(), 'Id must be positive');
});

t('data: a row opens its related rows underneath (subdatasheet) when the table has a relation', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('access-rel.json'));
  await goView(page, /^\s*(data|داده)/i);
  const toggles = page.locator('[data-testid="sub-toggle"]');
  await toggles.first().waitFor({ timeout: 10000 });
  assert.equal(await toggles.count(), 3, 'one button per customer row');
  assert.equal(await page.locator('[data-testid="sub-panel"]').count(), 0, 'closed at first');
  await toggles.first().click();
  assert.equal(await page.locator('[data-testid="sub-panel"]').count(), 1);
  assert.match(await page.locator('[data-testid="sub-count"]').innerText(), /[2۲]/, 'Ali has two orders');
  assert.equal(await page.locator('[data-testid="sub-panel"] tbody tr').count(), 2);
  await toggles.first().click();
  assert.equal(await page.locator('[data-testid="sub-panel"]').count(), 0, 'closes again');
});

t('project home: lists the tables and queries of the project and opens one on its own page', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('access-rel.json'));
  await openTab(page, 'file');
  await page.locator('[data-testid="home-open"]').click();
  assert.equal(await page.locator('[data-testid="home-group-table"] [data-testid="home-item"]').count(), 2, 'customers and orders');
  assert.equal(await page.locator('[data-testid="home-group-query"] [data-testid="home-item"]').count(), 1);
  await page.locator('[data-testid="home-group-table"] [data-testid="home-item"]', { hasText: 'orders' }).click();
  assert.equal(await page.locator('[data-testid="home"]').count(), 0, 'the dialog closes');
  await page.locator('table.sheet').first().waitFor({ timeout: 10000 });
  assert.match(await page.locator('table.sheet').first().innerText(), /oid/, 'the orders table is open on the Data page');
});

t('ribbon: every page has its tabs, one tab at a time, and it can be folded', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('health.json'));
  await goView(page, /^\s*(data|داده)/i);
  const tabs = await page.locator('[data-testid^="rb-tab-"]').evaluateAll((es) => es.map((e) => e.getAttribute('data-testid')));
  for (const id of ['data-home', 'data-clean', 'data-design', 'data-export', 'file', 'tools']) assert.ok(tabs.includes(`rb-tab-${id}`), `tab ${id}`);
  await openTab(page, 'data-home');
  assert.equal(await page.locator('[data-testid="data-undo"]').count(), 1);
  assert.equal(await page.locator('[data-testid="data-dedupe"]').count(), 0, 'buttons of other tabs are not in the page');
  await openTab(page, 'data-clean');
  assert.equal(await page.locator('[data-testid="data-dedupe"]').count(), 1);
  await goView(page, /^\s*(reports?|گزارش)/i);
  await page.locator('[data-testid="new-report"]').click();
  await openTab(page, 'report-home');
  for (const id of ['report-insert', 'report-shapes', 'report-check-btn']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  await page.waitForSelector('[data-testid="report-shapes"]:not([disabled])', { timeout: 20000 });
  await page.locator('[data-testid="report-shapes"]').click();
  assert.equal(await page.locator('.shape-pop.fixed').count(), 1, 'shape gallery opens below the ribbon button');
  await page.keyboard.press('Escape');
  await page.locator('.shape-veil').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await goView(page, /^\s*(data|داده)/i);
  await openTab(page, 'file');
  for (const id of ['project-new', 'save-json', 'merge-open', 'save-sql']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  await page.locator('[data-testid="rb-fold"]').click();
  assert.equal(await page.locator('.rb-panel').count(), 0, 'folded ribbon hides the buttons');
  await page.locator('[data-testid="rb-tab-tools"]').click();
  assert.equal(await page.locator('[data-testid="health-open"]').count(), 1, 'clicking a tab opens it again');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `page is ${over}px wider than the screen`);
});

t('ribbon: the picker, name and New / Delete of dashboards, queries, surveys, decisions and apps live in the ribbon (no bar above the page)', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  for (const [view, tab, ids] of [[/Dashboards/, 'dash-home', ['dash-select', 'dash-name', 'dash-new']], [/Queries/, 'q-home', ['q-select', 'q-name']]]) {
    await goView(page, view);
    await openTab(page, tab);
    for (const id of ids) assert.equal(await page.locator(`.ribbon [data-testid="${id}"]`).count(), 1, `${id} is in the ribbon on ${view.source}`);
    assert.equal(await page.locator('.dash-bar, .app-bar, .dc-top').count(), 0, `no extra bar on ${view.source}`);
  }
});

t('ribbon: a short screen starts folded; a tab floats its panel over the page, a click elsewhere or Esc closes it, the arrow unfolds for good', { page: { viewport: { width: 1280, height: 600 } } }, async (page) => {
  await page.addInitScript(() => { try { if (!sessionStorage.getItem('dd-e2e-init')) { localStorage.removeItem('dd-ribbon'); sessionStorage.setItem('dd-e2e-init', '1'); } } catch { /* ignore */ } }); // only on the first load, so the reload below keeps what the test chose
  await openApp(page, app.url);
  await openProject(page, fixture('health.json'));
  assert.equal(await page.locator('.ribbon.collapsed').count(), 1, 'folded by default on a 600px high screen');
  assert.equal(await page.locator('.rb-body').count(), 0);
  const top = () => page.locator('[data-testid="ribbon"]').evaluate((e) => e.getBoundingClientRect().height);
  const h0 = await top();
  await page.locator('[data-testid="rb-tab-tools"]').click();
  assert.equal(await page.locator('.rb-body.peek').count(), 1, 'the panel floats');
  assert.equal(await page.locator('.ribbon.collapsed').count(), 1, 'the ribbon is still folded');
  assert.equal(await page.locator('[data-testid="health-open"]').count(), 1, 'its buttons are there');
  assert.ok(Math.abs((await top()) - h0) <= 1, 'the page below does not move');
  await page.mouse.click(600, 400);
  assert.equal(await page.locator('.rb-body').count(), 0, 'a click elsewhere closes it');
  await page.locator('[data-testid="rb-tab-tools"]').click();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-body').count(), 0, 'Esc closes it');
  await page.locator('[data-testid="rb-fold"]').click();
  assert.equal(await page.locator('.ribbon.collapsed').count(), 0, 'the arrow unfolds it');
  assert.equal(await page.locator('.rb-body:not(.peek)').count(), 1);
  await page.reload();
  await page.waitForSelector('[data-testid="ribbon"]');
  assert.equal(await page.locator('.ribbon.collapsed').count(), 0, 'the choice is remembered');
});

t('reports: the report picker, name, new and delete live in the ribbon (no bar above the editor)', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(reports?|گزارش)/i);
  await page.locator('[data-testid="new-report"]').click();
  await page.waitForSelector('.wd-app .wd-edwrap');
  assert.equal(await page.locator('.report .dash-bar').count(), 0, 'no extra row above the editor');
  await openTab(page, 'report-home');
  for (const id of ['report-select', 'report-name', 'report-new', 'report-delete']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  await page.locator('[data-testid="report-new"]').click();
  assert.equal(await page.locator('[data-testid="report-select"] option').count(), 2);
});

t('ribbon: works on a phone without scrolling the page sideways', { page: { viewport: { width: 390, height: 800 } } }, async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('health.json'));
  await goView(page, /^\s*(data|داده)/i).catch(() => {});
  for (const id of ['file', 'tools']) {
    await openTab(page, id);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(over <= 1, `${id}: page is ${over}px wider than the screen`);
  }
});

t('behind plan: the Tools tab lists plan items that are behind and opens their table', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'tools');
  assert.equal(await page.locator('[data-testid="behind-count"]').textContent(), '2');
  await page.locator('[data-testid="behind-open"]').click();
  const items = page.locator('[data-testid="behind-item"]');
  assert.equal(await items.count(), 2);
  assert.equal(await items.first().getAttribute('data-kind'), 'behind');
  assert.match(await items.first().textContent(), /%/);
  await items.first().click();
  assert.equal(await page.locator('[data-testid="behind"]').count(), 0, 'the list closes after a click');
  assert.ok(await page.locator('[data-testid="rb-tab-data-home"]').count(), 'the table page is open');
});

t('update: when a new version takes over, a message with a Reload button appears and reloads the page', async (page) => {
  // a stand-in service worker object: it reports an existing controller and lets the test fire "controllerchange"
  await page.addInitScript(() => {
    const fake = { controller: {}, register: () => Promise.resolve(), addEventListener: (type, fn) => { if (type === 'controllerchange') window.__swFire = fn; } };
    Object.defineProperty(navigator, 'serviceWorker', { value: fake, configurable: true });
  });
  await openApp(page, app.url);
  const fired = await page.evaluate(() => { if (!window.__swFire) return false; window.__swFire(); return true; });
  if (!fired) return; // the page was not served as a web app (standalone / desktop build): nothing to check
  const btn = page.locator('[data-testid="toast-reload"]');
  await btn.waitFor({ timeout: 5000 });
  assert.match(await btn.textContent(), /Reload|بارگذاری/);
  await page.waitForTimeout(1200); // let the auto-save finish so the button reloads without asking
  page.on('dialog', (d) => d.dismiss());
  await Promise.all([page.waitForEvent('load'), btn.click()]);
  await page.waitForSelector('.sidebar nav button');
  assert.equal(await page.locator('[data-testid="toast-reload"]').count(), 0, 'the new page starts without the message');
});

t('sheets: drag a selection by its border, Enter walks inside a selection, Ctrl+Shift+5 makes a percentage', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  const text = async (r, c) => (await cell(r, c).innerText()).trim();
  await cell(0, 0).waitFor();
  await cell(0, 0).click();
  for (const v of ['1', '2', '3']) { await page.keyboard.type(v); await page.keyboard.press('Enter'); }
  await cell(0, 2).click();
  await page.keyboard.type('=A1*10');
  await page.keyboard.press('Enter');

  // drag A1:A3 by its right edge to column F: the values move and the formula that used A1 follows them
  await cell(0, 0).click();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  const edge = await page.locator('[data-testid="sx-mv-r"]').first().boundingBox();
  const target = await cell(0, 5).boundingBox();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + 8);
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + 8, { steps: 6 });
  await page.mouse.up();
  assert.equal(await text(0, 0), '', 'the old place is empty');
  assert.deepEqual([await text(0, 5), await text(1, 5), await text(2, 5)], ['1', '2', '3']);
  assert.equal(await text(0, 2), '10', 'the formula still shows 1 × 10');
  await cell(0, 2).click();
  assert.equal(await page.locator('[data-testid="sx-formula-input"]').inputValue(), '=F1*10');

  // typing into a selected block: Enter stays inside it
  await cell(3, 0).click();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowRight');
  for (const v of ['a', 'b', 'c', 'd']) { await page.keyboard.type(v); await page.keyboard.press('Enter'); }
  assert.deepEqual([await text(3, 0), await text(4, 0), await text(3, 1), await text(4, 1)], ['a', 'b', 'c', 'd']);

  // Excel's number-format shortcut
  await cell(0, 6).click();
  await page.keyboard.type('0.5');
  await page.keyboard.press('Enter');
  await cell(0, 6).click();
  await page.keyboard.press('Control+Shift+Digit5');
  assert.equal(await text(0, 6), '50%');
});

t('sheets: AutoComplete finishes text from the same column; Shift+Home and Ctrl+Shift+Home stretch the selection', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  const namebox = () => page.locator('[data-testid="sx-namebox"]').inputValue();
  await cell(0, 0).waitFor();
  await cell(0, 0).click();
  for (const v of ['Apple', 'Banana', '123']) { await page.keyboard.type(v); await page.keyboard.press('Enter'); }

  // "Ap" is completed to "Apple" with the rest selected; Backspace drops the suggestion, Enter keeps it
  await page.keyboard.type('Ap');
  const state = () => page.evaluate(() => { const e = document.querySelector('.sx-editor'); return { v: e.value, from: e.selectionStart, to: e.selectionEnd }; });
  assert.deepEqual(await state(), { v: 'Apple', from: 2, to: 5 });
  await page.keyboard.press('Backspace');
  assert.deepEqual(await state(), { v: 'Ap', from: 2, to: 2 });
  await page.keyboard.type('p');
  await page.keyboard.press('Enter');
  assert.equal((await cell(3, 0).innerText()).trim(), 'Apple');
  // numbers and formulas are never completed
  await page.keyboard.type('12');
  assert.equal((await state()).v, '12');
  await page.keyboard.press('Escape');

  await cell(0, 3).click();
  await page.keyboard.press('Shift+Home');
  assert.equal(await namebox(), 'A1:D1');
  await cell(5, 5).click();
  await page.keyboard.press('Control+Shift+Home');
  assert.equal(await namebox(), 'A1:F6');
  await cell(0, 0).click();
  await page.keyboard.press('Control+Shift+End');
  assert.equal(await namebox(), 'A1:A4');
});

t('sheets: Alt+Shift+9/0 hide the selected rows/columns and Ctrl+Shift+9/0 bring them back', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  const cell = (r, c) => page.locator(`.sx-cell[data-r="${r}"][data-c="${c}"]`);
  await cell(2, 2).waitFor();
  await cell(2, 2).click();
  await page.keyboard.press('Alt+Shift+Digit9');
  assert.equal(await cell(2, 2).count(), 0);
  await cell(1, 0).click();
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Control+Shift+Digit9');
  assert.equal(await cell(2, 2).count(), 1);
  await cell(0, 3).click();
  await page.keyboard.press('Alt+Shift+Digit0');
  assert.equal(await cell(0, 3).count(), 0);
  await cell(0, 2).click();
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Control+Shift+Digit0');
  assert.equal(await cell(0, 3).count(), 1);
});

t('sheets: the sheet tabs live in the one shared ribbon (no second tab strip)', async (page) => {
  await openApp(page, app.url);
  await goView(page, /sheets|برگه/i);
  await page.locator('[data-testid="sx-empty-new"]').click();
  await page.locator('[data-testid="rb-tab-sx-home"]').waitFor();
  assert.equal(await page.locator('[data-testid="ribbon"]').count(), 1);
  assert.equal(await page.locator('.sx-tabs').count(), 0);
  for (const id of ['sx-home', 'sx-insert', 'sx-formulas', 'sx-data', 'sx-view', 'file']) assert.equal(await page.locator(`[data-testid="rb-tab-${id}"]`).count(), 1, id);
  // a sheet tab shows sheet buttons, a global tab shows the project buttons
  await page.locator('[data-testid="rb-tab-sx-view"]').click();
  // (groups that do not fit the width fold into one button, so look for the group itself, not for a button inside it)
  const zoomGroup = page.getByRole('group', { name: /^(Zoom|بزرگ‌نمایی)$/ });
  await zoomGroup.waitFor();
  await page.locator('[data-testid="rb-tab-file"]').click();
  assert.equal(await zoomGroup.count(), 0);
});

t('reports: the editor tabs live in the one shared ribbon and its menus still work', async (page) => {
  await page.setViewportSize({ width: 1700, height: 850 });
  await openApp(page, app.url);
  await goView(page, /^\s*(reports?|گزارش)/i);
  await page.locator('[data-testid="new-report"]').click();
  await page.waitForSelector('.wd-app .wd-edwrap');
  assert.equal(await page.locator('[data-testid="ribbon"]').count(), 1);
  assert.equal(await page.locator('.report-host .wd-tab').count(), 0, 'the editor draws no tab strip of its own');
  assert.equal(await page.locator('.report-host .wd-ribbon').count(), 0, 'the editor draws no panel of its own');
  await page.locator('.ribbon .wd-tab', { hasText: /^(Home|خانه)/ }).click();
  await page.locator('.wd-edwrap [contenteditable]').first().click();
  await page.keyboard.type('Title line');
  await page.keyboard.press('Control+A');
  // the editor lays its panel out again shortly after a width change, which closes an open menu: then open it again
  const heading = page.locator('.wd-pop').getByText(/^(Heading 1|عنوان ۱)$/).filter({ visible: true }).first();
  for (let tries = 1; ; tries++) {
    if (!(await heading.isVisible())) await page.locator('.ribbon .wd-ribbon button', { hasText: /Styles|سبک/ }).first().click();
    try {
      await heading.click({ timeout: 3000 });
      break;
    } catch (e) {
      if (tries === 4) throw e;
    }
  }
  assert.match(await page.locator('.wd-edwrap [contenteditable]').first().innerHTML(), /<h1/);
  // the app's own tab still shows its buttons; the editor's tabs come back after
  await openTab(page, 'report-home');
  assert.equal(await page.locator('[data-testid="report-check-btn"]').count(), 1);
});

t('queries: the Query and Output tabs hold the buttons (new, duplicate, run, tools, result export)', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(queries|کوئری|پرس)/i);
  await openTab(page, 'q-home');
  for (const id of ['q-new', 'q-dup', 'q-del', 'q-run', 'q-copy', 'sql-crosstab', 'sql-wizards', 'sql-help']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  const count = () => page.locator('[data-testid="q-select"] option').count();
  const before = await count();
  await page.locator('[data-testid="q-new"]').click();
  assert.equal(await count(), before + 1);
  await openTab(page, 'q-output');
  assert.equal(await page.locator('[data-testid="q-run"]').count(), 0, 'buttons of other tabs are not in the page');
  // a new query starts on the selected table (SELECT * runs by itself), so with a real SQL engine the export buttons turn on; without one (E2E_SQL=0) they stay off
  const btn = page.locator('[data-testid="result-csv"]');
  assert.equal(await btn.count(), 1, 'result export is on the Output tab');
  if (!SQL) assert.equal(await btn.isDisabled(), true, 'no engine, nothing to export');
  else await page.waitForFunction(() => document.querySelector('[data-testid="result-csv"]')?.disabled === false, null, { timeout: 15000 });
});

t('queries: the duplicates / unmatched wizard writes editable SQL into the query', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('access.json'));
  await goView(page, /^\s*(queries|کوئری|پرس)/i);
  await openTab(page, 'q-home');
  await page.locator('[data-testid="sql-wizards"]').click();
  await page.locator('[data-testid="qw-keys"]').selectOption(['name']);
  assert.match(await page.locator('[data-testid="qw-sql"]').innerText(), /HAVING COUNT\(\*\) > 1/);
  await page.locator('[data-testid="qw-kind"]').selectOption('unm');
  await page.locator('[data-testid="qw-table"]').selectOption('customers');
  await page.locator('[data-testid="qw-col"]').selectOption('id');
  await page.locator('[data-testid="qw-other"]').selectOption('orders');
  await page.locator('[data-testid="qw-ocol"]').selectOption('cust');
  assert.match(await page.locator('[data-testid="qw-sql"]').innerText(), /NOT EXISTS/);
  await page.locator('[data-testid="qw-insert"]').click();
  await page.waitForFunction(() => /NOT EXISTS/.test(document.querySelector('.sql-panel')?.textContent ?? ''), null, { timeout: 10000 });
});

t('relationships: detect, zoom and find are in the ribbon', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(relationships?|رابطه)/i);
  await openTab(page, 'rel-home');
  assert.equal(await page.locator('[data-testid="rel-detect"]').count(), 1);
  await openTab(page, 'rel-view');
  const pct = () => page.locator('[data-testid="rel-zoom-reset"] .rb-ico').innerText();
  assert.equal(await pct(), '100%');
  await page.locator('[data-testid="rel-zoom-in"]').click();
  assert.equal(await pct(), '110%');
  assert.equal(await page.locator('[data-testid="rel-search"]').count(), 1);
});

t('forms: the form editor tabs live in the one shared ribbon, in design mode only', async (page) => {
  await page.setViewportSize({ width: 1700, height: 850 });
  await openApp(page, app.url);
  await openProject(page, fixture('dashboard.json'));
  await goView(page, /^\s*(forms?|فرم)/i);
  await page.locator('[data-testid="new-form"]').click();
  await page.waitForSelector('.wd-app .wd-edwrap');
  assert.equal(await page.locator('[data-testid="ribbon"]').count(), 1);
  assert.equal(await page.locator('[data-testid="form-host"] .wd-tab').count(), 0, 'the editor draws no tab strip of its own');
  assert.ok((await page.locator('.ribbon .wd-tab').count()) >= 5, 'the editor tabs are in the app ribbon');
  // the editor's panel must never stay behind in the page when another ribbon tab is the active one (it did after fill → design)
  await openTab(page, 'tools');
  assert.equal(await page.locator('[data-testid="form-host"] .wd-ribbon').count(), 0, 'no panel inside the page while Tools is open');
  await page.locator('[data-testid="form-mode-fill"]').click();
  await page.locator('[data-testid="form-mode-design"]').click();
  await page.waitForSelector('.wd-app .wd-edwrap');
  assert.equal(await page.locator('[data-testid="form-host"] .wd-ribbon').count(), 0, 'no panel inside the page after fill → design');
  await page.locator('[data-testid="form-mode-fill"]').click();
  assert.equal(await page.locator('.ribbon .wd-tab').count(), 0);
  assert.ok((await page.locator('.rb-tab').count()) >= 2, 'the ribbon still has the global tabs');
  await page.locator('[data-testid="form-mode-design"]').click();
  await page.waitForSelector('.wd-app .wd-edwrap');
  // the ribbon tabs arrive a moment after the editor itself (they are moved there by an effect), so wait for them
  await page.locator('.ribbon .wd-tab').nth(4).waitFor();
});

// opening a file while the app restored the last project asks "Replace current project?"
async function confirmReplace(page) {
  const b = page.getByRole('button', { name: /^(Replace|جایگزین)/ });
  if (await b.count()) { await b.first().click(); await page.waitForTimeout(600); }
}

t('surveys, apps and decisions: their toolbar buttons live in the shared ribbon', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('survey.json'));
  await goView(page, /^\s*(surveys?|نظرسنجی)/i);
  await openTab(page, 'sv-home');
  for (const id of ['sv-new', 'sv-paper', 'sv-del', 'sv-report', 'sv-pres', 'sv-guide']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  assert.equal(await page.locator('.dash-bar [data-testid="sv-del"]').count(), 0, 'no second toolbar');
  await openApp(page, app.url);
  await openProject(page, fixture('decisions.json'));
  await confirmReplace(page);
  await goView(page, /decisions?|تصمیم/i);
  await openTab(page, 'dc-home');
  for (const id of ['dc-new', 'dc-newtree', 'dc-tpl', 'dc-del']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  const names = () => page.locator('[data-testid="dc-pick"] option').count();
  const before = await names();
  await page.locator('[data-testid="dc-new"]').click();
  assert.equal(await names(), before + 1);
  await openApp(page, app.url);
  await openProject(page, fixture('app.json'));
  await confirmReplace(page);
  await goView(page, /^\s*apps?|برنامه/i);
  await openTab(page, 'ab-home');
  for (const id of ['new-app', 'new-app-live', 'app-phone', 'ab-edit', 'ab-run', 'app-download']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
  await page.locator('[data-testid="app-phone"]').click();
  assert.equal(await page.locator('[data-testid="app-phone"]').getAttribute('aria-pressed'), 'true');
  await openTab(page, 'ab-page');
  for (const id of ['add-page', 'page-name', 'page-delete']) assert.equal(await page.locator(`[data-testid="${id}"]`).count(), 1, id);
});

t('start page: a ready template opens with its tables; a second project asks before replacing', async (page) => {
  await openApp(page, app.url);
  await page.locator('[data-testid="starter-budget"]').click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-testid="starters"]').count(), 0, 'the empty page is gone, so tables were loaded');
  await openProject(page, fixture('health.json'));
  assert.ok(await page.getByRole('dialog').count() > 0, 'asks before replacing the template');
});

t('start page: a template can open empty, with its tables and no rows', async (page) => {
  await openApp(page, app.url);
  await page.locator('[data-testid="starter-empty-project"]').click();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-testid="starters"]').count(), 0, 'tables were loaded');
});

t('presentations: a PowerPoint file opens as editable slides', async (page) => {
  await openApp(page, app.url);
  await goView(page, /^\s*(presentations?|ارائه)/i);
  await page.setInputFiles('[data-testid="pptx-file"]', fixture('../../tests/fixtures/sample.pptx'));
  await page.waitForSelector('[data-testid="pres-name"]');
  assert.equal(await page.locator('[data-testid="pres-name"]').inputValue(), 'sample');
  assert.ok(await page.getByText('گزارش سالانه').count() > 0, 'the title of the first slide is on screen');
});

t('project tab: Share opens the shared-project dialog from any page', async (page) => {
  await openApp(page, app.url);
  await openTab(page, 'file');
  await page.locator('[data-testid="share-open"]').click();
  await page.locator('[data-testid="share-dialog"]').waitFor();
});

t('shared project: after a reload, Reconnect goes back to the same folder', { profile: true }, async (page) => {
  // the folder picker cannot be clicked in a test: hand out a folder of the browser's private storage instead
  await page.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('e2e-shared', { create: true }); });
  const unlock = async (first) => {
    await openTab(page, 'file');
    await page.locator('[data-testid="share-open"]').click();
    if (first) await page.locator('[data-testid="share-name"]').fill('Ada');
    await page.locator('[data-testid="share-pw"]').fill('long password');
    await page.locator('[data-testid="share-unlock"]').click();
  };
  await openApp(page, app.url);
  await unlock(true);
  await page.locator('[data-testid="share-pick"]').click();
  await page.locator('[data-testid="share-create"]').click();
  await page.locator('[data-testid="share-status"]').waitFor();
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.sidebar nav button');
  await unlock(false);
  await page.locator('[data-testid="share-reconnect"]').click();
  // the button of the confirmation itself: the dialog under it has a "Join" button too, which exists sooner
  await page.locator('.backdrop', { hasText: /Join shared project|پیوستن به پروژهٔ مشترک/ }).last().getByRole('button', { name: /^(Join|پیوستن)$/ }).click();
  await page.locator('[data-testid="share-status"]').waitFor();
  assert.equal(await page.locator('[data-testid="share-role"]').innerText(), 'admin');
});

t('presentations on a phone: the slide is wide and elements are picked from the buttons under it', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('deck.json'));
  await goView(page, /^\s*(presentations?|ارائه)/i);
  await page.setViewportSize({ width: 390, height: 800 }); // the menu is picked while its names are still shown
  const strip = page.locator('[data-testid="slide-strip"]');
  await strip.waitFor();
  const slide = await page.locator('.pres-stage-inner > :first-child').boundingBox();
  assert.ok(slide.width > 250, `the slide is only ${slide.width}px wide`);
  await page.locator('[data-testid="strip-next"]').click();
  assert.equal(await strip.locator('[aria-pressed="true"]').count(), 1);
  assert.notEqual(await strip.locator('[aria-pressed="true"]').getAttribute('data-testid'), 'strip-slide');
  await page.locator('[data-testid="strip-slide"]').click();
  assert.equal(await page.locator('[data-testid="strip-slide"]').getAttribute('aria-pressed'), 'true');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  assert.ok(over <= 1, `page is ${over}px wider than the screen`);
});

t('a screen that fails to draw shows a message instead of a blank page, and the rest keeps working', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('broken-view.json')); // a dashboard without its list of widgets
  await goView(page, /dashboard|داشبورد/i);
  const box = page.locator('[data-testid="error-screen"]');
  await box.waitFor();
  assert.equal(await box.locator('[data-testid="error-save"]').count(), 1);
  assert.ok((await page.$$('.sidebar nav button')).length >= 8, 'the menu is still there');
  await goView(page, /^\s*(data|داده)/i);
  assert.equal(await box.count(), 0, 'another page opens normally');
});

t('about lists the components of others with their licence texts', async (page) => {
  await openApp(page, app.url);
  await page.locator('[data-testid="about-open"]').click();
  const box = page.locator('[data-testid="about-notices"]');
  await box.locator('summary').click();
  const text = await box.locator('pre').innerText();
  for (const name of ['react ', 'sql.js ', '@fontsource-variable/vazirmatn ']) assert.ok(text.includes(`== ${name}`), name);
});

t('monthly report: pick a month in Tools and get a report on the Reports page', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'tools');
  await page.locator('[data-testid="monthly-open"]').click();
  await page.locator('[data-testid="monthly-make"]').click();
  await page.locator('[data-testid="monthly"]').waitFor({ state: 'detached' });
  await page.waitForFunction(() => /Monthly report|گزارش ماهانه/.test(document.querySelector('.wd-edwrap [contenteditable]')?.textContent ?? ''));
  assert.ok(await page.locator('.wd-edwrap [contenteditable] img[src^="data:image/svg+xml"]').count(), 'the chart is in the report');
});

t('year grid: paste a block of results, save, and the plan table has them', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await goView(page, /^\s*(data|داده)/i);
  await openTab(page, 'data-design');
  await page.locator('[data-testid="data-yeargrid"]').click();
  const first = page.locator('[data-testid="yg-0-11"]');
  await first.evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', '1,500\t7\n3\t4\n');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  assert.equal(await page.locator('[data-testid="yg-1-12"]').inputValue(), '4');
  await page.locator('[data-testid="yg-save"]').click();
  await page.locator('[data-testid="yg"]').waitFor({ state: 'detached' });
  await page.locator('[data-testid="data-yeargrid"]').click();
  assert.equal(await page.locator('[data-testid="yg-0-11"]').inputValue(), '1500');
  assert.equal(await page.locator('[data-testid="yg-0-12"]').inputValue(), '7');
});

t('plan money: add budget and cost to an old plan, type a cost, and the monthly report shows both', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'data-design');
  await page.locator('[data-testid="data-yeargrid"]').click();
  await page.locator('[data-testid="yg-addmoney"]').click();
  await page.locator('[data-testid="yg-cost"]').click();
  await page.locator('[data-testid="yg-0-1"]').fill('1,234');
  await page.locator('[data-testid="yg-save"]').click();
  await page.locator('[data-testid="yg"]').waitFor({ state: 'detached' });
  await page.locator('[data-testid="data-yeargrid"]').click();
  await page.locator('[data-testid="yg-cost"]').click();
  assert.equal(await page.locator('[data-testid="yg-0-1"]').inputValue(), '1234');
  await page.locator('.modal').filter({ has: page.locator('[data-testid="yg"]') }).getByRole('button', { name: /Cancel|انصراف/ }).click();
  await openTab(page, 'tools');
  await page.locator('[data-testid="monthly-open"]').click();
  await page.locator('[data-testid="monthly-make"]').click();
  await page.waitForFunction(() => /Amount|مبلغ/.test(document.querySelector('.wd-edwrap [contenteditable]')?.textContent ?? ''));
  assert.ok(await page.locator('.wd-edwrap [contenteditable] th[colspan="2"]').count() >= 6, 'the grouped headings are kept by the editor');
});

t('monthly results: forecast beside actual, quantity and amount are typed and saved', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'data-design');
  await page.locator('[data-testid="data-yeargrid"]').click();
  await page.locator('[data-testid="yg-addmoney"]').click();
  await page.locator('.modal').filter({ has: page.locator('[data-testid="yg"]') }).getByRole('button', { name: /Cancel|انصراف/ }).click();
  await page.locator('[data-testid="data-results"]').click();
  const quantity = page.locator('input[data-testid^="res-in-"]').first();
  const amount = page.locator('input[data-testid^="res-c-"]').first();
  await quantity.fill('9');
  await amount.fill('2,500');
  await page.locator('[data-testid="rs-save"]').click();
  await page.locator('[data-testid="rs-save"]').waitFor({ state: 'detached' });
  await page.locator('[data-testid="data-results"]').click();
  await page.locator('[data-testid="res-month"]').selectOption('9');
  assert.equal(await page.locator('input[data-testid^="res-in-"]').first().inputValue(), '9');
  assert.equal(await page.locator('input[data-testid^="res-c-"]').first().inputValue(), '2500');
});

for (const [button, ready] of [
  ['monthly-dash', (page) => page.locator('.widget-table').first().waitFor()],
  ['monthly-slides', (page) => page.waitForFunction(() => /(Monthly report|گزارش ماهانه) — /.test(document.body.textContent ?? ''))],
  ['monthly-app', (page) => page.frameLocator('[data-testid="app-frame"]').getByRole('heading', { name: /This month|این ماه/ }).waitFor()],
]) {
  t(`monthly views: ${button} opens with the plan's figures`, async (page) => {
    await openApp(page, app.url);
    await openProject(page, fixture('plan.json'));
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openTab(page, 'tools');
    await page.locator('[data-testid="monthly-open"]').click();
    await page.locator(`[data-testid="${button}"]`).click();
    await page.locator('[data-testid="monthly"]').waitFor({ state: 'detached' });
    await ready(page);
    assert.deepEqual(errors, []);
  });
}

t('result entry app: press a row, type the actual, save, and it is in the table', async (page) => {
  await openApp(page, app.url);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'tools');
  await page.locator('[data-testid="monthly-open"]').click();
  await page.locator('[data-testid="monthly-entry"]').click();
  const frame = page.frameLocator('[data-testid="app-frame"]');
  const row = frame.locator('tbody tr').first();
  await row.click();
  const input = frame.locator('.dlg input.in').first();
  await input.fill('abc');
  await frame.getByRole('button', { name: /^(Save|ذخیره)$/ }).click();
  await frame.locator('.dlg .msg.err').waitFor();
  await input.fill('۱٬۲۳۴');
  await frame.getByRole('button', { name: /^(Save|ذخیره)$/ }).click();
  await frame.locator('.dlg').waitFor({ state: 'detached' });
  await frame.locator('tbody tr').first().getByText(/1,234|۱٬۲۳۴|1234/).waitFor();
});

const singleFile = fileURLToPath(new URL('../dist-standalone/dadepira.html', import.meta.url));

t('light copy: a second smaller file with the chosen pages; the data is complete', async (page) => {
  if (!fs.existsSync(singleFile)) {
    assert.ok(!process.env.E2E_REQUIRED, 'the single-file build is missing');
    return;
  }
  await openApp(page, pathToFileURL(singleFile).href);
  await openProject(page, fixture('plan.json'));
  await openTab(page, 'file');
  await page.locator('[data-testid="save-html-light"]').click();
  await page.locator('[data-testid="lc-dashboard"]').uncheck();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-testid="lc-go"]').click()]);
  assert.match(download.suggestedFilename(), /\.light\.dadepira\.html$/);
  const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dadepira-light-')), 'light.html');
  await download.saveAs(copy);
  assert.ok(fs.statSync(copy).size < fs.statSync(singleFile).size - 1_000_000, 'the editor and assistant were not left out');

  const light = await newPage(browser);
  try {
    await openApp(light, pathToFileURL(copy).href);
    const menu = () => light.locator('.sidebar nav button').allInnerTexts().then((a) => a.join(' '));
    assert.match(await menu(), /Data|داده/i);
    assert.doesNotMatch(await menu(), /Dashboard|داشبورد|Present|ارائه/i);
    assert.equal(await light.locator('#dd-wd-js').count(), 0);
    await light.locator('[data-testid="simple-off"]').click();
    assert.match(await menu(), /Dashboard|داشبورد/i);
    assert.deepEqual(light.errors, []);
  } finally {
    await light.context().close();
    fs.rmSync(path.dirname(copy), { recursive: true, force: true });
  }
});

t('import: choosing another text encoding re-reads the file', async (page) => {
  await openApp(page, app.url);
  await page.locator('input[type="file"][accept*=".csv"]').first().setInputFiles({ name: 'cafe.csv', mimeType: 'text/csv', buffer: Buffer.from('name,city\nSe\u00f1or,\u00c4rger\n', 'latin1') });
  const preview = page.locator('.preview-scroll');
  await preview.waitFor();
  assert.doesNotMatch(await preview.innerText(), /Señor/);
  await page.locator('[data-testid="imp-enc"]').selectOption('windows-1252');
  await page.waitForFunction(() => document.querySelector('.preview-scroll')?.textContent?.includes('Ärger'));
  assert.equal(await page.locator('[data-testid="imp-enc"]').inputValue(), 'windows-1252');
});
