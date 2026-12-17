import { useEffect, useMemo, useRef, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { Modal } from '../components/ui';
import {
  compareEntries, duplicateIds, entryText, invalidCells, optionsOf, parseEntry, toNum, toText,
} from '../core/survey';
import type { EntryError, Survey, SurveyQuestion } from '../core/survey';
import type { Cell, Table } from '../core/types';
import { useFmt } from '../i18n';
import { CollectedBar, ScanViewer, scansFromFiles } from './SurveyScan';
import { OmrReader, useFlagText } from './SurveyOmr';
import type { OmrRow } from './SurveyOmr';
import type { Scan } from './SurveyScan';
import { addTables, askConfirm, checkSurveyRow, deleteRow, saveSurveyRow, toast, updateCell, updateSurvey } from '../store/actions';

const colIndex = (t: Table, q: SurveyQuestion) => t.columns.findIndex((c) => c.name === q.col);

function useErrText() {
  const s = useSx();
  return (e: EntryError) => (e === 'range' ? s('out of range', 'خارج از دامنه') : e === 'number' ? s('not a number', 'عدد نیست') : s('not an option', 'گزینهٔ نامعتبر'));
}

// ------------------------------------------------------------------- entry

/** Keyboard-first data entry for paper forms: one form (respondent) at a time, codes typed as printed on the paper. */
export function EntryTab({ sv, tables, editRow, onEditDone, onSetup }: { sv: Survey; tables: Table[]; editRow: { table: string; row: number } | null; onEditDone: () => void; onSetup?: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const errText = useErrText();
  const [target, setTarget] = useState<1 | 2>(1);
  const [auto, setAuto] = useState(true);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [dupOk, setDupOk] = useState(false);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const [scans, setScans] = useState<Scan[]>([]);
  const [scanIdx, setScanIdx] = useState(0);
  const [follow, setFollow] = useState(true);
  const fileIn = useRef<HTMLInputElement>(null);
  const [omr, setOmr] = useState(false);
  const [omrEver, setOmrEver] = useState(false);
  const [omrNote, setOmrNote] = useState<OmrRow | null>(null);
  const omrUrls = useRef<Set<string>>(new Set());
  const flagText = useFlagText();
  const scansRef = useRef<Scan[]>([]);
  scansRef.current = scans;
  useEffect(() => () => scansRef.current.forEach((x) => { if (!omrUrls.current.has(x.url)) URL.revokeObjectURL(x.url); }), []);
  const saveRef = useRef<() => void>(() => undefined);
  const t2 = sv.table2 ? tables.find((x) => x.name === sv.table2) : undefined;
  const tt = target === 2 && t2 ? t2 : tables.find((x) => x.name === sv.table);
  const qs = sv.questions;
  const opts = useMemo(() => Object.fromEntries(qs.map((q) => [q.id, optionsOf(q, tt)])), [qs, tt]);

  const blank = (justSaved = 0): Record<string, string> => {
    const v: Record<string, string> = {};
    const idQ = qs.find((q) => q.col === sv.idCol);
    if (idQ && tt) {
      const ci = colIndex(tt, idQ);
      const nums = ci < 0 ? [] : tt.rows.map((r) => toNum(r[ci])).filter((x): x is number => x !== null);
      v[idQ.id] = String(Math.max(justSaved, ...nums, 0) + 1);
    }
    return v;
  };
  const load = (row: number) => {
    if (!tt) return;
    const v: Record<string, string> = {};
    for (const q of qs) { const ci = colIndex(tt, q); if (ci >= 0) v[q.id] = entryText(q, tt.rows[row]?.[ci] ?? null, opts[q.id] ?? []); }
    setVals(v); setEditing(row); setMsg(''); setDupOk(false);
  };
  const reset = (justSaved = 0) => { setOmrNote(null); setVals(blank(justSaved)); setEditing(null); setMsg(''); setDupOk(false); setTimeout(() => refs.current[0]?.focus(), 0); };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (editRow && sv.table2 && (editRow.table === sv.table2) !== (target === 2)) { setTarget(editRow.table === sv.table2 ? 2 : 1); return; }
    if (editRow && tt && editRow.table === tt.name) load(editRow.row); else if (!editRow) reset();
  }, [editRow, tt?.name]);

  if (!tt) return <p className="sv-note warn">{s('The responses table is missing.', 'جدول پاسخ‌ها پیدا نشد.')}</p>;
  if (!qs.some((q) => q.type !== 'skip' && q.col !== sv.idCol)) {
    return (
      <div className="sv-note" data-testid="entry-noq">
        <p>{s('There are no questions to enter yet. Each saved form becomes one row of the table, and each question is a column, so add your questions first.', 'هنوز پرسشی برای ثبت پاسخ وجود ندارد. هر فرم ثبت‌شده یک ردیف از جدول می‌شود و هر پرسش یک ستون آن است؛ پس اول پرسش‌ها را اضافه کنید.')}</p>
        {onSetup && <button className="btn primary" data-testid="entry-go-setup" onClick={onSetup}>{s('Add questions', 'افزودن پرسش‌ها')}</button>}
      </div>
    );
  }
  if (!qs.length) return <p className="sv-note">{s('Add questions first (Questions tab).', 'ابتدا در زبانهٔ «پرسش‌ها» پرسش‌ها را اضافه کنید.')}</p>;

  const parsed = qs.map((q) => parseEntry(q, vals[q.id] ?? '', opts[q.id] ?? []));
  const firstBad = parsed.findIndex((r) => !r.ok);
  const idQ = qs.find((q) => q.col === sv.idCol);
  const idVal = idQ ? toText(parsed[qs.indexOf(idQ)].ok ? (parsed[qs.indexOf(idQ)] as { value: Cell }).value : null) : null;
  const dupRows = idQ && idVal !== null ? duplicateIds({ ...tt, rows: [...tt.rows.filter((_, i) => i !== editing), [...tt.columns.map((c) => (c.name === idQ.col ? idVal : null))]] }, idQ.col) : [];
  const isDup = dupRows.length > 0 && editing === null;

  const save = () => {
    if (firstBad >= 0) { setMsg(s('Fix the red answers first.', 'ابتدا پاسخ‌های قرمز را اصلاح کنید.')); refs.current[firstBad]?.focus(); return; }
    if (qs.every((q, i) => q.col === sv.idCol || (parsed[i].ok && (parsed[i] as { value: Cell }).value === null))) { setMsg(s('Nothing to save: every answer is empty.', 'چیزی برای ثبت نیست: همهٔ پاسخ‌ها خالی است.')); return; }
    if (isDup && !dupOk) { setMsg(s(`Form no. ${idVal} was already entered. Press Enter again to save it anyway.`, `فرم شمارهٔ ${idVal} قبلاً وارد شده است. برای ثبت دوباره، یک بار دیگر Enter بزنید.`)); setDupOk(true); return; }
    const base: Cell[] = editing !== null ? (tt.rows[editing] ?? []).slice() : tt.columns.map(() => null);
    qs.forEach((q, i) => { const ci = colIndex(tt, q); const r = parsed[i]; if (ci >= 0 && r.ok) base[ci] = r.value; });
    const why = checkSurveyRow(tt.name, editing, base);
    if (why) { setMsg(s(`The table's rules do not allow this row: ${why}`, `قوانین جدول اجازهٔ ثبت این فرم را نمی‌دهد: ${why}`)); return; }
    const at = saveSurveyRow(tt.name, editing, base);
    setMsg(s(`Saved as row ${at + 1}.`, `به‌عنوان ردیف ${fmt(at + 1)} ثبت شد.`));
    if (editing !== null) onEditDone();
    else {
      const num = toNum(idVal);
      const nxt = num === null ? -1 : scans.findIndex((x) => x.num === num + 1);
      setScanIdx(nxt >= 0 ? nxt : Math.min(scans.length - 1, (followIdx >= 0 ? followIdx : scanIdx) + 1));
      reset(num ?? 0);
    }
  };
  saveRef.current = save;
  const typedNum = idQ ? toNum(idVal) : null;
  const followIdx = follow && typedNum !== null ? scans.findIndex((x) => x.num === typedNum) : -1;
  const shownIdx = followIdx >= 0 ? followIdx : scanIdx;
  const idCi = idQ ? colIndex(tt, idQ) : -1;
  const enteredNums = idCi >= 0 ? new Set(tt.rows.map((r) => toNum(r[idCi])).filter((x): x is number => x !== null)) : null;
  const missing = enteredNums && sv.collected && sv.collected > 0 && sv.collected <= 5000 ? Array.from({ length: sv.collected }, (_, k) => k + 1).filter((n) => !enteredNums.has(n)) : null;
  const pickNum = (n: number) => { if (idQ) { setVals((v) => ({ ...v, [idQ.id]: String(n) })); setTimeout(() => refs.current[qs.indexOf(idQ) + 1]?.focus(), 0); } };
  const addScans = (files: FileList | null) => {
    if (!files?.length) return;
    const add = scansFromFiles([...files]);
    if (!add.length) { toast('error', s('Choose image files (JPG, PNG…).', 'فایل تصویر (JPG، PNG…) انتخاب کنید.')); return; }
    scans.forEach((x) => { if (!omrUrls.current.has(x.url)) URL.revokeObjectURL(x.url); });
    setScans(add); setScanIdx(0);
    if (fileIn.current) fileIn.current.value = '';
  };
  const openOmr = (row: OmrRow) => {
    row.files.forEach((f) => omrUrls.current.add(f.url));
    setScans(row.files.map((f) => ({ name: f.name, url: f.url, num: row.serial })));
    setScanIdx(0); setFollow(false);
    const v = blank(0);
    for (const q of qs) { if (q.col === sv.idCol) v[q.id] = String(row.serial); else if (row.form.vals[q.id] !== undefined) v[q.id] = row.form.vals[q.id]; }
    setVals(v); setEditing(null); setMsg(''); setDupOk(false); setOmrNote(row);
    const firstFlag = qs.findIndex((q) => row.form.flags.some((f) => f.q === q.id && f.review));
    setTimeout(() => refs.current[firstFlag >= 0 ? firstFlag : 0]?.focus(), 0);
  };
  const next = (i: number) => { if (i + 1 < qs.length) refs.current[i + 1]?.focus(); else saveRef.current(); };
  const hint = (q: SurveyQuestion): string[] => {
    const o = opts[q.id] ?? [];
    if (q.type === 'likert') return [`${q.min ?? 1} – ${q.max ?? 5}`];
    if (q.type === 'nps') return ['0 – 10'];
    if ((q.type === 'single' || q.type === 'ordinal' || q.type === 'multi') && o.length) return o.map((x, i) => `${i + 1} = ${x}`);
    return [];
  };
  const oneKey = (q: SurveyQuestion) => q.type === 'likert' ? (q.max ?? 5) <= 9 && (q.min ?? 1) >= 0 : (q.type === 'single' || q.type === 'ordinal') && (opts[q.id] ?? []).length > 0 && (opts[q.id] ?? []).length <= 9;
  const shown = [...tt.rows.keys()].slice(-8).reverse();
  const decode = (r: number) => qs.slice(0, 7).map((q) => { const ci = colIndex(tt, q); return ci < 0 ? '' : String(tt.rows[r][ci] ?? '·'); }).join(' | ');
  const makeSecond = () => {
    const nm = sv.table + '_2';
    const [name] = addTables([{ name: nm, columns: tt.columns.map((c) => ({ ...c })), rows: [] }]);
    updateSurvey(sv.id, { table2: name });
    setTarget(2);
    toast('success', s(`Second-entry table "${name}" created.`, `جدول ورود دوم «${name}» ساخته شد.`));
  };

  return (
    <div className="sv-entry" data-testid="entry">
      <div className="sv-controls">
        <div className="sv-kpi"><div className="sv-kpi-v" data-testid="ent-count">{fmt(tt.rows.length)}</div><div className="sv-kpi-l">{s('forms entered', 'فرم وارد شده')} · {tt.name}</div></div>
        {t2 ? (
          <div className="seg" role="group">
            <button className={target === 1 ? 'active' : ''} onClick={() => setTarget(1)}>{s('First entry', 'ورود اول')}</button>
            <button className={target === 2 ? 'active' : ''} data-testid="ent-second" onClick={() => setTarget(2)}>{s('Second entry', 'ورود دوم')}</button>
          </div>
        ) : <button className="btn" data-testid="ent-make2" title={s('For double data entry: a second person types the same forms, then the two are compared', 'برای ورود مضاعف: نفر دوم همان فرم‌ها را دوباره وارد می‌کند و دو جدول مقایسه می‌شوند')} onClick={makeSecond}>{s('Start double entry', 'شروع ورود مضاعف')}</button>}
        <input ref={fileIn} type="file" accept="image/*" multiple hidden data-testid="scan-file" onChange={(e) => addScans(e.target.files)} />
        <button className="btn" data-testid="scan-open" title={s('Show the scanned forms next to the entry form. They stay in this browser session only.', 'فرم‌های اسکن‌شده را کنار فرم ورود نشان می‌دهد. فقط در همین نشست مرورگر می‌مانند.')} onClick={() => fileIn.current?.click()}>{s('Open scans…', 'باز کردن اسکن‌ها…')}</button>
        <button className="btn" data-testid="omr-start" title={s('Read ticked boxes from scans of forms printed with “Print scan-readable forms”', 'خواندن خانه‌های علامت‌خورده از اسکن فرم‌هایی که با «چاپ فرم قابل‌خواندن» چاپ شده‌اند')} onClick={() => { setOmr(true); setOmrEver(true); }}>{s('Read scans automatically…', 'خواندن خودکار اسکن‌ها…')}</button>
        <label className="sv-check1"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> {s('Jump to the next question after one key', 'پس از یک کلید به پرسش بعد برو')}</label>
      </div>
      <CollectedBar entered={tt.rows.length} collected={sv.collected} onCollected={(n) => updateSurvey(sv.id, { collected: n })} missing={target === 1 ? missing : null} onPick={pickNum} />
      <p className="sv-note">{s('Type the code printed on the paper (the number of the ticked option, or the scale value). Enter moves on; leave a box empty if the question was not answered. On the last question Enter saves the form; Ctrl+Enter saves from any box; ↑ ↓ move between questions.', 'کدی را که روی کاغذ است بزنید (شمارهٔ گزینهٔ علامت‌خورده یا مقدار مقیاس). Enter به پرسش بعد می‌رود؛ اگر پرسشی بی‌پاسخ بود خالی بگذارید. در آخرین پرسش، Enter فرم را ثبت می‌کند؛ Ctrl+Enter از هر خانه ثبت می‌کند؛ ↑ ↓ بین پرسش‌ها حرکت می‌کنند.')}</p>
      {omrEver && <div hidden={!omr}><OmrReader sv={sv} tt={tt} opts={opts} entered={enteredNums} onOpen={openOmr} onClose={() => setOmr(false)} /></div>}
      {omrNote && (
        <p className="sv-note warn" data-testid="omr-note">{s(`Form ${omrNote.serial} read from the scan — check: `, `فرم ${fmt(omrNote.serial)} از اسکن خوانده شد — بررسی کنید: `)}{omrNote.form.flags.filter((f) => f.review).map((f) => `${f.q ? (qs.find((q) => q.id === f.q)?.label ?? '') + ': ' : ''}${flagText(f.kind)}`).join('؛ ') || s('all answers are clear', 'همهٔ پاسخ‌ها روشن است')}{omrNote.form.flags.some((f) => f.kind === 'manual') ? ' · ' + s('number / text questions are typed by hand', 'پرسش‌های عددی و متنی را دستی وارد کنید') : ''}</p>
      )}
      <div className={scans.length ? 'sv-ent-split' : undefined}>
      {scans.length > 0 && <ScanViewer scans={scans} index={shownIdx} follow={follow} onIndex={(i) => { setFollow(false); setScanIdx(i); }} onFollow={setFollow} onClear={() => { scans.forEach((x) => { if (!omrUrls.current.has(x.url)) URL.revokeObjectURL(x.url); }); setScans([]); }} />}
      <section className="card sv-card">
        <header><h3>{editing !== null ? s(`Editing row ${editing + 1}`, `ویرایش ردیف ${fmt(editing + 1)}`) : s('New form', 'فرم جدید')}</h3>{editing !== null && <button className="btn sm" onClick={() => { onEditDone(); reset(); }}>{s('Cancel', 'انصراف')}</button>}</header>
        <div className="sv-ent-grid">
          {qs.map((q, i) => {
            const r = parsed[i];
            return (
              <div key={q.id} className={`sv-ent-row${r.ok ? '' : ' bad'}`}>
                <label htmlFor={`ent-${i}`} dir="auto">{i + 1}. {q.label}</label>
                <input
                  id={`ent-${i}`} data-testid={`ent-${i}`} className="input sv-ent-in" dir="ltr" inputMode="numeric" autoComplete="off"
                  ref={(el) => { refs.current[i] = el; }} value={vals[q.id] ?? ''} aria-invalid={!r.ok}
                  onChange={(e) => {
                    const v = e.target.value;
                    setVals({ ...vals, [q.id]: v }); setDupOk(false);
                    if (auto && oneKey(q) && v.trim().length === 1 && parseEntry(q, v, opts[q.id] ?? []).ok) { if (i + 1 < qs.length) refs.current[i + 1]?.focus(); else setTimeout(() => saveRef.current(), 0); } // focus moves at once so fast typists never double-type into one box
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveRef.current(); }
                    else if (e.key === 'Enter') { e.preventDefault(); next(i); }
                    else if (e.key === 'ArrowDown' && i + 1 < qs.length) { e.preventDefault(); refs.current[i + 1]?.focus(); }
                    else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); refs.current[i - 1]?.focus(); }
                  }}
                />
                <span className="sv-ent-pv" dir="auto">{r.ok ? (r.value === null ? <i>{s('empty', 'خالی')}</i> : String(r.value)) : <b>{errText(r.error)}</b>}</span>
                <span className="sv-ent-hint">{hint(q).map((h) => <bdi key={h} className="sv-ent-opt">{h}</bdi>)}</span>
              </div>
            );
          })}
        </div>
        <div className="sv-controls">
          <button className="btn primary" data-testid="ent-save" onClick={save}>{editing !== null ? s('Save changes', 'ذخیرهٔ تغییرات') : s('Save form', 'ثبت فرم')}</button>
          <span className="sv-note" data-testid="ent-msg" role="status">{msg}</span>
        </div>
      </section>
      </div>
      <section className="card sv-card">
        <header><h3>{s('Last forms', 'آخرین فرم‌ها')}</h3></header>
        {shown.length === 0 ? <p className="sv-note">{s('Nothing entered yet.', 'هنوز چیزی وارد نشده است.')}</p> : (
          <table className="sv-table" data-testid="ent-recent">
            <tbody>
              {shown.map((r) => (
                <tr key={r}><th>{fmt(r + 1)}</th><td dir="auto">{decode(r)}</td>
                  <td><button className="btn ghost sm" data-testid="ent-edit" onClick={() => load(r)}>{s('Edit', 'ویرایش')}</button>
                    <button className="btn ghost sm" aria-label={s('Delete row', 'حذف ردیف')} onClick={() => askConfirm({ title: s('Delete form', 'حذف فرم'), message: s(`Delete row ${r + 1}?`, `ردیف ${fmt(r + 1)} حذف شود؟`), confirmLabel: s('Delete', 'حذف'), danger: true, onConfirm: () => { deleteRow(tt.name, r); if (editing === r) reset(); } })}>✕</button></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------- data checks

export function DataChecks({ sv, t, tables, onEdit }: { sv: Survey; t: Table; tables: Table[]; onEdit: (table: string, row: number) => void }) {
  const s = useSx();
  const fmt = useFmt();
  const errText = useErrText();
  const bad = useMemo(() => invalidCells(t, sv), [t, sv]);
  const dups = useMemo(() => (sv.idCol ? duplicateIds(t, sv.idCol) : []), [t, sv.idCol]);
  const t2 = sv.table2 ? tables.find((x) => x.name === sv.table2) : undefined;
  const cmp = useMemo(() => (t2 ? compareEntries(t, t2, sv.idCol) : null), [t, t2, sv.idCol]);
  const cols = t.columns.map((c) => c.name);
  const apply = (m: { rowA: number; col: string; b: string }) => { updateCell(t.name, m.rowA, cols.indexOf(m.col), m.b); };
  return (
    <>
      <section className="card sv-card" data-testid="dc-card">
        <header><h3>{s('Data-entry errors', 'خطاهای ورود داده')}</h3></header>
        <div className="sv-controls">
          <label>{s('Form number column', 'ستون شمارهٔ فرم')}
            <select className="select" data-testid="dc-idcol" value={sv.idCol ?? ''} onChange={(e) => updateSurvey(sv.id, { idCol: e.target.value || undefined })}>
              <option value="">{s('— none —', '— ندارد —')}</option>
              {cols.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        {bad.length === 0 && dups.length === 0 ? <p className="sv-note">{s('No invalid answers or duplicate form numbers found.', 'پاسخ نامعتبر یا شمارهٔ فرم تکراری پیدا نشد.')}</p> : (
          <>
            {dups.length > 0 && <p className="sv-note warn" data-testid="dc-dups">{s('Duplicate form numbers: ', 'شمارهٔ فرم تکراری: ')}{dups.slice(0, 20).map((d) => `${d.value} (${s('rows', 'ردیف')} ${d.rows.map((r) => fmt(r + 1)).join('، ')})`).join('؛ ')}</p>}
            {bad.length > 0 && (
              <table className="sv-table" data-testid="dc-bad">
                <thead><tr><th>{s('Row', 'ردیف')}</th><th>{s('Question', 'پرسش')}</th><th>{s('Value', 'مقدار')}</th><th>{s('Problem', 'مشکل')}</th><th /></tr></thead>
                <tbody>{bad.slice(0, 100).map((b, i) => <tr key={i}><td>{fmt(b.row + 1)}</td><td dir="auto">{b.q.label}</td><td dir="auto">{b.value}</td><td>{errText(b.reason)}</td><td><button className="btn ghost sm" onClick={() => onEdit(t.name, b.row)}>{s('Fix', 'اصلاح')}</button></td></tr>)}</tbody>
              </table>
            )}
            {bad.length > 100 && <p className="sv-note">{s(`Showing the first 100 of ${bad.length}.`, `۱۰۰ مورد اول از ${fmt(bad.length)} نمایش داده شد.`)}</p>}
          </>
        )}
      </section>

      {t2 && cmp && (
        <section className="card sv-card" data-testid="dbl-card">
          <header><h3>{s('Double-entry comparison', 'مقایسهٔ ورود مضاعف')}</h3></header>
          <p className="sv-test"><b data-testid="dbl-n">{fmt(cmp.mismatches.length)}</b> {s(`differences in ${fmt(cmp.compared)} compared forms`, `اختلاف در ${fmt(cmp.compared)} فرم مقایسه‌شده`)}
            {cmp.onlyA.length > 0 && <span> · {s(`${fmt(cmp.onlyA.length)} only in the first entry`, `${fmt(cmp.onlyA.length)} فقط در ورود اول`)}</span>}
            {cmp.onlyB.length > 0 && <span> · {s(`${fmt(cmp.onlyB.length)} only in the second entry`, `${fmt(cmp.onlyB.length)} فقط در ورود دوم`)}</span>}</p>
          {!sv.idCol && <p className="sv-note warn">{s('No form-number column is set, so forms are paired by row order. Choose the column above for a reliable match.', 'ستون شمارهٔ فرم انتخاب نشده و فرم‌ها به ترتیب ردیف جفت شده‌اند. برای تطبیق مطمئن، ستون را بالا انتخاب کنید.')}</p>}
          {cmp.mismatches.length > 0 && (
            <table className="sv-table" data-testid="dbl-list">
              <thead><tr><th>{s('Form', 'فرم')}</th><th>{s('Question', 'پرسش')}</th><th>{s('First', 'اول')}</th><th>{s('Second', 'دوم')}</th><th /></tr></thead>
              <tbody>
                {cmp.mismatches.slice(0, 150).map((m, i) => (
                  <tr key={i}><td>{fmt(m.rowA + 1)}</td><td dir="auto">{m.col}</td><td dir="auto">{m.a || '·'}</td><td dir="auto">{m.b || '·'}</td>
                    <td><button className="btn ghost sm" data-testid="dbl-use2" onClick={() => apply(m)}>{s('Use second', 'دومی درست است')}</button> <button className="btn ghost sm" onClick={() => onEdit(t.name, m.rowA)}>{s('Open', 'باز کردن')}</button></td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------- questionnaire

/** Modal that starts a questionnaire from scratch: name + the table the paper forms will be typed into. */
export function NewPaperSurvey({ onCreate, onClose, taken }: { onCreate: (name: string) => void; onClose: () => void; taken: string[] }) {
  const s = useSx();
  const [name, setName] = useState('');
  const ok = name.trim() !== '';
  return (
    <Modal title={s('New paper questionnaire', 'پرسشنامهٔ کاغذی جدید')} onClose={onClose} narrow
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="pap-create" disabled={!ok} onClick={() => onCreate(name.trim())}>{s('Create', 'ساخت')}</button></>}>
      <p className="sv-note">{s('You design the questions once (type, options, scale). A table for the answers is created, and the Data entry tab lets you type each paper form quickly.', 'پرسش‌ها را یک بار طراحی می‌کنید (نوع، گزینه‌ها، مقیاس). یک جدول برای پاسخ‌ها ساخته می‌شود و زبانهٔ «ورود داده» ثبت سریع هر برگهٔ کاغذی را ممکن می‌کند.')}</p>
      <label className="sv-controls" style={{ flexDirection: 'column', alignItems: 'stretch' }}>{s('Questionnaire name', 'نام پرسشنامه')}
        <input className="input" dir="auto" autoFocus data-testid="pap-name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && ok) onCreate(name.trim()); }} />
      </label>
      {taken.includes(name.trim()) && <p className="sv-note">{s('A table with this name exists; the new one gets a number added.', 'جدولی با این نام هست؛ به نام جدید عدد افزوده می‌شود.')}</p>}
    </Modal>
  );
}
