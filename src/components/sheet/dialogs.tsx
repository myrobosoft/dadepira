import { useEffect, useMemo, useRef, useState } from 'react';
import type { Rect } from '../../core/a1';
import type { PointerEvent as RPointerEvent, ReactNode } from 'react';
import { FUNCTION_GROUPS } from '../../core/formula';
import { udfNames } from '../../core/udf';
import { buildCall, paramsOf } from '../../core/formulaArgs';
import type { FnDoc } from '../../core/formulaDocs';
import { docOf } from '../../core/formulaDocs';
import { distinctColors, isValidName } from '../../core/sheet';
import { formatCustom } from '../../core/numcode';
import type { FindOpts, Sheet, SortKey, Workbook } from '../../core/sheet';
import { columnLabel } from '../../core/sheetOps';
import { DATE_GROUPS } from '../../core/dateGroup';
import type { DateGroup } from '../../core/dateGroup';
import { PIVOT_CHARTS } from '../../core/sheetPivot';
import type { PivotChartKind } from '../../core/sheetPivot';
import type { Table } from '../../core/types';
import { Modal } from '../ui';
import { useSx } from './sxText';

const GROUP_LABEL: Record<string, [string, string]> = {
  math: ['Math', 'ریاضی'],
  stat: ['Statistical', 'آماری'],
  logic: ['Logical', 'منطقی'],
  text: ['Text', 'متنی'],
  date: ['Date & Time', 'تاریخ'],
  lookup: ['Lookup', 'جست‌وجو'],
  mcdm: ['Decision making (MCDM)', 'تصمیم‌گیری چندمعیاره'],
  fin: ['Financial', 'مالی'],
};

function Foot({ onClose, onOk, okLabel, okDisabled, okId }: { onClose: () => void; onOk: () => void; okLabel?: string; okDisabled?: boolean; okId?: string }) {
  const s = useSx();
  return (
    <>
      <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
      <button className="btn primary" data-testid={okId ?? 'sx-dlg-ok'} disabled={okDisabled} onClick={onOk}>{okLabel ?? s('OK', 'تأیید')}</button>
    </>
  );
}

// ------------------------------------------------------------------- sort

export function SortDialog({ sh, wb, si, rect, header, onApply, onClose }: { sh: Sheet; wb: Workbook; si: number; rect: Rect; header: boolean; onApply: (keys: SortKey[], header: boolean) => void; onClose: () => void }) {
  const s = useSx();
  const [hasHeader, setHasHeader] = useState(header);
  type Key = { col: number; asc: boolean; on: boolean; by: 'value' | 'bg' | 'fg'; color: string; onTop: boolean };
  const blank = (): Key => ({ col: rect.c1, asc: true, on: false, by: 'value', color: '', onTop: true });
  const [keys, setKeys] = useState<Key[]>([{ ...blank(), on: true }, blank(), blank()]);
  const cols: number[] = [];
  for (let c = rect.c1; c <= rect.c2; c++) cols.push(c);
  const set = (i: number, p: Partial<(typeof keys)[number]>) => setKeys((k) => k.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <Modal title={s('Sort', 'مرتب‌سازی')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onApply(keys.filter((k) => k.on).map((k) => (k.by === 'value' ? { col: k.col, asc: k.asc } : { col: k.col, asc: true, by: k.by, color: k.color, onTop: k.onTop })), hasHeader)} okId="sx-sort-ok" />}>
      <label className="sx-check">
        <input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> {s('My data has headers', 'ردیف اول عنوان است')}
      </label>
      {keys.map((k, i) => (
        <div className="sx-dlg-row" key={i}>
          <input type="checkbox" checked={k.on} disabled={i === 0} onChange={(e) => set(i, { on: e.target.checked })} aria-label={s('Use this key', 'استفاده از این کلید')} />
          <span className="sx-dlg-lab">{i === 0 ? s('Sort by', 'مرتب‌سازی بر اساس') : s('Then by', 'سپس بر اساس')}</span>
          <select className="input" value={k.col} onChange={(e) => set(i, { col: +e.target.value, on: true })} data-testid={`sx-sort-col-${i}`}>
            {cols.map((c) => <option key={c} value={c}>{columnLabel(sh, wb, si, c, hasHeader ? rect.r1 : null)}</option>)}
          </select>
          <select className="input" value={k.by} onChange={(e) => { const by = e.target.value as Key['by']; set(i, { by, color: by === 'value' ? '' : (distinctColors(sh, k.col, by, hasHeader ? rect.r1 + 1 : rect.r1, rect.r2)[0]?.color ?? ''), on: true }); }} data-testid={`sx-sort-on-${i}`} aria-label={s('Sort on', 'مرتب‌سازی بر پایهٔ')}>
            <option value="value">{s('Values', 'مقدار')}</option>
            <option value="bg">{s('Cell colour', 'رنگ خانه')}</option>
            <option value="fg">{s('Font colour', 'رنگ قلم')}</option>
          </select>
          {k.by === 'value' ? (
            <select className="input" value={k.asc ? 'a' : 'd'} onChange={(e) => set(i, { asc: e.target.value === 'a' })} data-testid={`sx-sort-dir-${i}`}>
              <option value="a">{s('A → Z (smallest first)', 'صعودی')}</option>
              <option value="d">{s('Z → A (largest first)', 'نزولی')}</option>
            </select>
          ) : (
            <>
              <i className="sx-swatch" style={{ background: k.color || 'transparent' }} aria-hidden="true" />
              <select className="input" value={k.color} onChange={(e) => set(i, { color: e.target.value })} data-testid={`sx-sort-color-${i}`} aria-label={s('Colour', 'رنگ')}>
                {distinctColors(sh, k.col, k.by, hasHeader ? rect.r1 + 1 : rect.r1, rect.r2).map((c) => <option key={c.color} value={c.color}>{c.color === '' ? s('(no colour)', '(بدون رنگ)') : c.color} · {c.count}</option>)}
              </select>
              <select className="input" value={k.onTop ? 't' : 'b'} onChange={(e) => set(i, { onTop: e.target.value === 't' })} data-testid={`sx-sort-pos-${i}`}>
                <option value="t">{s('On top', 'بالا')}</option>
                <option value="b">{s('At bottom', 'پایین')}</option>
              </select>
            </>
          )}
        </div>
      ))}
    </Modal>
  );
}

// ------------------------------------------------------------ find / replace

export function FindPanel({ replace, onNext, onAll, onReplace, onReplaceAll, onClose, status }: { replace: boolean; onNext: (o: FindOpts) => void; onAll: (o: FindOpts) => void; onReplace: (o: FindOpts, to: string) => void; onReplaceAll: (o: FindOpts, to: string) => void; onClose: () => void; status: string }) {
  const s = useSx();
  const [text, setText] = useState('');
  const [to, setTo] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const [inFormulas, setInFormulas] = useState(false);
  const [showReplace, setShowReplace] = useState(replace);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  useEffect(() => setShowReplace(replace), [replace]);
  const opts: FindOpts = { text, matchCase, whole, inFormulas };
  return (
    <div className="sx-float" role="dialog" aria-label={s('Find and replace', 'یافتن و جایگزینی')} data-testid="sx-find" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter') { e.preventDefault(); onNext(opts); } }}>
      <div className="sx-float-head">
        <b>{s('Find & replace', 'یافتن و جایگزینی')}</b>
        <span className="spacer" />
        <button className="btn ghost sm icon-only" onClick={onClose} aria-label={s('Close', 'بستن')}>×</button>
      </div>
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Find', 'یافتن')}</span><input ref={ref} className="input" value={text} onChange={(e) => setText(e.target.value)} data-testid="sx-find-text" /></div>
      {showReplace && <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Replace', 'جایگزین')}</span><input className="input" value={to} onChange={(e) => setTo(e.target.value)} data-testid="sx-replace-text" /></div>}
      <div className="sx-opts">
        <label className="sx-check"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> {s('Match case', 'حساس به حروف')}</label>
        <label className="sx-check"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} /> {s('Entire cell', 'کل سلول')}</label>
        <label className="sx-check"><input type="checkbox" checked={inFormulas} onChange={(e) => setInFormulas(e.target.checked)} /> {s('Look in formulas', 'جست‌وجو در فرمول‌ها')}</label>
      </div>
      <div className="sx-float-actions">
        <button className="btn sm primary" onClick={() => onNext(opts)} data-testid="sx-find-next">{s('Find next', 'بعدی')}</button>
        <button className="btn sm" onClick={() => onAll(opts)}>{s('Find all', 'همه')}</button>
        {!showReplace && <button className="btn sm" onClick={() => setShowReplace(true)}>{s('Replace…', 'جایگزینی…')}</button>}
        {showReplace && <button className="btn sm" onClick={() => onReplace(opts, to)}>{s('Replace', 'جایگزین')}</button>}
        {showReplace && <button className="btn sm" onClick={() => onReplaceAll(opts, to)} data-testid="sx-replace-all">{s('Replace all', 'جایگزینی همه')}</button>}
      </div>
      <div className="sx-float-status" aria-live="polite">{status}</div>
    </div>
  );
}

// --------------------------------------------------------- insert function

export function FunctionDialog({ onInsert, onClose }: { onInsert: (name: string) => void; onClose: () => void }) {
  const s = useSx();
  const [group, setGroup] = useState('all');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState('SUM');
  const names = useMemo(() => {
    const custom = udfNames();
    const all = [...FUNCTION_GROUPS.flatMap((g) => (group === 'all' || g.id === group ? g.names : [])), ...(group === 'all' || group === '__custom' ? custom : [])];
    const uniq = Array.from(new Set(all));
    return q ? uniq.filter((n) => n.toLowerCase().includes(q.toLowerCase())) : uniq;
  }, [group, q]);
  return (
    <Modal title={s('Insert function', 'درج تابع')} onClose={onClose} footer={<Foot onClose={onClose} onOk={() => onInsert(pick)} okId="sx-fn-ok" okLabel={s('Insert', 'درج')} />}>
      <div className="sx-dlg-row">
        <input className="input" autoFocus placeholder={s('Search functions…', 'جست‌وجوی تابع…')} value={q} onChange={(e) => setQ(e.target.value)} data-testid="sx-fn-search" />
        <select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="all">{s('All', 'همه')}</option>
          {FUNCTION_GROUPS.map((g) => <option key={g.id} value={g.id}>{GROUP_LABEL[g.id] ? s(...GROUP_LABEL[g.id]) : g.id}</option>)}
          {udfNames().length > 0 && <option value="__custom">{s('Custom (macros)', 'سفارشی (ماکرو)')}</option>}
        </select>
      </div>
      <div className="sx-fn-list" role="listbox">
        {names.map((n) => (
          <button key={n} type="button" role="option" aria-selected={pick === n} className={`sx-fn-item${pick === n ? ' on' : ''}`} onClick={() => setPick(n)} onDoubleClick={() => onInsert(n)}>{n}</button>
        ))}
        {!names.length && <div className="muted">{s('No matching function', 'تابعی پیدا نشد')}</div>}
      </div>
      <div className="sx-fn-hint" dir="ltr">{docOf(pick)?.sig ?? `${pick}(…)`}</div>
      {docOf(pick) && <div className="sx-args-desc">{s(docOf(pick)!.en, docOf(pick)!.fa)}</div>}
    </Modal>
  );
}

// -------------------------------------------------------------- size dialog

export function SizeDialog({ kind, initial, onApply, onClose }: { kind: 'col' | 'row'; initial: number; onApply: (v: number) => void; onClose: () => void }) {
  const s = useSx();
  const [v, setV] = useState(String(initial));
  const n = Number(v);
  const ok = Number.isFinite(n) && n >= 4 && n <= 800;
  return (
    <Modal title={kind === 'col' ? s('Column width', 'عرض ستون') : s('Row height', 'ارتفاع ردیف')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onApply(Math.round(n))} okDisabled={!ok} okId="sx-size-ok" />}>
      <div className="sx-dlg-row">
        <span className="sx-dlg-lab">{s('Size (px)', 'اندازه (پیکسل)')}</span>
        <input className="input" type="number" min={4} max={800} autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok && onApply(Math.round(n))} data-testid="sx-size-input" />
      </div>
    </Modal>
  );
}

export function NoteDialog({ initial, onApply, onClose }: { initial: string; onApply: (text: string) => void; onClose: () => void }) {
  const s = useSx();
  const [v, setV] = useState(initial);
  return (
    <Modal title={s('Cell note', 'یادداشت سلول')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onApply(v)} okId="sx-note-ok" />}>
      <textarea className="input" rows={5} autoFocus value={v} onChange={(e) => setV(e.target.value)} data-testid="sx-note-input" placeholder={s('Write a note… (empty removes it)', 'یادداشت بنویسید… (خالی = حذف)')} style={{ width: '100%', resize: 'vertical' }} />
    </Modal>
  );
}

export function NamesDialog({ names, defaultRef, onApply, onClose }: { names: Record<string, string>; defaultRef: string; onApply: (names: Record<string, string>) => void; onClose: () => void }) {
  const s = useSx();
  const [list, setList] = useState<[string, string][]>(Object.entries(names).map(([k, v]) => [k, v.replace(/^=/, '')]));
  const [nm, setNm] = useState('');
  const [ref, setRef] = useState(defaultRef);
  const lower = list.map(([k]) => k.toLowerCase());
  const bad = nm !== '' && (!isValidName(nm) || lower.includes(nm.toLowerCase()));
  const add = () => {
    if (!nm || bad || !ref.trim()) return;
    setList([...list, [nm, ref.trim().replace(/^=/, '')]]);
    setNm('');
  };
  return (
    <Modal title={s('Name manager', 'مدیریت نام‌ها')} onClose={onClose} footer={<Foot onClose={onClose} onOk={() => onApply(Object.fromEntries(list.map(([k, v]) => [k, '=' + v])))} okId="sx-names-ok" />}>
      <div className="sx-dlg-row">
        <input className="input" placeholder={s('Name (e.g. Sales)', 'نام (مثلاً Sales)')} value={nm} onChange={(e) => setNm(e.target.value)} data-testid="sx-name-new" aria-invalid={bad} style={{ width: 140 }} />
        <input className="input" dir="ltr" placeholder={s('Refers to', 'اشاره به')} value={ref} onChange={(e) => setRef(e.target.value)} data-testid="sx-name-ref" style={{ flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button type="button" className="btn" onClick={add} disabled={!nm || bad} data-testid="sx-name-add">{s('Add', 'افزودن')}</button>
      </div>
      {bad && <div className="muted" style={{ fontSize: 12 }}>{s('Invalid or duplicate name.', 'نام نامعتبر یا تکراری است.')}</div>}
      <div className="sx-names" data-testid="sx-names-list">
        {list.length === 0 && <div className="muted">{s('No names yet. A name stands for a range or a value: =SUM(Sales).', 'هنوز نامی نیست. نام می‌تواند جای یک محدوده یا مقدار بنشیند: =SUM(Sales)')}</div>}
        {list.map(([k, v], i) => (
          <div key={k} className="sx-dlg-row">
            <b style={{ width: 140 }}>{k}</b>
            <code dir="ltr" style={{ flex: 1 }}>{v}</code>
            <button type="button" className="btn" aria-label={s('Delete', 'حذف')} onClick={() => setList(list.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

const NUM_PRESETS: [string, string][] = [
  ['#,##0.00', '1,234.50'],
  ['#,##0;[Red](#,##0)', '(1,234)'],
  ['0.0%', '12.3%'],
  ['000000', '001234'],
  ['0.0,,"M"', '1.2M'],
  ['0" kg"', '12 kg'],
  ['000-000-0000', 'phone'],
  ['yyyy-mm-dd', 'date'],
  ['jyyyy/jmm/jdd', 'شمسی'],
  ['dddd d mmmm yyyy', 'long date'],
  ['hh:mm AM/PM', 'time'],
  ['[>=1000000]0.0,,"M";[>=1000]0.0,"K";0', 'K / M'],
];

export function NumFmtDialog({ initial, sample, onApply, onClose }: { initial: string; sample: number; onApply: (code: string) => void; onClose: () => void }) {
  const s = useSx();
  const [code, setCode] = useState(initial);
  const prev = (() => {
    try {
      return formatCustom(sample, code) ?? String(sample);
    } catch {
      return '—';
    }
  })();
  return (
    <Modal title={s('Custom number format', 'قالب عدد سفارشی')} onClose={onClose} footer={<Foot onClose={onClose} onOk={() => onApply(code.trim())} okDisabled={!code.trim()} okId="sx-numcode-ok" />}>
      <div className="sx-dlg-row">
        <input className="input" dir="ltr" autoFocus value={code} onChange={(e) => setCode(e.target.value)} data-testid="sx-numcode" placeholder="#,##0.00" style={{ flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && code.trim() && onApply(code.trim())} />
      </div>
      <div className="sx-dlg-row">
        <span className="sx-dlg-lab">{s('Preview', 'پیش‌نمایش')}</span>
        <b data-testid="sx-numcode-prev" dir="auto">{prev}</b>
      </div>
      <div className="sx-presets">
        {NUM_PRESETS.map(([c, label]) => (
          <button key={c} type="button" className="btn" dir="ltr" onClick={() => setCode(c)} title={label}>{c}</button>
        ))}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{s('0 # ? digits · , thousands · % percent · "text" · [Red] · ; sections (positive;negative;zero;text) · yyyy mm dd hh ss · jyyyy jmm jdd (Jalali)', '۰ # ? رقم · , هزارگان · % درصد · "متن" · [Red] · ; بخش‌ها (مثبت;منفی;صفر;متن) · yyyy mm dd hh ss · jyyyy jmm jdd (شمسی)')}</div>
    </Modal>
  );
}

export function PivotDialog({ fields, onApply, onClose }: { fields: string[]; onApply: (o: { rowField: number; colField: number | null; valueField: number; agg: 'sum' | 'avg' | 'min' | 'max' | 'count'; rowGroup?: DateGroup; colGroup?: DateGroup; chart?: PivotChartKind }) => void; onClose: () => void }) {
  const s = useSx();
  const [rowF, setRowF] = useState(0);
  const [colF, setColF] = useState(-1);
  const [valF, setValF] = useState(Math.min(1, fields.length - 1));
  const [agg, setAgg] = useState<'sum' | 'avg' | 'min' | 'max' | 'count'>('sum');
  const [rowG, setRowG] = useState<DateGroup | ''>('');
  const [colG, setColG] = useState<DateGroup | ''>('');
  const [chartK, setChartK] = useState<PivotChartKind | ''>('column');
  const [chartTouched, setChartTouched] = useState(false);
  const effChart: PivotChartKind | '' = chartTouched ? chartK : rowG ? 'line' : chartK;
  const groupSel = (v: DateGroup | '', set: (g: DateGroup | '') => void, id: string) => (
    <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Group dates', 'گروه‌بندی تاریخ')}</span>
      <select className="input" value={v} onChange={(e) => set(e.target.value as DateGroup | '')} data-testid={id}>
        <option value="">{s('(no grouping)', '(بدون گروه‌بندی)')}</option>
        {DATE_GROUPS.map((g) => <option key={g.id} value={g.id}>{s(g.en, g.fa)}</option>)}
      </select></div>
  );
  const AGGS: ['sum' | 'avg' | 'min' | 'max' | 'count', string, string][] = [['sum', 'Sum', 'جمع'], ['avg', 'Average', 'میانگین'], ['count', 'Count', 'تعداد'], ['min', 'Min', 'کمینه'], ['max', 'Max', 'بیشینه']];
  const opts = fields.map((f, i) => <option key={i} value={i}>{f}</option>);
  return (
    <Modal title={s('Pivot table', 'جدول محوری')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onApply({ rowField: rowF, colField: colF < 0 ? null : colF, valueField: valF, agg, rowGroup: rowG || undefined, colGroup: colF < 0 ? undefined : colG || undefined, chart: effChart || undefined })} okId="sx-pivot-ok" />}>
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Rows', 'سطرها')}</span><select className="input" value={rowF} onChange={(e) => setRowF(+e.target.value)} data-testid="sx-pivot-row">{opts}</select></div>
      {groupSel(rowG, setRowG, 'sx-pivot-rowgroup')}
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Columns', 'ستون‌ها')}</span><select className="input" value={colF} onChange={(e) => setColF(+e.target.value)} data-testid="sx-pivot-col"><option value={-1}>{s('(none)', '(هیچ)')}</option>{opts}</select></div>
      {colF >= 0 && groupSel(colG, setColG, 'sx-pivot-colgroup')}
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Values', 'مقادیر')}</span><select className="input" value={valF} onChange={(e) => setValF(+e.target.value)} data-testid="sx-pivot-val">{opts}</select></div>
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Summarize by', 'خلاصه با')}</span><select className="input" value={agg} onChange={(e) => setAgg(e.target.value as typeof agg)} data-testid="sx-pivot-agg">{AGGS.map(([k, en, fa]) => <option key={k} value={k}>{s(en, fa)}</option>)}</select></div>
      <div className="sx-dlg-row"><span className="sx-dlg-lab">{s('Chart under the table', 'نمودار زیر جدول')}</span>
        <select className="input" value={effChart} onChange={(e) => { setChartTouched(true); setChartK(e.target.value as PivotChartKind | ''); }} data-testid="sx-pivot-chart">
          <option value="">{s('(no chart)', '(بدون نمودار)')}</option>
          {PIVOT_CHARTS.map((k) => <option key={k} value={k}>{({ column: s('Column', 'ستونی'), bar: s('Bar', 'میله‌ای'), line: s('Line (trend)', 'خطی (روند)'), area: s('Area', 'مساحتی'), pie: s('Pie (first column)', 'دایره‌ای (ستون اول)') })[k]}</option>)}
        </select></div>
      <div className="muted" style={{ fontSize: 12 }}>{s('Creates a new sheet with the summary. Run it again to refresh after the data changes.', 'یک برگهٔ جدید با خلاصه می‌سازد. پس از تغییر داده‌ها دوباره اجرا کنید تا تازه شود.')}</div>
    </Modal>
  );
}

// ----------------------------------------------------------------- dedupe

export function DedupeDialog({ sh, wb, si, rect, header, onApply, onClose }: { sh: Sheet; wb: Workbook; si: number; rect: Rect; header: boolean; onApply: (cols: number[], header: boolean) => void; onClose: () => void }) {
  const s = useSx();
  const [hasHeader, setHasHeader] = useState(header);
  const cols: number[] = [];
  for (let c = rect.c1; c <= rect.c2; c++) cols.push(c);
  const [on, setOn] = useState<number[]>(cols);
  return (
    <Modal title={s('Remove duplicates', 'حذف ردیف‌های تکراری')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onApply(on, hasHeader)} okDisabled={!on.length} okId="sx-dedupe-ok" />}>
      <label className="sx-check"><input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> {s('My data has headers', 'ردیف اول عنوان است')}</label>
      <div className="sx-fn-list">
        {cols.map((c) => (
          <label key={c} className="sx-check">
            <input type="checkbox" checked={on.includes(c)} onChange={(e) => setOn((o) => (e.target.checked ? [...o, c] : o.filter((x) => x !== c)))} /> {columnLabel(sh, wb, si, c, hasHeader ? rect.r1 : null)}
          </label>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ custom views

export function ViewsDialog({ sh, onSave, onShow, onDelete, onClose }: { sh: Sheet; onSave: (name: string) => void; onShow: (id: string) => void; onDelete: (id: string) => void; onClose: () => void }) {
  const s = useSx();
  const [name, setName] = useState('');
  const views = sh.views ?? [];
  const sameName = views.some((v) => v.name.toLowerCase() === name.trim().toLowerCase());
  return (
    <Modal title={s('Custom views', 'نماهای سفارشی')} onClose={onClose} narrow footer={<button className="btn" data-testid="sx-views-close" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="muted">{s('A view remembers the hidden rows and columns, the filter, the frozen panes and the grid / formula switches of this sheet. It never changes cell contents.', 'نما، ردیف و ستون‌های پنهان، فیلتر، ثابت‌سازی و کلیدهای خطوط شبکه / فرمول‌های همین برگه را به خاطر می‌سپارد. محتوای سلول‌ها را هرگز تغییر نمی‌دهد.')}</p>
      <div className="sx-fn-list" data-testid="sx-views-list">
        {!views.length && <div className="muted">{s('No saved views yet.', 'هنوز نمایی ذخیره نشده است.')}</div>}
        {views.map((v) => (
          <div key={v.id} className="row" style={{ gap: 6, alignItems: 'center' }}>
            <span style={{ flex: 1 }}>{v.name}</span>
            <button className="btn sm" data-testid="sx-view-show" onClick={() => onShow(v.id)}>{s('Show', 'نمایش')}</button>
            <button className="btn sm" data-testid="sx-view-del" onClick={() => onDelete(v.id)}>{s('Delete', 'حذف')}</button>
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 6, marginTop: 10 }}>
        <input className="input" data-testid="sx-view-name" style={{ flex: 1 }} value={name} placeholder={s('Name of the current view', 'نام نمای فعلی')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) { onSave(name); setName(''); } }} />
        <button className="btn primary" data-testid="sx-view-save" disabled={!name.trim()} onClick={() => { onSave(name); setName(''); }}>{sameName ? s('Replace', 'جایگزین') : s('Save', 'ذخیره')}</button>
      </div>
    </Modal>
  );
}

// --------------------------------------------------------- quick analysis

export type QuickPick = { group: 'fmt' | 'chart' | 'total' | 'table' | 'spark'; id: string };

/** Excel's Quick Analysis: the usual one-click choices for the selected cells, grouped on tabs. Each choice uses an existing feature. */
export function QuickAnalysisDialog({ onPick, onClose }: { onPick: (p: QuickPick) => void; onClose: () => void }) {
  const s = useSx();
  const tabs: { id: QuickPick['group']; label: string; items: [string, string][] }[] = [
    { id: 'fmt', label: s('Formatting', 'قالب‌بندی'), items: [['bar', s('Data bars', 'نوار داده')], ['scale', s('Colour scale', 'طیف رنگ')], ['icons', s('Icon set', 'نماد')], ['gt', s('Greater than average', 'بیشتر از میانگین')], ['top', s('Top 10', '۱۰ برتر')], ['dup', s('Duplicate values', 'مقدارهای تکراری')]] },
    { id: 'chart', label: s('Charts', 'نمودارها'), items: [['column', s('Column', 'ستونی')], ['line', s('Line', 'خطی')], ['bar', s('Bar', 'میله‌ای')], ['pie', s('Pie', 'دایره‌ای')], ['area', s('Area', 'ناحیه‌ای')], ['scatter', s('Scatter', 'پراکنش')]] },
    { id: 'total', label: s('Totals', 'جمع‌ها'), items: [['SUM', s('Sum', 'جمع')], ['AVERAGE', s('Average', 'میانگین')], ['COUNT', s('Count', 'تعداد')], ['MAX', s('Max', 'بیشینه')], ['MIN', s('Min', 'کمینه')]] },
    { id: 'table', label: s('Tables', 'جدول‌ها'), items: [['table', s('Table', 'جدول')]] },
    { id: 'spark', label: s('Sparklines', 'نمودارک‌ها'), items: [['line', s('Line', 'خطی')], ['column', s('Column', 'ستونی')]] },
  ];
  const [tab, setTab] = useState<QuickPick['group']>('fmt');
  const cur = tabs.find((t) => t.id === tab)!;
  return (
    <Modal title={s('Quick analysis', 'تحلیل سریع')} onClose={onClose} narrow footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginBottom: 8 }} role="tablist">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={tab === t.id} className={`btn sm${tab === t.id ? ' primary' : ''}`} data-testid={`sx-qa-tab-${t.id}`} onClick={() => setTab(t.id)}>{t.label}</button>)}
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        {cur.items.map(([id, label]) => <button key={id} className="btn" data-testid={`sx-qa-${cur.id}-${id}`} onClick={() => onPick({ group: cur.id, id })}>{label}</button>)}
      </div>
      <p className="muted" style={{ marginTop: 10 }}>{s('Applies to the selected cells (a single cell selects its whole block of data). Ctrl+Q opens this window.', 'روی خانه‌های انتخاب‌شده اعمال می‌شود (با یک خانه، کل بلوک داده انتخاب می‌شود). Ctrl+Q این پنجره را باز می‌کند.')}</p>
    </Modal>
  );
}

// -------------------------------------------------------------- web CSV

export function WebCsvDialog({ online, onTurnOn, onImport, onClose }: { online: boolean; onTurnOn: () => void; onImport: (url: string) => Promise<string | null>; onClose: () => void }) {
  const s = useSx();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true);
    setErr('');
    const e = await onImport(url);
    setBusy(false);
    if (e) setErr(e);
  };
  return (
    <Modal title={s('Import from a web address', 'ورود از نشانی وب')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={go} okDisabled={!online || busy || !url.trim()} okId="sx-webcsv-ok" okLabel={busy ? s('Loading…', 'در حال دریافت…') : s('Import', 'وارد کن')} />}>
      <p className="muted">{s('Downloads a CSV table from a web address into a new sheet. For Google Sheets use File ▸ Share ▸ Publish to the web ▸ CSV and paste that link (a normal link works only if the file is shared with “anyone with the link” and your browser allows it).', 'جدول CSV را از یک نشانی وب در یک برگهٔ تازه می‌آورد. برای Google Sheets از «File ▸ Share ▸ Publish to the web ▸ CSV» پیوند بگیرید و اینجا بگذارید (پیوند معمولی فقط وقتی کار می‌کند که فایل برای «هر کسی که پیوند را دارد» باز باشد و مرورگر اجازه بدهد).')}</p>
      {!online && (
        <div className="sx-fn-list" data-testid="sx-webcsv-off">
          <div>{s('Internet functions are off, so nothing is downloaded.', 'توابع اینترنتی خاموش است، پس چیزی دریافت نمی‌شود.')}</div>
          <button className="btn sm" data-testid="sx-webcsv-on" onClick={onTurnOn}>{s('Turn on Internet functions', 'روشن کردن توابع اینترنتی')}</button>
        </div>
      )}
      <input className="input" data-testid="sx-webcsv-url" dir="ltr" style={{ width: '100%', marginTop: 8 }} value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && online && url.trim() && !busy) void go(); }} />
      {err && <div className="err" data-testid="sx-webcsv-err" style={{ marginTop: 6 }}>{err}</div>}
    </Modal>
  );
}

// ------------------------------------------------------- text to columns

export function SplitDialog({ onApply, onClose }: { onApply: (d: string | RegExp) => void; onClose: () => void }) {
  const s = useSx();
  const [kind, setKind] = useState('comma');
  const [other, setOther] = useState('');
  const delim = (): string | RegExp | null => (kind === 'comma' ? ',' : kind === 'semi' ? ';' : kind === 'tab' ? '\t' : kind === 'space' ? /\s+/ : other || null);
  return (
    <Modal title={s('Text to columns', 'متن به ستون')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => { const d = delim(); if (d) onApply(d); }} okDisabled={!delim()} okId="sx-split-ok" />}>
      <p className="muted">{s('Splits the text of the first selected column into the columns to its right.', 'متن ستون اول انتخاب را به ستون‌های سمت بعد تقسیم می‌کند.')}</p>
      {[['comma', s('Comma ( , )', 'ویرگول ( , )')], ['semi', s('Semicolon ( ; )', 'نقطه‌ویرگول ( ; )')], ['tab', s('Tab', 'تب')], ['space', s('Space', 'فاصله')], ['other', s('Other', 'دیگر')]].map(([k, l]) => (
        <label key={k} className="sx-check"><input type="radio" name="sx-split" checked={kind === k} onChange={() => setKind(k)} /> {l}{k === 'other' && kind === 'other' && <input className="input sm" value={other} onChange={(e) => setOther(e.target.value)} style={{ width: 80, marginInlineStart: 8 }} />}</label>
      ))}
    </Modal>
  );
}

// ---------------------------------------------------------------- tables

export function OpenTableDialog({ tables, onOpen, onClose }: { tables: Table[]; onOpen: (t: Table) => void; onClose: () => void }) {
  const s = useSx();
  return (
    <Modal title={s('Open a table', 'باز کردن جدول')} onClose={onClose} narrow footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      {!tables.length && <p className="muted">{s('There are no tables yet. Import data on the Data page first.', 'هنوز جدولی نیست. ابتدا در صفحهٔ داده، داده وارد کنید.')}</p>}
      <div className="sx-fn-list">
        {tables.map((t) => (
          <button key={t.name} type="button" className="sx-fn-item" data-testid={`sx-open-${t.name}`} onClick={() => onOpen(t)}>
            <b>{t.name}</b> <span className="muted">· {t.rows.length.toLocaleString()} × {t.columns.length}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function SaveTableDialog({ defaultName, existing, onSave, onClose }: { defaultName: string; existing: string[]; onSave: (name: string) => void; onClose: () => void }) {
  const s = useSx();
  const [name, setName] = useState(defaultName.replace(/[^\p{L}\p{N}_]+/gu, '_'));
  const clash = existing.some((e) => e.toLowerCase() === name.toLowerCase());
  return (
    <Modal title={s('Save to table', 'ذخیره در جدول')} onClose={onClose} narrow footer={<Foot onClose={onClose} onOk={() => onSave(name)} okDisabled={!name.trim()} okLabel={clash ? s('Replace table', 'جایگزین کردن جدول') : s('Save', 'ذخیره')} okId="sx-savetable-ok" />}>
      <p className="muted">{s('The first row becomes the column names. Formulas are saved as their calculated values, so dashboards and queries can use them.', 'ردیف اول نام ستون‌ها می‌شود. فرمول‌ها به صورت مقدار محاسبه‌شده ذخیره می‌شوند تا داشبورد و کوئری‌ها بتوانند از آن‌ها استفاده کنند.')}</p>
      <div className="sx-dlg-row">
        <span className="sx-dlg-lab">{s('Table name', 'نام جدول')}</span>
        <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} data-testid="sx-savetable-name" />
      </div>
      {clash && <p className="sx-warn">{s('A table with this name exists and will be replaced.', 'جدولی با این نام هست و جایگزین می‌شود.')}</p>}
    </Modal>
  );
}

// ----------------------------------------------------------- filter panel

export function FilterPanel({ x, y, values, hidden, linked, linkOk, colors, colorSel, onApply, onSort, onClose }: { x: number; y: number; values: { value: string; count: number }[]; hidden: string[]; linked: string; linkOk: (ref: string) => boolean; colors: { by: 'bg' | 'fg'; color: string; count: number }[]; colorSel: string; onApply: (hidden: string[], linked: string, color: string) => void; onSort: (asc: boolean) => void; onClose: () => void }) {
  const s = useSx();
  const [off, setOff] = useState<Set<string>>(new Set(hidden));
  const [q, setQ] = useState('');
  const [link, setLink] = useState(linked);
  const [col, setCol] = useState(colorSel);
  const ref = useRef<HTMLDivElement>(null);
  const shown = q ? values.filter((v) => v.value.toLowerCase().includes(q.toLowerCase())) : values;
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onClose();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [onClose]);
  const allOn = shown.every((v) => !off.has(v.value));
  const left = Math.max(6, Math.min(window.innerWidth - 250, x));
  const top = Math.max(6, Math.min(window.innerHeight - 380, y));
  return (
    <div ref={ref} className="sx-pop sx-filterpanel" style={{ left, top, width: 240 }} data-testid="sx-filter-panel">
      <button className="sx-mi" onClick={() => { onClose(); onSort(true); }}><span className="sx-ml">{s('Sort A → Z', 'مرتب‌سازی صعودی')}</span></button>
      <button className="sx-mi" onClick={() => { onClose(); onSort(false); }}><span className="sx-ml">{s('Sort Z → A', 'مرتب‌سازی نزولی')}</span></button>
      <hr />
      <label className="sx-fl-link">
        <span className="muted">{s('Filter by the content of a cell or range (any match)', 'فیلتر بر اساس محتوای یک سلول یا محدوده (هرکدام)')}</span>
        <input className="input sm" dir="ltr" placeholder="Sheet2!A1  |  Sheet2!A1:A5" value={link} onChange={(e) => setLink(e.target.value)} data-testid="sx-filter-link" aria-invalid={link.trim() !== '' && !linkOk(link)} />
        {link.trim() !== '' && !linkOk(link) && <span className="muted" role="alert">{s('Not a valid cell', 'سلول معتبر نیست')}</span>}
      </label>
      {colors.length > 1 && (
        <>
          <hr />
          <label className="sx-fl-link">
            <span className="muted">{s('Filter by colour', 'فیلتر بر اساس رنگ')}</span>
            <select className="input sm" value={col} onChange={(e) => setCol(e.target.value)} data-testid="sx-filter-color">
              <option value="">{s('(all colours)', '(همهٔ رنگ‌ها)')}</option>
              {colors.map((c) => <option key={c.by + c.color} value={`${c.by}:${c.color}`}>{c.by === 'bg' ? s('Cell', 'خانه') : s('Font', 'قلم')} · {c.color === '' ? s('(no colour)', '(بدون رنگ)') : c.color} · {c.count}</option>)}
            </select>
          </label>
        </>
      )}
      <hr />
      <input className="input sm" placeholder={s('Search…', 'جست‌وجو…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="sx-check sx-fl-row">
        <input type="checkbox" checked={allOn} onChange={(e) => setOff((o) => { const n = new Set(o); shown.forEach((v) => (e.target.checked ? n.delete(v.value) : n.add(v.value))); return n; })} /> {s('(Select all)', '(انتخاب همه)')}
      </label>
      <div className="sx-fl-list">
        {shown.map((v) => (
          <label key={v.value} className="sx-check sx-fl-row">
            <input type="checkbox" checked={!off.has(v.value)} onChange={(e) => setOff((o) => { const n = new Set(o); if (e.target.checked) n.delete(v.value); else n.add(v.value); return n; })} />
            <span dir="auto" className="sx-fl-val">{v.value === '' ? s('(Blanks)', '(خالی)') : v.value}</span>
            <span className="muted">{v.count}</span>
          </label>
        ))}
      </div>
      <div className="sx-float-actions">
        <button className="btn sm" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
        <button className="btn sm primary" data-testid="sx-filter-ok" disabled={link.trim() !== '' && !linkOk(link)} onClick={() => { onApply(Array.from(off), link.trim(), col); onClose(); }}>{s('OK', 'تأیید')}</button>
      </div>
    </div>
  );
}


// --------------------------------------------------------------- shortcuts

const KEYS: [string, string, string, string][] = [
  ['Move / extend selection', 'حرکت / گسترش انتخاب', 'Arrows / Shift+Arrows', 'کلیدهای جهت‌دار / با Shift'],
  ['Jump to the edge of data', 'پرش به لبهٔ داده', 'Ctrl+Arrows', 'Ctrl + جهت‌دار'],
  ['Select all / column / row', 'انتخاب همه / ستون / ردیف', 'Ctrl+A / Ctrl+Space / Shift+Space', 'Ctrl+A / Ctrl+Space / Shift+Space'],
  ['Edit cell / formula point mode', 'ویرایش سلول', 'F2 / Enter or just type', 'F2 / شروع تایپ'],
  ['New line in a cell', 'خط جدید در سلول', 'Alt+Enter', 'Alt+Enter'],
  ['Open the drop-down list of a cell', 'باز کردن فهرست کشویی سلول', 'Alt+↓', 'Alt+↓'],
  ['Cycle $ in a reference (editing)', 'تغییر $ در ارجاع (هنگام ویرایش)', 'F4', 'F4'],
  ['Undo / Redo', 'واگرد / ازنو', 'Ctrl+Z / Ctrl+Y', 'Ctrl+Z / Ctrl+Y'],
  ['Fill down / right', 'پر کردن پایین / راست', 'Ctrl+D / Ctrl+R', 'Ctrl+D / Ctrl+R'],
  ['Flash Fill', 'پر کردن فلش', 'Ctrl+E', 'Ctrl+E'],
  ['Bold / italic / underline', 'پررنگ / مورب / زیرخط', 'Ctrl+B / I / U', 'Ctrl+B / I / U'],
  ['Find / replace', 'جستجو / جایگزینی', 'Ctrl+F / Ctrl+H', 'Ctrl+F / Ctrl+H'],
  ['Go to cell (name box)', 'رفتن به سلول', 'F5 or Ctrl+G', 'F5 یا Ctrl+G'],
  ['AutoSum', 'جمع خودکار', 'Alt+=', 'Alt+='],
  ['Today / time', 'امروز / ساعت', 'Ctrl+; / Ctrl+Shift+;', 'Ctrl+; / Ctrl+Shift+;'],
  ['Insert / delete rows or columns', 'درج / حذف ردیف یا ستون', 'Ctrl+Shift++ / Ctrl+-', 'Ctrl+Shift++ / Ctrl+-'],
  ['Next / previous sheet', 'برگهٔ بعد / قبل', 'Alt+PageDown / Alt+PageUp', 'Alt+PageDown / Alt+PageUp'],
  ['New sheet', 'برگهٔ جدید', 'Shift+F11 or Alt+Shift+N', 'Shift+F11 یا Alt+Shift+N'],
  ['Stretch the selection to the start of the row / sheet / data', 'کشیدن انتخاب تا ابتدای ردیف / برگه / داده', 'Shift+Home / Ctrl+Shift+Home / Ctrl+Shift+End', 'Shift+Home / Ctrl+Shift+Home / Ctrl+Shift+End'],
  ['AutoComplete text from the same column', 'تکمیل خودکار متن از همان ستون', 'Type the first letters, Enter keeps it', 'چند حرف اول را بنویسید، Enter می‌پذیرد'],
  ['Walk inside a selected block while typing', 'گردش داخل بلوک انتخاب‌شده هنگام تایپ', 'Enter / Tab (Shift = back)', 'Enter / Tab (با Shift برعکس)'],
  ['Number formats: number, time, date, currency, percent, scientific, general', 'قالب عدد: عدد، ساعت، تاریخ، پول، درصد، علمی، عمومی', 'Ctrl+Shift+1 … 6, Ctrl+Shift+`', 'Ctrl+Shift+1 … 6، Ctrl+Shift+`'],
  ['Move cells (formulas follow); Ctrl copies', 'جابه‌جایی سلول‌ها (فرمول‌ها دنبال می‌روند)؛ با Ctrl کپی', 'Drag the border of the selection', 'کشیدن حاشیهٔ انتخاب'],
  ['Zoom', 'بزرگ‌نمایی', 'Ctrl + mouse wheel', 'Ctrl + چرخ ماوس'],
  ['Hide / show the selected rows (Ctrl+9 / Ctrl+Shift+9) or columns (Ctrl+0 / Ctrl+Shift+0)', 'پنهان / نمایش ردیف‌های انتخابی (Ctrl+9 / Ctrl+Shift+9) یا ستون‌ها (Ctrl+0 / Ctrl+Shift+0)', 'Alt+Shift+9 / Alt+Shift+0 hide anywhere', 'Alt+Shift+9 / Alt+Shift+0 در همه‌جا پنهان می‌کند'],
  ['Toggle filter', 'فیلتر', 'Ctrl+Shift+L', 'Ctrl+Shift+L'],
  ['Print', 'چاپ', 'Ctrl+P', 'Ctrl+P'],
  ['Save project', 'ذخیرهٔ پروژه', 'Ctrl+S', 'Ctrl+S'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  return (
    <Modal title={s('Keyboard shortcuts', 'میان‌برهای صفحه‌کلید')} onClose={onClose} wide footer={<button className="btn primary" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('The browser keeps some keys for itself (Ctrl+N, Ctrl+T, Ctrl+W, Ctrl+1…9, Ctrl+PageUp/Down in most browsers), so those have alternatives here that always work.', 'مرورگر بعضی کلیدها را برای خودش نگه می‌دارد (Ctrl+N، Ctrl+T، Ctrl+W، Ctrl+1…9 و در بیشتر مرورگرها Ctrl+PageUp/Down)؛ برای آن‌ها جایگزین‌هایی گذاشته‌ایم که همیشه کار می‌کنند.')}</p>
      <p className="hint">{s('Shortcuts work with any keyboard layout (for example Persian): they follow the physical key, so Ctrl+Z is still the Z key.', 'میان‌برها با هر چیدمان کیبورد (از جمله فارسی) کار می‌کنند: به کلید فیزیکی وابسته‌اند، پس Ctrl+Z همیشه همان کلید Z است.')}</p>
      <table className="sx-keys" data-testid="sx-keys">
        <tbody>
          {KEYS.map((k) => (
            <tr key={k[0]}>
              <td>{s(k[0], k[1])}</td>
              <td dir="ltr"><kbd>{s(k[2], k[3])}</kbd></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}

// ------------------------------------------------ function arguments (like Excel's fx box)

/** Receives references picked on the grid (clicks / drags, also on other tabs) for the box that has the focus. */
export interface RefSink {
  set(ref: string, fresh: boolean): void;
}

/** Floating, draggable panel without a backdrop: the sheet stays clickable behind it. */
function FloatingPanel({ title, onClose, footer, children, collapsed, onCollapse }: { title: string; onClose: () => void; footer: ReactNode; children: ReactNode; collapsed: boolean; onCollapse: () => void }) {
  const s = useSx();
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const down = (e: RPointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const r = box.current!.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent) => {
    if (!drag.current || !box.current) return;
    const w = box.current.offsetWidth;
    const h = box.current.offsetHeight;
    setPos({
      x: Math.max(-w + 80, Math.min(window.innerWidth - 80, e.clientX - drag.current.dx)),
      y: Math.max(0, Math.min(window.innerHeight - 40, e.clientY - drag.current.dy)),
    });
    void h;
  };
  const up = () => { drag.current = null; };
  return (
    <div
      ref={box}
      className="sx-float-panel"
      role="dialog"
      aria-label={title}
      data-testid="sx-args-panel"
      style={pos ? { left: pos.x, top: pos.y, right: 'auto' } : undefined}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="sx-fp-head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onDoubleClick={onCollapse} title={s('Drag to move', 'برای جابه‌جایی بکشید')}>
        <b>{title}</b>
        <span className="grow" />
        <button type="button" className="btn ghost icon-only sm" data-testid="sx-args-collapse" aria-label={collapsed ? s('Expand', 'باز کردن') : s('Collapse', 'جمع کردن')} onClick={onCollapse}>{collapsed ? '▾' : '▴'}</button>
        <button type="button" className="btn ghost icon-only sm" aria-label={s('Close', 'بستن')} onClick={onClose}>✕</button>
      </div>
      {!collapsed && <div className="sx-fp-body">{children}</div>}
      {!collapsed && <div className="sx-fp-foot">{footer}</div>}
    </div>
  );
}

/** One text box per parameter, the value of each next to it, the result at the bottom. Click/drag cells (any tab) to fill the focused box. */
export function FunctionArgsDialog({ name, initial, preview, registerSink, onOk, onClose, onBack, extraDoc }: {
  name: string;
  initial: string[];
  /** evaluates an expression (without "=") in the context of the cell being edited; returns display text */
  preview: (expr: string) => string;
  registerSink: (sink: RefSink | null) => void;
  onOk: (formula: string) => void;
  onClose: () => void;
  onBack?: () => void;
  /** documentation of a custom function (macro) */
  extraDoc?: FnDoc;
}) {
  const s = useSx();
  const doc = useMemo(() => extraDoc ?? docOf(name), [name, extraDoc]);
  const params = useMemo(() => paramsOf(name, doc), [name, doc]);
  const last = params[params.length - 1];
  const [args, setArgs] = useState<string[]>(() => {
    const n = Math.max(params.length, initial.length);
    return Array.from({ length: n }, (_, i) => initial[i] ?? '');
  });
  const [collapsed, setCollapsed] = useState(false);
  const [focusIdx, setFocusIdx] = useState(0);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const caret = useRef<{ idx: number; start: number; end: number; token: [number, number] | null }>({ idx: 0, start: 0, end: 0, token: null });
  const argsRef = useRef(args);
  argsRef.current = args;

  const remember = (i: number) => {
    const el = inputs.current[i];
    if (!el) return;
    caret.current = { idx: i, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length, token: caret.current.idx === i ? caret.current.token : null };
  };
  useEffect(() => {
    registerSink({
      set: (ref, fresh) => {
        const c = caret.current;
        const i = Math.min(c.idx, argsRef.current.length - 1);
        const text = argsRef.current[i] ?? '';
        let a: number;
        let b: number;
        if (!fresh && c.token) [a, b] = c.token;
        else if (c.start !== c.end) [a, b] = [c.start, c.end];
        else if (text === '' || /[=(,;+\-*/^&<>:]$/.test(text.slice(0, c.start))) [a, b] = [c.start, c.start];
        else [a, b] = [0, text.length]; // box holds a finished value: replace it, like Excel
        const next = text.slice(0, a) + ref + text.slice(b);
        caret.current = { idx: i, start: a + ref.length, end: a + ref.length, token: [a, a + ref.length] };
        setArgs((arr) => arr.map((x, j) => (j === i ? next : x)));
        requestAnimationFrame(() => {
          const el = inputs.current[i];
          if (el) { el.focus(); el.setSelectionRange(a + ref.length, a + ref.length); }
        });
      },
    });
    return () => registerSink(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const descOf = (p?: { en?: string; fa?: string }) => (p && (p.en || p.fa) ? s(p.en ?? p.fa ?? '', p.fa ?? p.en ?? '') : undefined);
  const labelOf = (i: number): { text: string; optional: boolean; tip?: string } => {
    if (i < params.length) return { text: params[i].name, optional: params[i].optional, tip: descOf(params[i]) };
    const base = last.name.replace(/\d+$/, '');
    return { text: `${base}${i + 1}`, optional: true, tip: descOf(last) };
  };
  const canAdd = !!last?.variadic;
  const set = (i: number, v: string) => { caret.current.token = null; setArgs((a) => a.map((x, j) => (j === i ? v : x))); };
  const show = (arg: string): string => {
    if (arg.trim() === '') return '';
    const range = /^'?[^'!]*'?!?\$?[A-Za-z]{1,3}\$?\d+:\$?[A-Za-z]{1,3}\$?\d+$/.test(arg.trim()) || /^[^()"]*![^()"]*:/.test(arg.trim());
    const v = range ? '{' + preview(`TEXTJOIN(", ",FALSE,${arg})`) + '}' : preview(arg);
    return v.length > 48 ? v.slice(0, 47) + '…' : v;
  };
  const formula = buildCall(name, args);
  const result = useMemo(() => preview(formula.slice(1)), [formula]); // eslint-disable-line react-hooks/exhaustive-deps
  const curLabel = labelOf(focusIdx);
  return (
    <FloatingPanel
      title={s('Function Arguments', 'آرگومان‌های تابع')}
      onClose={onClose}
      collapsed={collapsed}
      onCollapse={() => setCollapsed((v) => !v)}
      footer={
        <>
          {onBack && <button className="btn" onClick={onBack}>{s('Change function', 'تغییر تابع')}</button>}
          <Foot onClose={onClose} onOk={() => onOk(formula)} okId="sx-args-ok" />
        </>
      }
    >
      <div className="sx-args" data-testid="sx-args">
        <div className="sx-args-fn" dir="ltr"><b>{name}</b>{doc?.sig ? <span className="muted"> — {doc.sig}</span> : null}</div>
        {doc && <div className="sx-args-desc">{s(doc.en, doc.fa)}</div>}
        {args.map((a, i) => {
          const L = labelOf(i);
          return (
            <div className="sx-args-row" key={i}>
              <label className={`sx-args-lab${L.optional ? '' : ' req'}`} dir="ltr" htmlFor={`sx-arg-${i}`} title={L.tip}>{L.text}</label>
              <input
                id={`sx-arg-${i}`}
                ref={(el: HTMLInputElement | null) => { inputs.current[i] = el; }}
                className="input"
                dir="ltr"
                autoFocus={i === 0}
                value={a}
                data-testid={`sx-arg-${i}`}
                onChange={(e) => { set(i, e.target.value); remember(i); }}
                onFocus={() => { setFocusIdx(i); remember(i); }}
                onSelect={() => remember(i)}
                onKeyUp={() => remember(i)}
                onClick={() => remember(i)}
                onBlur={() => remember(i)}
                onKeyDown={(e) => { if (e.key === 'Enter') onOk(formula); }}
                placeholder={L.optional ? s('optional', 'اختیاری') : ''}
              />
              <span className="sx-args-val" dir="ltr" data-testid={`sx-argv-${i}`}>{a.trim() !== '' ? '= ' + show(a) : ''}</span>
            </div>
          );
        })}
        {canAdd && <button type="button" className="btn sm" data-testid="sx-arg-add" onClick={() => setArgs((a) => [...a, ''])}>{s('+ Add argument', '+ افزودن آرگومان')}</button>}
        <div className="sx-args-help" data-testid="sx-args-help">
          <b dir="ltr">{curLabel.text}</b>
          {curLabel.tip ? <span>: {curLabel.tip}</span> : <span className="muted"> — {s('click cells on the sheet (any tab) to fill this box', 'برای پر کردن این کادر روی سلول‌های برگه (هر زبانه‌ای) کلیک یا درگ کنید')}</span>}
        </div>
        <div className="sx-args-result" dir="ltr" data-testid="sx-args-result">{s('Formula result', 'نتیجه‌ی فرمول')} = <b>{result}</b></div>
        <div className="sx-args-formula" dir="ltr"><code>{formula}</code></div>
      </div>
    </FloatingPanel>
  );
}
