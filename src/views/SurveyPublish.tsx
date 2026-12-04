import { useMemo, useRef, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { Modal } from '../components/ui';
import { optionsOf, toText } from '../core/survey';
import type { Survey } from '../core/survey';
import { autoMapping, buildResultTables, planImport, resultLabels, sameTable, validateDesign } from '../core/surveyIo';
import type { DesignKey } from '../core/surveyIo';
import { surveyPrintHtml } from '../core/surveyPrint';
import { omrLayout, omrPrintHtml } from '../core/omrLayout';
import type { Table } from '../core/types';
import { useFmt } from '../i18n';
import { useStore } from '../store/store';
import { appendRows, selectTable, setView, createSurveyDashboard, republishSurveys, toast, updateSurvey, upsertTable } from '../store/actions';

const PAD = 'sv-note';

// ------------------------------------------------------- design check + print

export function useDesignText() {
  const s = useSx();
  return (k: DesignKey): string => ({
    noQuestions: s('The questionnaire has no questions.', 'پرسشنامه پرسشی ندارد.'),
    emptyLabel: s('A question has no text.', 'متن یک پرسش خالی است.'),
    dupLabel: s('Two questions have the same text.', 'دو پرسش متن یکسان دارند.'),
    fewOptions: s('A choice question needs at least two options.', 'پرسش گزینه‌ای دست‌کم دو گزینه لازم دارد.'),
    dupOption: s('A question lists the same option twice.', 'گزینه‌ای در یک پرسش تکرار شده است.'),
    badScale: s('A rating scale must have between 2 and 11 points.', 'مقیاس باید بین ۲ تا ۱۱ نقطه باشد.'),
    sepInOption: s('A multiple-choice option contains the separator character.', 'گزینه‌ای از پرسش چندگزینه‌ای نویسهٔ جداکننده را دارد.'),
    dupScore: s('Two answers of a scored question have the same score.', 'دو پاسخ از یک پرسش نمره‌دار نمرهٔ یکسان دارند.'),
  }[k]);
}

export function DesignPanel({ sv, lang }: { sv: Survey; lang: string }) {
  const s = useSx();
  const text = useDesignText();
  const issues = useMemo(() => validateDesign(sv), [sv]);
  const errors = issues.filter((i) => i.level === 'error');
  const [open, setOpen] = useState(false);
  const [omrOpen, setOmrOpen] = useState(false);
  const label = (id?: string) => sv.questions.find((q) => q.id === id)?.label;
  return (
    <section className="card sv-card" data-testid="design-panel">
      <header><h3>{s('Check and print the paper form', 'بررسی و چاپ فرم کاغذی')}</h3></header>
      <label className="sv-controls" style={{ flexDirection: 'column', alignItems: 'stretch' }}>{s('Introduction printed under the title', 'مقدمهٔ چاپ‌شده زیر عنوان')}
        <textarea className="input" dir="auto" rows={2} data-testid="sv-intro" value={sv.intro ?? ''} onChange={(e) => updateSurvey(sv.id, { intro: e.target.value })} />
      </label>
      {issues.length === 0 ? <p className={PAD} data-testid="design-ok">✓ {s('The questionnaire is consistent and ready to print.', 'پرسشنامه سازگار است و آمادهٔ چاپ.')}</p> : (
        <ul className="sv-issues" data-testid="design-issues">
          {issues.map((i, n) => <li key={n} className={i.level}>{i.level === 'error' ? '✕' : '!'} {text(i.key)}{label(i.qId) ? ` — ${label(i.qId)}` : ''}</li>)}
        </ul>
      )}
      <div><button className="btn primary" data-testid="sv-omr-print" disabled={errors.length > 0} title={s('Forms with a QR code and corner marks: after filling, they can be read from scans automatically', 'فرم‌هایی با کد QR و نشانه‌های گوشه: پس از پر شدن، از روی اسکن خودکار خوانده می‌شوند')} onClick={() => setOmrOpen(true)}>{s('Print scan-readable forms…', 'چاپ فرم قابل‌خواندن توسط اسکن…')}</button> <span className="hint">{s('recommended: QR code + corner squares, so the filled forms are read from scans in seconds', 'پیشنهادی: QR و مربع‌های گوشه؛ فرم‌های پرشده در چند ثانیه از روی اسکن خوانده می‌شوند')}</span></div>
      <div><button className="btn" data-testid="sv-print" disabled={errors.length > 0} title={errors.length ? s('Fix the errors first', 'ابتدا خطاها را برطرف کنید') : ''} onClick={() => setOpen(true)}>{s('Print form…', 'چاپ فرم…')}</button> <span className="hint">{s('plain form (no QR code or corner squares; entered by hand)', 'فرم ساده (بدون QR و مربع‌های گوشه؛ ورود دستی)')}</span></div>
      {open && <PrintModal sv={sv} lang={lang === 'fa' ? 'fa' : 'en'} onClose={() => setOpen(false)} onScan={() => { setOpen(false); setOmrOpen(true); }} />}
      {omrOpen && <OmrPrintModal sv={sv} lang={lang === 'fa' ? 'fa' : 'en'} onClose={() => setOmrOpen(false)} />}
    </section>
  );
}

function PrintModal({ sv, lang, onClose, onScan }: { sv: Survey; lang: 'fa' | 'en'; onClose: () => void; onScan: () => void }) {
  const s = useSx();
  const [codes, setCodes] = useState(true);
  const [fl, setFl] = useState<'fa' | 'en'>(lang);
  const html = useMemo(() => surveyPrintHtml(sv, { lang: fl, codes }), [sv, fl, codes]);
  const frame = useRef<HTMLIFrameElement>(null);
  return (
    <Modal title={s('Print preview', 'پیش‌نمایش چاپ')} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="print-go" onClick={() => { try { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); } catch { toast('error', s('Printing is not available here.', 'چاپ در اینجا در دسترس نیست.')); } }}>{s('Print / save as PDF', 'چاپ / ذخیره PDF')}</button></>}>
      <div className="sv-controls">
        <label className="sv-check1"><input type="checkbox" checked={codes} onChange={(e) => setCodes(e.target.checked)} /> {s('Print the option numbers (codes) next to the boxes', 'شمارهٔ گزینه‌ها (کد) کنار کادرها چاپ شود')}</label>
        <div className="seg" role="group"><button className={fl === 'fa' ? 'active' : ''} onClick={() => setFl('fa')}>فارسی</button><button className={fl === 'en' ? 'active' : ''} onClick={() => setFl('en')}>English</button></div>
      </div>
      <p className="sv-note" data-testid="print-plain-note">{s('This plain form has no QR code or corner squares: a QR alone cannot be read back, because the page layout is not fixed, so its answers must be typed by hand. For fast results from scans use the scan-readable form (QR + corner squares, same questions). ', 'این فرم ساده QR و مربع‌های گوشه ندارد. QR به‌تنهایی کافی نیست، چون چیدمان صفحه ثابت نیست و پاسخ‌های این فرم باید دستی وارد شوند. برای نتیجهٔ سریع از روی اسکن، از فرم قابل‌خواندن (QR + مربع‌های گوشه، با همان پرسش‌ها) استفاده کنید. ')}<button className="btn" data-testid="print-switch-omr" onClick={onScan}>{s('Switch to scan-readable form', 'رفتن به فرم قابل‌خواندن با اسکن')}</button></p>
      <iframe ref={frame} title="preview" data-testid="print-frame" className="sv-print-frame" srcDoc={html} />
    </Modal>
  );
}

/** Prints scan-readable forms: every copy has its own serial number, printed and inside the QR code. */
function OmrPrintModal({ sv, lang, onClose }: { sv: Survey; lang: 'fa' | 'en'; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const tables = useStore((st) => st.tables);
  const [fl, setFl] = useState<'fa' | 'en'>(lang);
  const t = tables.find((x) => x.name === sv.table);
  const idCi = t && sv.idCol ? t.columns.findIndex((c) => c.name === sv.idCol) : -1;
  const used = idCi >= 0 && t ? Math.max(0, ...t.rows.map((r) => Number(r[idCi]) || 0)) : 0;
  const [from, setFrom] = useState(Math.max(sv.omrNext ?? 1, used + 1));
  const [count, setCount] = useState(20);
  const lay = useMemo(() => omrLayout(sv, fl), [sv, fl]);
  const n = Math.min(500, Math.max(1, Math.round(count) || 1));
  const preview = useMemo(() => omrPrintHtml(sv, { surveyId: sv.id, lang: fl, from: Math.max(1, Math.round(from) || 1), count: 1 }), [sv, fl, from]);
  const frame = useRef<HTMLIFrameElement>(null);
  const printAll = () => {
    try {
      const f = document.createElement('iframe');
      f.setAttribute('style', 'position:fixed;width:0;height:0;border:0;left:-99px');
      document.body.appendChild(f);
      f.onload = () => { try { f.contentWindow?.focus(); f.contentWindow?.print(); } catch { toast('error', s('Printing is not available here.', 'چاپ در اینجا در دسترس نیست.')); } setTimeout(() => f.remove(), 120000); };
      f.srcdoc = omrPrintHtml(sv, { surveyId: sv.id, lang: fl, from: Math.max(1, Math.round(from) || 1), count: n });
      updateSurvey(sv.id, { omrNext: Math.max(sv.omrNext ?? 1, Math.max(1, Math.round(from) || 1) + n) });
    } catch { toast('error', s('Printing is not available here.', 'چاپ در اینجا در دسترس نیست.')); }
  };
  return (
    <Modal title={s('Print scan-readable forms', 'چاپ فرم قابل‌خواندن توسط اسکن')} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="omr-print-go" onClick={printAll}>{s(`Print ${n} forms`, `چاپ ${fmt(n)} فرم`)}</button></>}>
      <div className="sv-controls">
        <label>{s('First form number', 'شمارهٔ اولین فرم')}<input className="input" type="number" min={1} data-testid="omr-from" value={from} onChange={(e) => setFrom(Number(e.target.value))} /></label>
        <label>{s('Copies (max 500)', 'تعداد نسخه (حداکثر ۵۰۰)')}<input className="input" type="number" min={1} max={500} data-testid="omr-count" value={count} onChange={(e) => setCount(Number(e.target.value))} /></label>
        <div className="seg" role="group"><button className={fl === 'fa' ? 'active' : ''} onClick={() => setFl('fa')}>فارسی</button><button className={fl === 'en' ? 'active' : ''} onClick={() => setFl('en')}>English</button></div>
      </div>
      <p className="sv-note" data-testid="omr-info">{s(`${lay.pages} page(s) per form. ${lay.readable.length} question(s) are read from the scan${lay.manual.length ? `; ${lay.manual.length} number / text question(s) are still typed by hand` : ''}.`, `هر فرم ${fmt(lay.pages)} صفحه است. ${fmt(lay.readable.length)} پرسش از روی اسکن خوانده می‌شود${lay.manual.length ? `؛ ${fmt(lay.manual.length)} پرسش عددی/متنی همچنان دستی وارد می‌شود` : ''}.`)}</p>
      {!sv.idCol && <p className="sv-note warn">{s('Tip: choose a form-number column (Data entry → Data-entry errors) so the serial number on each form is stored with its answers.', 'نکته: ستون «شمارهٔ فرم» را انتخاب کنید (زبانهٔ بررسی داده) تا شمارهٔ هر فرم کنار پاسخ‌هایش ثبت شود.')}</p>}
      {lay.overflow && <p className="sv-note warn">{s('Some questions are too long to fit a page; shorten their options.', 'برخی پرسش‌ها از یک صفحه بلندترند؛ گزینه‌ها را کوتاه کنید.')}</p>}
      <p className="sv-note">{s('Print on white paper and make sure the four black squares in the corners are not cut off (any print scale is fine).', 'روی کاغذ سفید چاپ کنید و مطمئن شوید چهار مربع سیاه گوشه‌ها بریده نمی‌شوند (مقیاس چاپ مهم نیست).')}</p>
      <iframe ref={frame} title="preview" data-testid="omr-frame" className="sv-print-frame" srcDoc={preview} />
    </Modal>
  );
}

// ------------------------------------------------------------------- import

export function ImportTab({ sv, tables }: { sv: Survey; tables: Table[] }) {
  const s = useSx();
  const fmt = useFmt();
  const target = tables.find((x) => x.name === sv.table);
  const sources = tables.filter((x) => x.name !== sv.table && x.name !== sv.table2);
  const [srcName, setSrcName] = useState('');
  const src = sources.find((x) => x.name === srcName) ?? sources[0];
  const [maps, setMaps] = useState<Record<string, Record<string, string>>>({});
  const [skipBad, setSkipBad] = useState(true);
  const mapping = src ? (maps[src.name] ?? autoMapping(src, sv)) : {};
  const plan = useMemo(() => (src && target ? planImport(src, sv, target, mapping, skipBad) : null), [src, target, sv, mapping, skipBad]);
  const errText = (e: string) => (e === 'range' ? s('out of range', 'خارج از دامنه') : e === 'number' ? s('not a number', 'عدد نیست') : s('not an option', 'گزینهٔ نامعتبر'));
  if (!target) return <p className="sv-note warn">{s('The responses table is missing.', 'جدول پاسخ‌ها پیدا نشد.')}</p>;
  const noOpts = sv.questions.filter((q) => (q.type === 'single' || q.type === 'multi') && optionsOf(q, target).length === 0);
  const run = () => {
    if (!plan || !plan.rows.length) return;
    const n = appendRows(target.name, plan.rows);
    toast('success', s(`${n} rows added to "${target.name}".`, `${fmt(n)} ردیف به «${target.name}» افزوده شد.`));
  };
  return (
    <div className="sv-compare" data-testid="import-tab">
      <section className="card sv-card">
        <header><h3>{s('Bring in answers typed elsewhere', 'آوردن پاسخ‌هایی که جای دیگر تایپ شده')}</h3></header>
        <p className={PAD}>{s('Import the file (Excel, CSV…) in the Data section first. Here every cell is checked against the questionnaire — option numbers or names, scale values — converted to the stored form, and only then added to the responses table.', 'ابتدا فایل (اکسل، CSV…) را در بخش داده وارد کنید. اینجا هر خانه با پرسشنامه سنجیده می‌شود (شمارهٔ گزینه یا نام آن، مقدار مقیاس)، به شکل ذخیره‌شده تبدیل می‌شود و بعد به جدول پاسخ‌ها افزوده می‌شود.')}</p>
        {sources.length === 0 ? <p className={PAD}>{s('There is no other table yet. Import your file in the Data section.', 'جدول دیگری وجود ندارد. فایل را در بخش داده وارد کنید.')} <button className="btn sm" onClick={() => setView('data')}>{s('Go to Data', 'رفتن به بخش داده')}</button></p> : (
          <>
            <div className="sv-controls">
              <label>{s('Table with the typed answers', 'جدول پاسخ‌های تایپ‌شده')}
                <select className="select" data-testid="imp-src" value={src?.name ?? ''} onChange={(e) => setSrcName(e.target.value)}>{sources.map((x) => <option key={x.name} value={x.name}>{x.name} ({fmt(x.rows.length)})</option>)}</select>
              </label>
              <label className="sv-check1"><input type="checkbox" data-testid="imp-skip" checked={skipBad} onChange={(e) => setSkipBad(e.target.checked)} /> {s('Leave out rows that have an unreadable answer (otherwise the answer is left empty)', 'ردیف‌های دارای پاسخ ناخوانا وارد نشوند (وگرنه آن پاسخ خالی می‌ماند)')}</label>
            </div>
            {noOpts.length > 0 && <p className="sv-note warn">{s('These choice questions have no option list, so codes cannot be decoded: ', 'این پرسش‌های گزینه‌ای فهرست گزینه ندارند و کدها رمزگشایی نمی‌شوند: ')}{noOpts.map((q) => q.label).join('، ')}</p>}
            {src && (
              <table className="sv-table" data-testid="imp-map">
                <thead><tr><th>{s('Question', 'پرسش')}</th><th>{s('Column in the file', 'ستون در فایل')}</th></tr></thead>
                <tbody>{sv.questions.map((q) => (
                  <tr key={q.id}><td dir="auto">{q.label}</td><td>
                    <select className="select" aria-label={q.label} value={mapping[q.id] ?? ''} onChange={(e) => setMaps({ ...maps, [src.name]: { ...mapping, [q.id]: e.target.value } })}>
                      <option value="">{s('— not in the file —', '— در فایل نیست —')}</option>
                      {src.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                    </select></td></tr>
                ))}</tbody>
              </table>
            )}
            {plan && (
              <>
                <div className="sv-stats">
                  <div className="sv-kpi"><div className="sv-kpi-v">{fmt(plan.read)}</div><div className="sv-kpi-l">{s('rows in the file', 'ردیف در فایل')}</div></div>
                  <div className="sv-kpi"><div className="sv-kpi-v" data-testid="imp-ok">{fmt(plan.rows.length)}</div><div className="sv-kpi-l">{s('will be added', 'افزوده می‌شود')}</div></div>
                  <div className="sv-kpi"><div className="sv-kpi-v" data-testid="imp-skipped">{fmt(plan.skipped.length)}</div><div className="sv-kpi-l">{s('left out', 'کنار گذاشته')}</div></div>
                  <div className="sv-kpi"><div className="sv-kpi-v">{fmt(plan.problems.length)}</div><div className="sv-kpi-l">{s('unreadable answers', 'پاسخ ناخوانا')}</div></div>
                </div>
                {plan.problems.length > 0 && (
                  <table className="sv-table" data-testid="imp-problems">
                    <thead><tr><th>{s('Row in file', 'ردیف فایل')}</th><th>{s('Question', 'پرسش')}</th><th>{s('Value', 'مقدار')}</th><th>{s('Problem', 'مشکل')}</th></tr></thead>
                    <tbody>{plan.problems.slice(0, 30).map((p, i) => <tr key={i}><td>{fmt(p.srcRow + 1)}</td><td dir="auto">{p.q.label}</td><td dir="auto">{p.raw}</td><td>{errText(p.error)}</td></tr>)}</tbody>
                  </table>
                )}
                <div><button className="btn primary" data-testid="imp-go" disabled={!plan.rows.length} onClick={run}>{s(`Add ${plan.rows.length} rows to the responses`, `افزودن ${fmt(plan.rows.length)} ردیف به پاسخ‌ها`)}</button></div>
              </>
            )}
          </>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ publish

export function PublishTab({ sv, t, tables }: { sv: Survey; t: Table; tables: Table[] }) {
  const s = useSx();
  const fmt = useFmt();
  const lang = useStore((x) => x.lang);
  const lab = useMemo(() => resultLabels(lang), [lang]);
  const built = useMemo(() => buildResultTables(sv, t, lab), [sv, t, lab]);
  const pub = sv.published;
  const same = sameTable;
  const upToDate = !!pub && same(tables.find((x) => x.name === pub.results), built.results) && same(tables.find((x) => x.name === pub.summary), built.summary);
  const held = built.counts.all - built.counts.valid.length;
  const publish = () => {
    const a = upsertTable(built.results);
    const b = upsertTable(built.summary);
    updateSurvey(sv.id, { published: { results: a, summary: b, n: built.counts.valid.length, held, auto: pub?.auto } });
    toast('success', s(`Published: "${a}" and "${b}".`, `منتشر شد: «${a}» و «${b}».`));
  };
  const makeDash = () => {
    const ok = createSurveyDashboard(sv.id, {
      respondents: s('Respondents', 'پاسخ‌دهندگان'), score: s('Overall score', 'نمرهٔ کلی'), nps: 'NPS',
      by: (q: string) => s(`Score by ${q}`, `نمرهٔ کلی بر حسب ${q}`), summary: s('Summary', 'خلاصه'), dash: s('Dashboard', 'داشبورد'),
    });
    if (ok) setView('dashboard'); else toast('error', s('Publish the results first.', 'اول نتایج را منتشر کنید.'));
  };
  const idCol = sv.idCol ? t.columns.findIndex((c) => c.name === sv.idCol) : -1;
  const label = (r: number) => (idCol >= 0 ? toText(t.rows[r][idCol]) : null) ?? String(r + 1);
  const ruleSet = new Set(built.counts.failedRules);
  const badSet = new Set(built.counts.badAnswers);
  const heldRows = [...new Set([...ruleSet, ...badSet])].sort((a, b) => a - b);
  return (
    <div className="sv-compare" data-testid="publish-tab">
      <section className="card sv-card">
        <header><h3>{s('Validated results for dashboards, apps and reports', 'نتایج معتبر برای داشبورد، اپ و گزارش')}</h3></header>
        <p className={PAD}>{s('Dashboards, apps and reports should use these two tables, not the raw responses. They contain only respondents who passed every verification rule and whose answers all fit the questionnaire; answers are decoded and scores added. Publishing again updates them in place, so what you built on them keeps working.', 'داشبورد، اپ و گزارش باید از این دو جدول استفاده کنند، نه از پاسخ‌های خام. فقط پاسخ‌دهندگانی در آن‌ها هستند که همهٔ قاعده‌های راستی‌آزمایی را گذرانده‌اند و همهٔ پاسخ‌هایشان با پرسشنامه می‌خواند؛ پاسخ‌ها رمزگشایی و نمره‌ها اضافه شده است. انتشار دوباره آن‌ها را در جا به‌روز می‌کند و کارهایی که روی آن‌ها ساخته‌اید سالم می‌ماند.')}</p>
        <div className="sv-stats">
          <div className="sv-kpi"><div className="sv-kpi-v">{fmt(built.counts.all)}</div><div className="sv-kpi-l">{s('respondents in total', 'کل پاسخ‌دهندگان')}</div></div>
          <div className="sv-kpi"><div className="sv-kpi-v" data-testid="pub-valid">{fmt(built.counts.valid.length)}</div><div className="sv-kpi-l">{s('valid — published', 'معتبر — منتشر می‌شود')}</div></div>
          <div className="sv-kpi"><div className="sv-kpi-v" data-testid="pub-held">{fmt(held)}</div><div className="sv-kpi-l">{s('held back', 'نگه داشته شده')}</div></div>
          <div className="sv-kpi"><div className="sv-kpi-v">{fmt(built.counts.failedRules.length)}</div><div className="sv-kpi-l">{s('broke a rule', 'نقض قاعده')}</div></div>
          <div className="sv-kpi"><div className="sv-kpi-v">{fmt(built.counts.badAnswers.length)}</div><div className="sv-kpi-l">{s('invalid answers', 'پاسخ نامعتبر')}</div></div>
        </div>
        <table className="sv-table">
          <tbody>
            <tr><th>{s('Respondents table', 'جدول پاسخ‌دهندگان')}</th><td dir="auto" data-testid="pub-name1">{built.results.name}</td><td>{fmt(built.results.rows.length)} × {fmt(built.results.columns.length)}</td></tr>
            <tr><th>{s('Summary table', 'جدول خلاصه')}</th><td dir="auto" data-testid="pub-name2">{built.summary.name}</td><td>{fmt(built.summary.rows.length)} × {fmt(built.summary.columns.length)}</td></tr>
          </tbody>
        </table>
        <div className="sv-controls">
          <button className="btn primary" data-testid="pub-go" disabled={built.counts.valid.length === 0} onClick={publish}>{pub ? s('Update published tables', 'به‌روزرسانی جدول‌های منتشرشده') : s('Publish validated results', 'انتشار نتایج معتبر')}</button>
          {pub && <span className={`sv-p ${upToDate ? 'sv-p-yes' : 'sv-p-no'}`} data-testid="pub-status">{upToDate ? s('Up to date', 'به‌روز است') : s('Out of date — the responses or rules changed', 'قدیمی است — پاسخ‌ها یا قاعده‌ها تغییر کرده‌اند')}</span>}
          {pub && <label className="check"><input type="checkbox" data-testid="pub-auto" checked={pub.auto === true} onChange={(e) => { updateSurvey(sv.id, { published: { ...pub, auto: e.target.checked } }); if (e.target.checked) republishSurveys(); }} /><span>{s('Keep these tables up to date automatically', 'جدول‌ها خودکار به‌روز بمانند')}</span></label>}
          {pub && <button className="btn" data-testid="pub-dash" onClick={makeDash}>{s('Create a dashboard', 'ساخت داشبورد')}</button>}
          {pub && <button className="btn" onClick={() => { selectTable(pub.results); setView('data'); }}>{s('Open in Data', 'باز کردن در بخش داده')}</button>}
        </div>
        {heldRows.length > 0 && (
          <details className="sv-details" data-testid="pub-held-list">
            <summary>{s('Respondents held back', 'پاسخ‌دهندگان نگه‌داشته‌شده')} ({fmt(heldRows.length)})</summary>
            <ul className="sv-answers">{heldRows.slice(0, 100).map((r) => <li key={r}>{s('Form', 'فرم')} {label(r)} — {[ruleSet.has(r) ? s('broke a rule', 'نقض قاعده') : '', badSet.has(r) ? s('invalid answer', 'پاسخ نامعتبر') : ''].filter(Boolean).join('، ')}</li>)}</ul>
          </details>
        )}
      </section>
    </div>
  );
}
