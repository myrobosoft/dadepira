import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { Modal } from './ui';
import { CLEAN_OPS, FILTER_OPS, countMatches, parseTsv, profileColumn } from '../core/dataTools';
import type { CleanOp, ColFilter, FilterOp } from '../core/dataTools';
import type { Table } from '../core/types';
import { useFmt } from '../i18n';
import { useSx } from './sheet/sxText';
import { IMPUTE_METHODS, NUMERIC_ONLY, findOutliers, missingCount } from '../core/dataPrep';
import type { ImputeMethod, OutlierAction, OutlierMethod } from '../core/dataPrep';
import { SCALE_KINDS, loadCf, saveCf } from '../core/condFormat';
import type { DataCf, ScaleKind } from '../core/condFormat';
import { RulesEditor } from './RulesEditor';
import { findBudgetTables, linesOfMonth, budgetMonthsOf, nextMonth } from '../core/budgetActual';
import { findProjectTables, openTasks } from '../core/projectTasks';
import { findRiskTables, riskRows, statusOptions } from '../core/riskRegister';
import { currentState, findOkrTables, nextLabel, parseValue } from '../core/okr';
import { hasRecordWeight, monthRows, monthsOf, parseResult, parseWeight, suggestMonth } from '../core/planMonth';
import { hasMoney } from '../core/planMoney';
import { findPlanTables } from '../core/planItem';
import { DATE_PARTS, dateColumn, dateDiffColumn } from '../core/dateTools';
import type { DatePart } from '../core/dateTools';
import { loadRules, saveRules, validateTable } from '../core/validate';
import type { Rule, Violation } from '../core/validate';
import { findClusters } from '../core/fuzzy';
import type { Cluster } from '../core/fuzzy';
import { diffTables } from '../core/tableDiff';
import { refreshTable } from '../core/refresh';
import { draftToTableAsync } from '../core/importers';
import { filesToDrafts } from './projectIO';
import { deleteRecipe, describeStep, loadRecipes, recorder, saveRecipe } from '../core/recipe';
import type { Recipe, StepResult } from '../core/recipe';
import { TRANSFORMS } from '../core/transforms';
import type { TransformKind } from '../core/transforms';
import { pivot, transpose, unpivot } from '../core/reshape';
import type { Agg } from '../core/reshape';
import { addRiskAction, updateRisksAction, setTableCf, recordBudgetAction, updateTasksAction, addCheckinAction, recordResultsAction, setPlanSettingAction, addPlanItemAction, addDateColumnAction, applyClustersAction, snapshotTable, applyRecipeAction, setTableLink, commitRefresh, transformColumnAction, addReshaped, mergeColumnsAction, splitColumnAction, imputeColumnAction, treatOutliersAction, cleanColumnAction, deleteColumn, duplicateColumn, findReplace, moveColumn, pasteRows, removeDuplicateRows, renameColumn, toast } from '../store/actions';
import { askConfirm, closeConfirm } from '../store/actions';
import { getState } from '../store/store';

const OP_NAMES: Record<FilterOp, [string, string]> = {
  contains: ['contains', 'شامل'], notContains: ['does not contain', 'شامل نباشد'], eq: ['equals', 'برابر'], neq: ['not equal', 'نابرابر'],
  gt: ['greater than', 'بزرگ‌تر از'], gte: ['at least', 'حداقل'], lt: ['less than', 'کوچک‌تر از'], lte: ['at most', 'حداکثر'],
  startsWith: ['starts with', 'شروع با'], endsWith: ['ends with', 'پایان با'], empty: ['is empty', 'خالی است'], notEmpty: ['is not empty', 'خالی نیست'],
};
const CLEAN_NAMES: Record<CleanOp, [string, string]> = {
  trim: ['Trim spaces', 'حذف فاصله‌های اطراف'], collapse: ['Collapse repeated spaces', 'یکی کردن فاصله‌های پشت‌سرهم'], upper: ['UPPERCASE', 'حروف بزرگ'], lower: ['lowercase', 'حروف کوچک'],
  title: ['Title Case', 'حرف اول بزرگ'], digitsEn: ['Persian digits → 0-9', 'ارقام فارسی ← 0-9'], digitsFa: ['Digits → ۰-۹', 'ارقام ← ۰-۹'], fillDown: ['Fill empty cells down', 'پر کردن خالی‌ها از بالا'], nullToEmpty: ['', ''],
};

/** ⋮ menu of a column header. */
export function ColumnMenu({ table, col, onSort, onProfile, onFilter }: { table: Table; col: number; onSort: (dir: 1 | -1) => void; onProfile: () => void; onFilter: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  const [prep, setPrep] = useState(false);
  const [colop, setColop] = useState<'split' | 'merge' | 'transform' | 'date' | 'fuzzy' | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const c = table.columns[col];
  const run = (fn: () => void) => { setOpen(false); fn(); };
  return (
    <div className="colmenu" ref={ref}>
      <button className="btn ghost icon-only sm" data-testid={`colmenu-${col}`} aria-haspopup="menu" aria-expanded={open} aria-label={s('Column menu', 'منوی ستون')} onClick={(e) => { if (!open) { const r = e.currentTarget.getBoundingClientRect(); const rtl = document.documentElement.dir === 'rtl'; setPos({ position: 'fixed', top: Math.min(r.bottom + 4, window.innerHeight - 160), ...(rtl ? { left: Math.max(8, Math.min(r.left, window.innerWidth - 230)), right: 'auto' } : { right: Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - 230)), left: 'auto' }), maxHeight: Math.max(160, window.innerHeight - Math.min(r.bottom + 4, window.innerHeight - 160) - 12) }); } setOpen((v) => !v); }}>⋮</button>
      {open && (
        <div className="colmenu-pop" role="menu" data-testid="colmenu-pop" style={pos}>
          <button role="menuitem" onClick={() => run(() => onSort(1))}>{s('Sort A → Z', 'مرتب‌سازی صعودی')}</button>
          <button role="menuitem" onClick={() => run(() => onSort(-1))}>{s('Sort Z → A', 'مرتب‌سازی نزولی')}</button>
          <button role="menuitem" data-testid="cm-filter" onClick={() => run(onFilter)}>{s('Filter…', 'فیلتر…')}</button>
          <button role="menuitem" data-testid="cm-profile" onClick={() => run(onProfile)}>{s('Column profile', 'پروفایل ستون')}</button>
          <hr />
          <button role="menuitem" data-testid="cm-rename" onClick={() => run(() => setRename(c.name))}>{s('Rename…', 'تغییر نام…')}</button>
          <button role="menuitem" disabled={col === 0} onClick={() => run(() => moveColumn(table.name, col, col - 1))}>{s('Move left', 'انتقال به قبل')}</button>
          <button role="menuitem" disabled={col === table.columns.length - 1} onClick={() => run(() => moveColumn(table.name, col, col + 1))}>{s('Move right', 'انتقال به بعد')}</button>
          <button role="menuitem" onClick={() => run(() => duplicateColumn(table.name, col))}>{s('Duplicate column', 'کپی ستون')}</button>
          <hr />
          <div className="colmenu-h">{s('Clean', 'پاک‌سازی')}</div>
          {CLEAN_OPS.map((op) => (
            <button key={op} role="menuitem" data-testid={`clean-${op}`} onClick={() => run(() => {
              const n = cleanColumnAction(table.name, col, op);
              toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('cells changed', 'سلول تغییر کرد')}` : s('Nothing to change.', 'چیزی برای تغییر نبود.'));
            })}>{s(...CLEAN_NAMES[op])}</button>
          ))}
          <button role="menuitem" data-testid="cm-split" onClick={() => run(() => setColop('split'))}>{s('Split column…', 'شکستن ستون…')}</button>
          <button role="menuitem" data-testid="cm-merge" disabled={table.columns.length < 2} onClick={() => run(() => setColop('merge'))}>{s('Merge columns…', 'ادغام ستون‌ها…')}</button>
          <button role="menuitem" data-testid="cm-transform" disabled={c.type !== 'integer' && c.type !== 'real'} onClick={() => run(() => setColop('transform'))}>{s('Transform (z-score, log, bins…)…', 'تبدیل (z، لگاریتم، دسته‌بندی…)…')}</button>
          <button role="menuitem" data-testid="cm-date" disabled={c.type !== 'date' && c.type !== 'jdate'} onClick={() => run(() => setColop('date'))}>{s('Date tools…', 'ابزار تاریخ…')}</button>
          <button role="menuitem" data-testid="cm-fuzzy" disabled={c.type !== 'text'} onClick={() => run(() => setColop('fuzzy'))}>{s('Find similar spellings…', 'یافتن نوشته‌های مشابه…')}</button>
          <button role="menuitem" data-testid="cm-prep" onClick={() => run(() => setPrep(true))}>{s('Missing values & outliers…', 'مقدار گمشده و پرت…')}</button>
          <hr />
          <button role="menuitem" className="danger" disabled={table.columns.length <= 1} data-testid="cm-delete" onClick={() => run(() => askConfirm({
            title: s('Delete column', 'حذف ستون'), message: s(`Delete column "${c.name}" and all its values?`, `ستون «${c.name}» و همهٔ مقدارهایش حذف شود؟`),
            confirmLabel: s('Delete', 'حذف'), danger: true, onConfirm: () => { closeConfirm(); deleteColumn(table.name, col); },
          }))}>{s('Delete column', 'حذف ستون')}</button>
        </div>
      )}
      {colop === 'split' && <SplitDialog table={table} col={col} onClose={() => setColop(null)} />}
      {colop === 'transform' && <TransformDialog table={table} col={col} onClose={() => setColop(null)} />}
      {colop === 'date' && <DateDialog table={table} col={col} onClose={() => setColop(null)} />}
      {colop === 'fuzzy' && <FuzzyDialog table={table} col={col} onClose={() => setColop(null)} />}
      {colop === 'merge' && <MergeDialog table={table} col={col} onClose={() => setColop(null)} />}
      {prep && <PrepDialog table={table} col={col} onClose={() => setPrep(false)} />}
      {rename !== null && (
        <Modal title={s('Rename column', 'تغییر نام ستون')} onClose={() => setRename(null)} footer={<><button className="btn" onClick={() => setRename(null)}>{s('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="rename-ok" onClick={() => { if (renameColumn(table.name, col, rename)) setRename(null); else toast('error', s('Empty or already used name.', 'نام خالی یا تکراری است.')); }}>{s('Rename', 'تغییر نام')}</button></>}>
          <div className="sx-fc-body">
            <input className="input" autoFocus dir="auto" data-testid="rename-input" value={rename} onChange={(e) => setRename(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (document.querySelector('[data-testid=rename-ok]') as HTMLElement | null)?.click(); }} />
            <p className="hint">{s('Relations follow the new name. Saved queries that mention the old name must be edited by hand.', 'رابطه‌ها نام جدید را دنبال می‌کنند. کوئری‌های ذخیره‌شده‌ای که نام قدیمی را دارند باید دستی اصلاح شوند.')}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Filter chips and the editor for a new filter. */
export function FilterBar({ table, filters, onChange, adding, setAdding }: { table: Table; filters: ColFilter[]; onChange: (f: ColFilter[]) => void; adding: number | null; setAdding: (c: number | null) => void }) {
  const s = useSx();
  const [op, setOp] = useState<FilterOp>('contains');
  const [value, setValue] = useState('');
  const [col, setCol] = useState(0);
  useEffect(() => { if (adding !== null) { setCol(adding); setValue(''); } }, [adding]);
  if (!filters.length && adding === null) return null;
  const needsValue = op !== 'empty' && op !== 'notEmpty';
  return (
    <div className="filterbar" data-testid="filterbar">
      {filters.map((f, i) => (
        <span key={i} className="chip" data-testid="filter-chip">
          <b dir="auto">{table.columns[f.col]?.name}</b> {s(...OP_NAMES[f.op])} {f.op !== 'empty' && f.op !== 'notEmpty' && <i dir="auto">{f.value}</i>}
          <button aria-label={s('Remove filter', 'حذف فیلتر')} onClick={() => onChange(filters.filter((_, j) => j !== i))}>×</button>
        </span>
      ))}
      {adding !== null && (
        <span className="filter-new">
          <select className="select sm" aria-label={s('Column', 'ستون')} value={col} onChange={(e) => setCol(Number(e.target.value))}>{table.columns.map((c, i) => <option key={i} value={i}>{c.name}</option>)}</select>
          <select className="select sm" data-testid="filter-op" aria-label={s('Condition', 'شرط')} value={op} onChange={(e) => setOp(e.target.value as FilterOp)}>{FILTER_OPS.map((o) => <option key={o} value={o}>{s(...OP_NAMES[o])}</option>)}</select>
          {needsValue && <input className="input sm" data-testid="filter-value" autoFocus dir="auto" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') (document.querySelector('[data-testid=filter-add]') as HTMLElement | null)?.click(); }} />}
          <button className="btn sm primary" data-testid="filter-add" onClick={() => { onChange([...filters, { col, op, value }]); setAdding(null); }}>{s('Apply', 'اعمال')}</button>
          <button className="btn sm" onClick={() => setAdding(null)}>{s('Cancel', 'انصراف')}</button>
        </span>
      )}
      {filters.length > 1 && <button className="btn ghost sm" onClick={() => onChange([])}>{s('Clear all', 'پاک کردن همه')}</button>}
    </div>
  );
}

/** Statistics of one column. */
export function ProfileDrawer({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const p = useMemo(() => profileColumn(table, col), [table, col]);
  const c = table.columns[col];
  if (!c) return null;
  const maxBin = Math.max(1, ...(p.bins?.map((b) => b.n) ?? [1]));
  const maxTop = Math.max(1, ...p.top.map((t) => t.n));
  const num = (v?: number | string) => (typeof v === 'number' ? fmt(Math.round(v * 1000) / 1000) : v ?? '—');
  const Row = ({ k, v }: { k: string; v: string }) => <div className="prof-row"><span>{k}</span><b dir="auto">{v}</b></div>;
  return (
    <aside className="profile" data-testid="profile" aria-label={s('Column profile', 'پروفایل ستون')}>
      <div className="profile-head"><b dir="auto">{c.name}</b><span className="muted">{c.type}</span><span className="spacer" /><button className="btn ghost icon-only sm" aria-label={s('Close', 'بستن')} onClick={onClose}>×</button></div>
      <Row k={s('Rows', 'سطرها')} v={fmt(p.count)} />
      <Row k={s('Empty', 'خالی')} v={`${fmt(p.nulls)} (${Math.round((p.nulls / Math.max(1, p.count)) * 100)}%)`} />
      <Row k={s('Distinct values', 'مقدارهای متمایز')} v={fmt(p.distinct) + (p.unique ? ` — ${s('all unique', 'همه یکتا')}` : '')} />
      <Row k={s('Min', 'کمینه')} v={String(num(p.min))} />
      <Row k={s('Max', 'بیشینه')} v={String(num(p.max))} />
      {p.mean !== undefined && <><Row k={s('Mean', 'میانگین')} v={String(num(p.mean))} /><Row k={s('Median', 'میانه')} v={String(num(p.median))} /><Row k={s('Sum', 'جمع')} v={String(num(p.sum))} /></>}
      {p.maxLen !== undefined && <Row k={s('Length', 'طول')} v={`${p.minLen}–${p.maxLen}`} />}
      {p.untrimmed > 0 && <p className="hint warn">{s(`${p.untrimmed} values have spaces around them (use Clean ▸ Trim).`, `${p.untrimmed} مقدار فاصلهٔ اضافه در اطراف دارند (پاک‌سازی ← حذف فاصله).`)}</p>}
      {p.bins && (
        <div className="hist" aria-hidden>
          {p.bins.map((b, i) => <div key={i} className="hist-bar" style={{ height: `${(b.n / maxBin) * 100}%` }} title={`${num(b.from)}–${num(b.to)}: ${b.n}`} />)}
        </div>
      )}
      <div className="label" style={{ marginTop: 10 }}>{s('Most frequent', 'پرتکرارترین‌ها')}</div>
      {p.top.map((t) => (
        <div key={t.value} className="topval"><span className="truncate" dir="auto">{t.value}</span><div className="bar"><i style={{ width: `${(t.n / maxTop) * 100}%` }} /></div><b>{fmt(t.n)}</b></div>
      ))}
    </aside>
  );
}

export function FindReplaceDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [find, setFind] = useState('');
  const [rep, setRep] = useState('');
  const [col, setCol] = useState(-1);
  const [matchCase, setMatchCase] = useState(false);
  const [whole, setWhole] = useState(false);
  const opts = { find, replace: rep, col: col < 0 ? undefined : col, matchCase, whole };
  const n = find ? countMatches(table, { ...opts, replace: find + '\u0000' }) : 0;
  return (
    <Modal title={s('Find & replace', 'جستجو و جایگزینی')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>
      <button className="btn primary" data-testid="fr-go" disabled={!find} onClick={() => { const k = findReplace(table.name, opts); toast(k ? 'success' : 'info', k ? `${fmt(k)} ${s('cells replaced', 'سلول جایگزین شد')}` : s('No matches.', 'موردی پیدا نشد.'), k ? 9000 : 3600, k > 0); if (k) onClose(); }}>{s('Replace all', 'جایگزینی همه')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <input className="input" autoFocus dir="auto" data-testid="fr-find" placeholder={s('Find', 'جستجو')} value={find} onChange={(e) => setFind(e.target.value)} />
        <input className="input" dir="auto" data-testid="fr-rep" placeholder={s('Replace with', 'جایگزین با')} value={rep} onChange={(e) => setRep(e.target.value)} />
        <select className="select" aria-label={s('Column', 'ستون')} value={col} onChange={(e) => setCol(Number(e.target.value))}><option value={-1}>{s('All columns', 'همهٔ ستون‌ها')}</option>{table.columns.map((c, i) => <option key={i} value={i}>{c.name}</option>)}</select>
        <label className="check"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />{s('Match case', 'حساس به حروف')}</label>
        <label className="check"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />{s('Whole cell', 'کل سلول')}</label>
        {find && <p className="hint" data-testid="fr-count">{fmt(n)} {s('matching cells', 'سلول منطبق')}</p>}
      </div>
    </Modal>
  );
}

export function PasteDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [text, setText] = useState('');
  const [skipHeader, setSkipHeader] = useState(false);
  const grid = useMemo(() => { const g = parseTsv(text); return skipHeader ? g.slice(1) : g; }, [text, skipHeader]);
  return (
    <Modal title={s('Paste rows', 'چسباندن سطرها')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
      <button className="btn primary" data-testid="paste-ok" disabled={!grid.length} onClick={() => { const r = pasteRows(table.name, grid); toast('success', `${fmt(r.added)} ${s('rows added', 'سطر اضافه شد')}${r.bad ? ` — ${fmt(r.bad)} ${s('cells did not fit their column type', 'سلول با نوع ستون سازگار نبود')}` : ''}`, 6000); onClose(); }}>{s('Add rows', 'افزودن سطرها')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <p className="hint">{s(`Copy cells from Excel or Sheets and paste here. Columns are matched by position: ${table.columns.map((c) => c.name).join(', ')}.`, `سلول‌ها را از اکسل یا شیت کپی و اینجا بچسبانید. ستون‌ها به ترتیب جای‌گذاری می‌شوند: ${table.columns.map((c) => c.name).join('، ')}.`)}</p>
        <textarea className="input" rows={8} dir="auto" data-testid="paste-text" value={text} onChange={(e) => setText(e.target.value)} style={{ fontFamily: 'monospace' }} />
        <label className="check"><input type="checkbox" checked={skipHeader} onChange={(e) => setSkipHeader(e.target.checked)} />{s('First row is a header (skip it)', 'سطر اول عنوان است (نادیده بگیر)')}</label>
        <p className="hint">{fmt(grid.length)} {s('rows detected', 'سطر شناسایی شد')}</p>
      </div>
    </Modal>
  );
}

export function dedupeAction(table: Table, s: (en: string, fa: string) => string, fmt: (n: number) => string): void {
  askConfirm({
    title: s('Remove duplicate rows', 'حذف سطرهای تکراری'),
    message: s('Rows that are identical in every column are removed; the first of each stays.', 'سطرهایی که در همهٔ ستون‌ها یکسانند حذف می‌شوند و اولی می‌ماند.'),
    confirmLabel: s('Remove', 'حذف'), danger: true,
    onConfirm: () => { closeConfirm(); const n = removeDuplicateRows(table.name); toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('duplicate rows removed', 'سطر تکراری حذف شد')}` : s('No duplicates.', 'تکراری وجود نداشت.'), n ? 9000 : 3600, n > 0); },
  });
}

const IMP_NAMES: Record<ImputeMethod, [string, string]> = {
  mean: ['Mean', 'میانگین'], median: ['Median', 'میانه'], mode: ['Most frequent', 'پرتکرارترین'], constant: ['Constant value', 'مقدار ثابت'],
  previous: ['Previous value', 'مقدار قبلی'], next: ['Next value', 'مقدار بعدی'], linear: ['Linear interpolation', 'درون‌یابی خطی'],
};
const OUT_ACT: Record<OutlierAction, [string, string]> = { empty: ['Make empty', 'خالی کردن'], clip: ['Clip to limit', 'برش به حد مجاز'], remove: ['Remove rows', 'حذف ردیف‌ها'] };

/** Fill empty cells and detect / treat outliers of one column. */
export function PrepDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const c = table.columns[col];
  const numeric = c.type === 'integer' || c.type === 'real';
  const [method, setMethod] = useState<ImputeMethod>(numeric ? 'median' : 'mode');
  const [constant, setConstant] = useState('');
  const [om, setOm] = useState<OutlierMethod>('iqr');
  const [k, setK] = useState(1.5);
  const [act, setAct] = useState<OutlierAction>('empty');
  const miss = missingCount(table, col);
  const out = useMemo(() => (numeric ? findOutliers(table, col, om, k) : null), [table, col, om, k, numeric]);
  const doImpute = () => {
    const cv = c.type === 'integer' || c.type === 'real' ? (constant.trim() === '' ? null : Number(constant)) : constant;
    const r = imputeColumnAction(table.name, col, method, cv);
    if ('error' in r) toast('error', r.error === 'not_numeric' ? s('This method needs a numeric column.', 'این روش ستون عددی می‌خواهد.') : r.error === 'no_constant' ? s('Enter a value.', 'یک مقدار وارد کنید.') : s('Not enough values to fill from.', 'مقدار کافی برای پر کردن نیست.'));
    else toast(r.changed ? 'success' : 'info', r.changed ? `${fmt(r.changed)} ${s('cells filled', 'سلول پر شد')}` : s('Nothing to fill.', 'چیزی برای پر کردن نبود.'));
  };
  const doOut = () => { const n = treatOutliersAction(table.name, col, om, k, act); toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('outliers handled', 'مقدار پرت اصلاح شد')}` : s('No outliers.', 'مقدار پرتی نبود.')); if (n) onClose(); };
  return (
    <Modal title={`${s('Missing values & outliers', 'مقدار گمشده و پرت')} — ${c.name}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <b>{s('Missing values', 'مقدارهای گمشده')}</b>
        <p className="hint" data-testid="prep-miss">{fmt(miss)} {s('empty cells', 'سلول خالی')}</p>
        <select className="select" data-testid="prep-method" aria-label={s('Fill method', 'روش پر کردن')} value={method} onChange={(e) => setMethod(e.target.value as ImputeMethod)}>
          {IMPUTE_METHODS.map((m) => <option key={m} value={m} disabled={!numeric && NUMERIC_ONLY.includes(m)}>{s(...IMP_NAMES[m])}</option>)}
        </select>
        {method === 'constant' && <input className="input" dir="auto" data-testid="prep-const" aria-label={s('Value', 'مقدار')} value={constant} onChange={(e) => setConstant(e.target.value)} />}
        <button className="btn primary" data-testid="prep-fill" disabled={!miss} onClick={doImpute}>{s('Fill empty cells', 'پر کردن خالی‌ها')}</button>
        <hr />
        <b>{s('Outliers', 'مقدارهای پرت')}</b>
        {!numeric ? <p className="hint">{s('Only for numeric columns.', 'فقط برای ستون عددی.')}</p> : <>
          <div className="row" style={{ gap: 8 }}>
            <select className="select" data-testid="prep-om" aria-label={s('Detection rule', 'قاعدهٔ تشخیص')} value={om} onChange={(e) => { const v = e.target.value as OutlierMethod; setOm(v); setK(v === 'iqr' ? 1.5 : 3); }}>
              <option value="iqr">{s('IQR rule (k × IQR)', 'قاعدهٔ IQR (k × IQR)')}</option><option value="z">{s('Z-score (|z| > k)', 'امتیاز z (|z| > k)')}</option>
            </select>
            <input className="input" type="number" step="0.1" min="0.1" style={{ width: 80 }} data-testid="prep-k" aria-label="k" value={k} onChange={(e) => setK(Number(e.target.value) || 1.5)} />
          </div>
          <p className="hint" data-testid="prep-out">{out ? `${fmt(out.indices.length)} ${s('outliers outside', 'مقدار پرت خارج از')} [${fmt(Math.round(out.low * 1000) / 1000)}, ${fmt(Math.round(out.high * 1000) / 1000)}]` : s('At least 4 numbers are needed.', 'دست‌کم ۴ عدد لازم است.')}</p>
          <select className="select" data-testid="prep-act" aria-label={s('Action', 'کار')} value={act} onChange={(e) => setAct(e.target.value as OutlierAction)}>{(Object.keys(OUT_ACT) as OutlierAction[]).map((a) => <option key={a} value={a}>{s(...OUT_ACT[a])}</option>)}</select>
          <button className="btn primary" data-testid="prep-apply" disabled={!out || !out.indices.length} onClick={doOut}>{s('Apply', 'اعمال')}</button>
        </>}
      </div>
    </Modal>
  );
}

const COLERR = (s: ReturnType<typeof useSx>, e: string) => e === 'no_separator' ? s('Enter a separator.', 'جداکننده را وارد کنید.') : e === 'bad_regex' ? s('Invalid pattern.', 'الگو نامعتبر است.') : e === 'nothing' ? s('The separator was not found in any cell.', 'جداکننده در هیچ سلولی پیدا نشد.')
  : e === 'few_columns' ? s('Choose at least two columns.', 'دست‌کم دو ستون انتخاب کنید.') : e === 'bad_name' ? s('Empty or already used name.', 'نام خالی یا تکراری است.') : s('Not possible.', 'ممکن نشد.');

export function SplitDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [mode, setMode] = useState<'text' | 'regex'>('text');
  const [sep, setSep] = useState(',');
  const [max, setMax] = useState('');
  const [keep, setKeep] = useState(true);
  const go = () => {
    const r = splitColumnAction(table.name, col, { mode, sep, maxParts: Number(max) || undefined, keepOriginal: keep });
    if ('error' in r) toast('error', COLERR(s, r.error)); else { toast('success', `${fmt(r.parts)} ${s('new columns', 'ستون جدید')}`); onClose(); }
  };
  return (
    <Modal title={`${s('Split column', 'شکستن ستون')} — ${table.columns[col].name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="split-go" onClick={go}>{s('Split', 'بشکن')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <select className="select" data-testid="split-mode" aria-label={s('Separator type', 'نوع جداکننده')} value={mode} onChange={(e) => setMode(e.target.value as 'text' | 'regex')}><option value="text">{s('Text', 'متن')}</option><option value="regex">{s('Pattern (regular expression)', 'الگو (عبارت منظم)')}</option></select>
        <input className="input" dir="ltr" data-testid="split-sep" aria-label={s('Separator', 'جداکننده')} value={sep} onChange={(e) => setSep(e.target.value)} />
        <input className="input" type="number" min="2" data-testid="split-max" placeholder={s('Max parts (optional)', 'حداکثر تعداد بخش (اختیاری)')} value={max} onChange={(e) => setMax(e.target.value)} />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />{s('Keep the original column', 'ستون اصلی بماند')}</label>
        <p className="hint">{s('Parts are trimmed; new columns get types from their values.', 'بخش‌ها از فاصله‌های اطراف پاک می‌شوند و نوع ستون‌های جدید از مقدارها تشخیص داده می‌شود.')}</p>
      </div>
    </Modal>
  );
}

export function MergeDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const [sel, setSel] = useState<number[]>([col]);
  const [sep, setSep] = useState(' ');
  const [name, setName] = useState(`${table.columns[col].name}_merged`);
  const [keep, setKeep] = useState(true);
  const toggle = (i: number) => setSel((v) => (v.includes(i) ? v.filter((x) => x !== i) : [...v, i]));
  const go = () => {
    const r = mergeColumnsAction(table.name, { cols: sel, sep, name, keepOriginals: keep });
    if ('error' in r) toast('error', COLERR(s, r.error)); else { toast('success', s('Columns merged.', 'ستون‌ها ادغام شدند.'), 9000, true); onClose(); }
  };
  return (
    <Modal title={s('Merge columns', 'ادغام ستون‌ها')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="merge-go" onClick={go}>{s('Merge', 'ادغام')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="hint">{s('Columns (joined in the order you tick them)', 'ستون‌ها (به ترتیب تیک زدن به هم می‌چسبند)')}</legend>
          {table.columns.map((c, i) => <label key={i} className="check"><input type="checkbox" data-testid={`merge-col-${i}`} checked={sel.includes(i)} onChange={() => toggle(i)} /><span dir="auto">{c.name}</span></label>)}
        </fieldset>
        <input className="input" dir="auto" data-testid="merge-sep" aria-label={s('Separator', 'جداکننده')} value={sep} onChange={(e) => setSep(e.target.value)} />
        <input className="input" dir="auto" data-testid="merge-name" aria-label={s('New column name', 'نام ستون جدید')} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />{s('Keep the original columns', 'ستون‌های اصلی بمانند')}</label>
      </div>
    </Modal>
  );
}

/** Wide → long, long → wide, transpose. Always makes a new table. */
export function ReshapeDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [kind, setKind] = useState<'unpivot' | 'pivot' | 'transpose'>('unpivot');
  const n = table.columns.length;
  const [ids, setIds] = useState<number[]>(n > 1 ? [0] : []);
  const [vals, setVals] = useState<number[]>(table.columns.map((_, i) => i).filter((i) => i > 0));
  const [vn, setVn] = useState('variable');
  const [wn, setWn] = useState('value');
  const [drop, setDrop] = useState(true);
  const [pi, setPi] = useState(0), [pc, setPc] = useState(Math.min(1, n - 1)), [pv, setPv] = useState(Math.min(2, n - 1));
  const [agg, setAgg] = useState<Agg>('first');
  const [hdr, setHdr] = useState(true);
  const tog = (set: (f: (v: number[]) => number[]) => void, i: number) => set((v) => (v.includes(i) ? v.filter((x) => x !== i) : [...v, i]));
  const ERR: Record<string, [string, string]> = { no_values: ['Choose at least one value column.', 'دست‌کم یک ستون مقدار انتخاب کنید.'], bad_names: ['Names must be filled and different from the id columns.', 'نام‌ها باید پر و متفاوت از ستون‌های شناسه باشند.'], few_rows: ['The table has no rows.', 'جدول ردیفی ندارد.'], bad_cols: ['Choose three different columns.', 'سه ستون متفاوت انتخاب کنید.'] };
  const go = () => {
    const r = kind === 'unpivot' ? unpivot(table, ids.filter((i) => !vals.includes(i)), vals, vn, wn, drop) : kind === 'pivot' ? pivot(table, pi, pc, pv, agg) : transpose(table, hdr);
    if ('error' in r) { toast('error', s(...ERR[r.error])); return; }
    const name = addReshaped(r.table);
    toast('success', `${s('New table', 'جدول جدید')}: ${name} (${fmt(r.table.rows.length)} ${s('rows', 'ردیف')})`);
    onClose();
  };
  const sel = (v: number, set: (x: number) => void, tid: string, label: string) => <label className="col" style={{ gap: 2 }}>{label}<select className="select" data-testid={tid} value={v} onChange={(e) => set(Number(e.target.value))}>{table.columns.map((c, i) => <option key={i} value={i}>{c.name}</option>)}</select></label>;
  const checks = (v: number[], set: (f: (v: number[]) => number[]) => void, tid: string) => <div className="col">{table.columns.map((c, i) => <label key={i} className="check"><input type="checkbox" data-testid={`${tid}-${i}`} checked={v.includes(i)} onChange={() => tog(set, i)} /><span dir="auto">{c.name}</span></label>)}</div>;
  return (
    <Modal title={s('Reshape table', 'تغییر شکل جدول')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="reshape-go" onClick={go}>{s('Create new table', 'ساخت جدول جدید')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <select className="select" data-testid="reshape-kind" aria-label={s('Operation', 'عملیات')} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="unpivot">{s('Wide → long (unpivot)', 'عریض ← بلند (unpivot)')}</option><option value="pivot">{s('Long → wide (pivot)', 'بلند ← عریض (pivot)')}</option><option value="transpose">{s('Transpose (rows ⇄ columns)', 'ترانهاده (سطر ⇄ ستون)')}</option>
        </select>
        {kind === 'unpivot' && <>
          <b>{s('Keep as identifiers', 'ستون‌های شناسه')}</b>{checks(ids, setIds, 'rs-id')}
          <b>{s('Stack these columns', 'ستون‌هایی که زیر هم می‌روند')}</b>{checks(vals, setVals, 'rs-val')}
          <input className="input" dir="auto" data-testid="rs-vn" aria-label={s('Name column', 'نام ستون برچسب')} value={vn} onChange={(e) => setVn(e.target.value)} />
          <input className="input" dir="auto" data-testid="rs-wn" aria-label={s('Value column name', 'نام ستون مقدار')} value={wn} onChange={(e) => setWn(e.target.value)} />
          <label className="check"><input type="checkbox" checked={drop} onChange={(e) => setDrop(e.target.checked)} />{s('Skip empty values', 'مقدارهای خالی نیایند')}</label>
        </>}
        {kind === 'pivot' && <>
          {sel(pi, setPi, 'rs-pi', s('Row key', 'کلید ردیف'))}{sel(pc, setPc, 'rs-pc', s('Becomes columns', 'تبدیل به ستون'))}{sel(pv, setPv, 'rs-pv', s('Values', 'مقدار'))}
          <select className="select" data-testid="rs-agg" aria-label={s('If several values', 'اگر چند مقدار بود')} value={agg} onChange={(e) => setAgg(e.target.value as Agg)}>
            <option value="first">{s('First value', 'اولین مقدار')}</option><option value="sum">{s('Sum', 'جمع')}</option><option value="mean">{s('Mean', 'میانگین')}</option><option value="count">{s('Count', 'تعداد')}</option>
          </select>
        </>}
        {kind === 'transpose' && <label className="check"><input type="checkbox" checked={hdr} onChange={(e) => setHdr(e.target.checked)} />{s('First column holds the new column names', 'ستون اول نام ستون‌های جدید است')}</label>}
        <p className="hint">{s('The original table stays as it is.', 'جدول اصلی دست‌نخورده می‌ماند.')}</p>
      </div>
    </Modal>
  );
}

const TR_NAMES: Record<TransformKind, [string, string]> = {
  zscore: ['Z-score (standardize)', 'امتیاز z (استانداردسازی)'], minmax: ['Min-max (0 to 1)', 'مین‌مکس (۰ تا ۱)'], log: ['Natural log', 'لگاریتم طبیعی'], log10: ['Log base 10', 'لگاریتم در پایهٔ ۱۰'],
  sqrt: ['Square root', 'ریشهٔ دوم'], boxcox: ['Box-Cox (λ by maximum likelihood)', 'باکس-کاکس (λ با درست‌نمایی بیشینه)'], rank: ['Rank (ties averaged)', 'رتبه (مساوی‌ها میانگین)'],
  binWidth: ['Bins of equal width', 'دسته‌های هم‌عرض'], binQuantile: ['Bins of equal count (quantiles)', 'دسته‌های هم‌تعداد (چندک)'],
};
export function TransformDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const [kind, setKind] = useState<TransformKind>('zscore');
  const [bins, setBins] = useState(5);
  const ERR: Record<string, [string, string]> = { not_numeric: ['Numeric columns only.', 'فقط ستون عددی.'], few_values: ['Not enough numbers.', 'عدد کافی نیست.'], not_positive: ['All values must be greater than 0.', 'همهٔ مقدارها باید بزرگ‌تر از صفر باشند.'], negative: ['Negative values cannot be square-rooted.', 'مقدار منفی ریشهٔ دوم ندارد.'], constant: ['All values are equal.', 'همهٔ مقدارها برابرند.'], bad_bins: ['Bins must be a whole number from 2 to 100.', 'تعداد دسته عدد صحیح ۲ تا ۱۰۰ باشد.'], name_used: ['A column with the new name already exists.', 'ستونی با نام جدید از قبل هست.'] };
  const go = () => {
    const r = transformColumnAction(table.name, col, kind, bins);
    if ('error' in r) toast('error', s(...(ERR[r.error] ?? ['Not possible.', 'ممکن نشد.']))); else { toast('success', r.note ? `${s('New column added', 'ستون جدید اضافه شد')} — ${r.note}` : s('New column added.', 'ستون جدید اضافه شد.')); onClose(); }
  };
  return (
    <Modal title={`${s('Transform', 'تبدیل')} — ${table.columns[col].name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="tr-go" onClick={go}>{s('Add new column', 'افزودن ستون جدید')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <select className="select" data-testid="tr-kind" aria-label={s('Transform', 'تبدیل')} value={kind} onChange={(e) => setKind(e.target.value as TransformKind)}>{TRANSFORMS.map((k) => <option key={k} value={k}>{s(...TR_NAMES[k])}</option>)}</select>
        {(kind === 'binWidth' || kind === 'binQuantile') && <input className="input" type="number" min="2" max="100" data-testid="tr-bins" aria-label={s('Number of bins', 'تعداد دسته')} value={bins} onChange={(e) => setBins(Number(e.target.value))} />}
        <p className="hint">{s('The original column stays; the result is a new column next to it.', 'ستون اصلی می‌ماند و نتیجه در یک ستون جدید کنار آن می‌آید.')}</p>
      </div>
    </Modal>
  );
}

/** Hook: the recording state (on/off and the steps so far). */
export function useRecorder() { return useSyncExternalStore(recorder.subscribe, recorder.get); }

/** Record cleaning steps once, replay them on any table with the same column names. */
export function RecipeDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const rec = useRecorder();
  const [saved, setSaved] = useState<Recipe[]>(() => loadRecipes());
  const [name, setName] = useState('');
  const [log, setLog] = useState<{ title: string; res: StepResult[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [rfNote, setRfNote] = useState('');
  const refresh = async (f: File) => {
    const drafts = await filesToDrafts([f]);
    if (!drafts.length) return;
    const d = drafts.find((x) => x.name.toLowerCase() === table.name.toLowerCase()) ?? drafts[0];
    const fresh = await draftToTableAsync(d, table.name);
    const r = refreshTable(table, fresh, f.name, getState().tables.filter((x) => x.name !== table.name));
    commitRefresh(table.name, r.table);
    const bad = r.results.filter((x) => !x.ok).length;
    setLog({ title: f.name, res: r.results });
    setRfNote([
      `${s('Rows', 'ردیف')}: ${fmt(r.rowsBefore)} → ${fmt(r.rowsAfter)}`,
      r.added.length ? `${s('New columns', 'ستون‌های جدید')}: ${r.added.join('، ')}` : '',
      r.missing.length ? `${s('Missing from the file', 'در فایل نیست')}: ${r.missing.join('، ')}` : '',
      r.unreadable ? `${fmt(r.unreadable)} ${s('cells could not be read as the old type and were emptied', 'سلول با نوع قبلی خوانده نشد و خالی شد')}` : '',
      r.violations ? `⚠ ${fmt(r.violations)} ${s("values break this table's rules (rows were kept; open Design… to see them)", 'مقدار قواعد این جدول را نقض می‌کند (ردیف‌ها نگه داشته شدند؛ برای دیدنشان «طراحی…» را باز کنید)')}` : '',
      bad ? `${fmt(bad)} ${s('steps skipped', 'مرحله رد شد')}` : '',
    ].filter(Boolean).join(' · '));
    toast('success', s('Table refreshed. One Undo reverts it.', 'جدول تازه شد. یک Undo آن را برمی‌گرداند.'));
  };
  const save = () => {
    const n = name.trim();
    if (!n || !rec.steps.length) return;
    setSaved(saveRecipe({ name: n, steps: rec.steps, created: Date.now() }));
    recorder.clear(); setName('');
    toast('success', s('Recipe saved.', 'دستورکار ذخیره شد.'));
  };
  const run = (title: string, steps: Recipe['steps']) => {
    const res = applyRecipeAction(table.name, steps);
    setLog({ title, res });
    const bad = res.filter((x) => !x.ok).length;
    toast(bad ? 'info' : 'success', bad ? `${fmt(res.length - bad)} ${s('steps applied,', 'مرحله اجرا شد،')} ${fmt(bad)} ${s('skipped', 'رد شد')}` : `${fmt(res.length)} ${s('steps applied', 'مرحله اجرا شد')}`);
  };
  const stepList = (steps: Recipe['steps'], removable = false) => <ol className="rc-steps">{steps.map((st, i) => <li key={i} dir="auto">{s(...describeStep(st))}{removable && <button className="btn ghost sm" aria-label={s('Remove step', 'حذف مرحله')} data-testid={`rc-del-${i}`} onClick={() => recorder.remove(i)}>×</button>}</li>)}</ol>;
  return (
    <Modal title={s('Cleaning recipes', 'دستورکار پاک‌سازی')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <p className="hint">{s('Press Record, do your cleaning in the column menus (clean, fill, outliers, split, merge, transform, remove duplicates), stop, save. Steps use column NAMES, so the recipe fits the next file with the same columns.', 'ضبط را بزنید، پاک‌سازی را با منوی ستون‌ها انجام دهید (پاک‌سازی، پر کردن، پرت، شکستن، ادغام، تبدیل، حذف تکراری)، متوقف و ذخیره کنید. مرحله‌ها با نام ستون ثبت می‌شوند و روی فایل بعدی با همان ستون‌ها کار می‌کنند.')}</p>
        <div className="row" style={{ gap: 8 }}>
          {rec.on ? <button className="btn" data-testid="rc-stop" onClick={() => recorder.stop()}>■ {s('Stop', 'توقف')}</button> : <button className="btn primary" data-testid="rc-start" onClick={() => recorder.start()}>● {s('Record', 'ضبط')}</button>}
          {rec.steps.length > 0 && <button className="btn" data-testid="rc-clear" onClick={() => recorder.clear()}>{s('Discard', 'دور انداختن')}</button>}
        </div>
        <p className="hint" data-testid="rc-state">{rec.on ? s('Recording…', 'در حال ضبط…') : s('Not recording', 'ضبط نمی‌شود')} — {fmt(rec.steps.length)} {s('steps', 'مرحله')}</p>
        {rec.steps.length > 0 && stepList(rec.steps, true)}
        {rec.steps.length > 0 && !rec.on && (
          <div className="row" style={{ gap: 8 }}>
            <input className="input" dir="auto" data-testid="rc-name" placeholder={s('Recipe name', 'نام دستورکار')} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn primary" data-testid="rc-save" disabled={!name.trim()} onClick={save}>{s('Save', 'ذخیره')}</button>
            <button className="btn" data-testid="rc-run-now" onClick={() => run(s('Recorded steps', 'مرحله‌های ضبط‌شده'), rec.steps)}>{s('Apply to this table', 'اجرا روی این جدول')}</button>
          </div>
        )}
        <hr />
        <b>{s('Re-runnable import', 'واردسازی قابل بازاجرا')}</b>
        <p className="hint">{s('Attach steps to this table, then, when a newer copy of the file arrives, press Refresh and pick it: the steps are replayed and your column types, design and key are kept.', 'مرحله‌ها را به این جدول وصل کن؛ وقتی نسخهٔ تازهٔ فایل رسید، «تازه‌سازی» را بزن و فایل را انتخاب کن: مرحله‌ها دوباره اجرا می‌شوند و نوع ستون‌ها، طراحی و کلید جدول می‌ماند.')}</p>
        <input ref={fileRef} type="file" hidden data-testid="rf-file" accept=".csv,.tsv,.txt,.json,.xlsx,.xlsm,.xls" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void refresh(f); }} />
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {rec.steps.length > 0 && !rec.on && <button className="btn" data-testid="rf-attach-rec" onClick={() => { setTableLink(table.name, rec.steps); toast('success', s('Steps attached to the table.', 'مرحله‌ها به جدول وصل شد.')); }}>{s('Attach recorded steps', 'وصل کردن مرحله‌های ضبط‌شده')}</button>}
          {saved.map((r) => <button key={r.name} className="btn sm" data-testid="rf-attach-saved" onClick={() => { setTableLink(table.name, r.steps); toast('success', s('Steps attached to the table.', 'مرحله‌ها به جدول وصل شد.')); }}>{s('Attach', 'وصل کردن')}: {r.name}</button>)}
          {table.link && <button className="btn primary" data-testid="rf-refresh" onClick={() => fileRef.current?.click()}>⟳ {s('Refresh from file…', 'تازه‌سازی از فایل…')}</button>}
          {table.link && <button className="btn sm" data-testid="rf-unlink" onClick={() => setTableLink(table.name, null)}>{s('Detach steps', 'جدا کردن مرحله‌ها')}</button>}
        </div>
        {table.link ? (
          <div data-testid="rf-state">
            <p className="hint" dir="auto">{fmt(table.link.steps.length)} {s('steps attached', 'مرحله وصل است')}{table.link.source ? ` — ${s('last file', 'آخرین فایل')}: ${table.link.source}` : ''}</p>
            {table.link.steps.length > 0 && stepList(table.link.steps)}
          </div>
        ) : <p className="hint" data-testid="rf-state">{s('No steps attached.', 'مرحله‌ای وصل نیست.')}</p>}
        {rfNote && <p className="hint" data-testid="rf-note" dir="auto">{rfNote}</p>}
        <hr />
        <b>{s('Saved recipes', 'دستورکارهای ذخیره‌شده')}</b>
        {!saved.length && <p className="hint">{s('None yet.', 'هنوز نیست.')}</p>}
        {saved.map((r) => (
          <div key={r.name} className="card" style={{ padding: 8 }} data-testid="rc-saved">
            <div className="row" style={{ gap: 8, justifyContent: 'space-between' }}>
              <b dir="auto">{r.name}</b>
              <span className="row" style={{ gap: 6 }}>
                <button className="btn sm primary" data-testid="rc-apply" onClick={() => run(r.name, r.steps)}>{s('Apply to', 'اجرا روی')} {table.name}</button>
                <button className="btn sm" data-testid="rc-delete" onClick={() => setSaved(deleteRecipe(r.name))}>{s('Delete', 'حذف')}</button>
              </span>
            </div>
            {stepList(r.steps)}
          </div>
        ))}
        {log && (
          <div data-testid="rc-log">
            <b dir="auto">{log.title}</b>
            <ul className="rc-steps">{log.res.map((x, i) => <li key={i} dir="auto">{x.ok ? '✓' : '✗'} {s(...describeStep(x.step))}{x.ok ? ` — ${fmt(x.changed)}` : ` — ${x.note ?? ''}`}</li>)}</ul>
            <p className="hint">{s('Outlier limits are recomputed from the new data. One Undo reverts the whole run.', 'حدهای پرت از دادهٔ جدید دوباره محاسبه می‌شوند. یک واگرد کل اجرا را برمی‌گرداند.')}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

const DP_NAMES: Record<DatePart, [string, string]> = {
  year: ['Year', 'سال میلادی'], month: ['Month (1-12)', 'ماه میلادی'], day: ['Day of month', 'روز ماه میلادی'], weekday: ['Weekday (Mon=1 … Sun=7)', 'روز هفته (دوشنبه=۱ … یکشنبه=۷)'],
  jyear: ['Jalali year', 'سال شمسی'], jmonth: ['Jalali month', 'ماه شمسی'], jday: ['Jalali day', 'روز ماه شمسی'], jweekday: ['Jalali weekday (Sat=1 … Fri=7)', 'روز هفتهٔ شمسی (شنبه=۱ … جمعه=۷)'],
  toJalali: ['Convert to Jalali date', 'تبدیل به تاریخ شمسی'], toGregorian: ['Convert to Gregorian date', 'تبدیل به تاریخ میلادی'],
};
export function DateDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const c = table.columns[col];
  const dateCols = table.columns.map((x, i) => ({ x, i })).filter((q) => (q.x.type === 'date' || q.x.type === 'jdate') && q.i !== col);
  const [mode, setMode] = useState<'part' | 'diff'>('part');
  const parts = DATE_PARTS.filter((p) => (p !== 'toJalali' || c.type === 'date') && (p !== 'toGregorian' || c.type === 'jdate'));
  const [part, setPart] = useState<DatePart>(parts[0]);
  const [other, setOther] = useState(dateCols[0]?.i ?? -1);
  const ERR: Record<string, [string, string]> = { not_date: ['Not a date column.', 'ستون تاریخ نیست.'], bad_pair: ['Choose a valid pair of date columns.', 'دو ستون تاریخ معتبر انتخاب کنید.'], name_used: ['A column with the new name already exists.', 'ستونی با نام جدید از قبل هست.'], no_dates: ['No valid dates found.', 'تاریخ معتبری پیدا نشد.'] };
  const go = () => {
    const r = mode === 'part' ? dateColumn(table, col, part) : dateDiffColumn(table, col, other);
    if ('error' in r) { toast('error', s(...ERR[r.error])); return; }
    const a = addDateColumnAction(table.name, col, r);
    if ('error' in a) toast('error', s(...(ERR[a.error] ?? ['Not possible.', 'ممکن نشد.']))); else { toast('success', s('New column added.', 'ستون جدید اضافه شد.')); onClose(); }
  };
  return (
    <Modal title={`${s('Date tools', 'ابزار تاریخ')} — ${c.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="dt-go" onClick={go}>{s('Add new column', 'افزودن ستون جدید')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <select className="select" data-testid="dt-mode" aria-label={s('Operation', 'عملیات')} value={mode} onChange={(e) => setMode(e.target.value as 'part' | 'diff')}><option value="part">{s('Part or calendar conversion', 'بخش تاریخ یا تبدیل تقویم')}</option><option value="diff" disabled={!dateCols.length}>{s('Days until another date column', 'روز تا یک ستون تاریخ دیگر')}</option></select>
        {mode === 'part' ? <select className="select" data-testid="dt-part" aria-label={s('Part', 'بخش')} value={part} onChange={(e) => setPart(e.target.value as DatePart)}>{parts.map((p) => <option key={p} value={p}>{s(...DP_NAMES[p])}</option>)}</select>
          : <select className="select" data-testid="dt-other" aria-label={s('Other column', 'ستون دیگر')} value={other} onChange={(e) => setOther(Number(e.target.value))}>{dateCols.map((q) => <option key={q.i} value={q.i}>{q.x.name}</option>)}</select>}
        <p className="hint">{mode === 'diff' ? s('Result = other column − this column, in whole days. Calendars may differ.', 'نتیجه = ستون دیگر − این ستون، به روز کامل. تقویم دو ستون می‌تواند متفاوت باشد.') : s('The result is a new column next to this one. Times of day are ignored.', 'نتیجه در ستون جدید کنار این ستون می‌آید. ساعت نادیده گرفته می‌شود.')}</p>
      </div>
    </Modal>
  );
}

export function FuzzyDialog({ table, col, onClose }: { table: Table; col: number; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [th, setTh] = useState(0.85);
  const found = useMemo(() => findClusters(table, col, th), [table, col, th]);
  const [canon, setCanon] = useState<Record<number, string>>({});
  const [off, setOff] = useState<Set<number>>(new Set());
  const use = (): Cluster[] => found.map((c, i) => ({ ...c, canonical: canon[i] ?? c.canonical })).filter((_, i) => !off.has(i));
  const go = () => { const n = applyClustersAction(table.name, col, use()); toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('cells unified', 'سلول یکسان شد')}` : s('Nothing to change.', 'چیزی برای تغییر نبود.'), n ? 9000 : 3600, n > 0); if (n) onClose(); };
  return (
    <Modal title={`${s('Similar spellings', 'نوشته‌های مشابه')} — ${table.columns[col].name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="fz-go" disabled={!use().length} onClick={go}>{s('Unify selected groups', 'یکسان‌سازی گروه‌های انتخابی')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <label className="col" style={{ gap: 2 }}>{s('Similarity threshold', 'آستانهٔ شباهت')}: {fmt(Math.round(th * 100))}%<input type="range" min="0.6" max="1" step="0.01" data-testid="fz-th" value={th} onChange={(e) => setTh(Number(e.target.value))} /></label>
        <p className="hint" data-testid="fz-count">{fmt(found.length)} {s('groups found', 'گروه پیدا شد')}</p>
        {found.map((c, i) => (
          <div key={i} className="card" style={{ padding: 8 }} data-testid="fz-group">
            <label className="check"><input type="checkbox" checked={!off.has(i)} onChange={() => setOff((o) => { const n = new Set(o); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />{s('Unify to', 'یکسان شود به')}
              <select className="select sm" value={canon[i] ?? c.canonical} onChange={(e) => setCanon((m) => ({ ...m, [i]: e.target.value }))}>{c.members.map((m) => <option key={m.value} value={m.value}>{m.value}</option>)}</select></label>
            <div className="hint" dir="auto">{c.members.map((m) => `${JSON.stringify(m.value)}×${fmt(m.count)}`).join('  ')}</div>
          </div>
        ))}
        <p className="hint">{s('Check the groups before applying: similar is not always the same (Ali / Alì are, Sana / Sara are not).', 'پیش از اعمال گروه‌ها را بررسی کنید: مشابه همیشه یکی نیست.')}</p>
      </div>
    </Modal>
  );
}

const RULE_NAMES: Record<Rule['k'], [string, string]> = { required: ['Required (not empty)', 'اجباری (خالی نباشد)'], range: ['Number range', 'بازهٔ عددی'], unique: ['Unique', 'یکتا'], oneOf: ['One of a list', 'یکی از فهرست'], pattern: ['Matches pattern', 'مطابق الگو'] };
export function ruleText(r: Rule): string {
  return r.k === 'range' ? `${r.col}: ${r.min ?? '−∞'} … ${r.max ?? '∞'}` : r.k === 'oneOf' ? `${r.col} ∈ {${r.values.join(', ')}}` : r.k === 'pattern' ? `${r.col} ~ /${r.regex}/` : `${r.col}: ${r.k}`;
}
/** Rules per table (kept in this browser). Checks never change the data. */
export function ValidateDialog({ table, onClose, onGoto }: { table: Table; onClose: () => void; onGoto?: (row: number, col: number) => void }) {
  const s = useSx();
  const fmt = useFmt();
  const [rules, setRules] = useState<Rule[]>(() => loadRules(table.name));
  const [col, setCol] = useState(table.columns[0].name);
  const [kind, setKind] = useState<Rule['k']>('required');
  const [a, setA] = useState(''), [b, setB] = useState('');
  const [res, setRes] = useState<{ v: Violation[]; skipped: number } | null>(null);
  const update = (r: Rule[]) => { setRules(r); saveRules(table.name, r); setRes(null); };
  const add = () => {
    const rule: Rule = kind === 'range' ? { k: 'range', col, min: a.trim() === '' ? undefined : Number(a), max: b.trim() === '' ? undefined : Number(b) }
      : kind === 'oneOf' ? { k: 'oneOf', col, values: a.split(/[,،\n]/).map((x) => x.trim()).filter(Boolean) } : kind === 'pattern' ? { k: 'pattern', col, regex: a } : { k: kind, col } as Rule;
    if (rule.k === 'range' && rule.min === undefined && rule.max === undefined) { toast('error', s('Enter a minimum or a maximum.', 'کمینه یا بیشینه را وارد کنید.')); return; }
    if (rule.k === 'range' && ((rule.min !== undefined && Number.isNaN(rule.min)) || (rule.max !== undefined && Number.isNaN(rule.max)))) { toast('error', s('Numbers only.', 'فقط عدد.')); return; }
    if (rule.k === 'oneOf' && !rule.values.length) { toast('error', s('Enter the allowed values, separated by commas.', 'مقدارهای مجاز را با ویرگول جدا کنید.')); return; }
    if (rule.k === 'pattern') { try { new RegExp(rule.regex); } catch { toast('error', s('Invalid pattern.', 'الگو نامعتبر است.')); return; } if (!rule.regex) return; }
    update([...rules, rule]); setA(''); setB('');
  };
  const run = () => { const r = validateTable(table, rules); setRes({ v: r.violations, skipped: r.skipped.length }); };
  return (
    <Modal title={`${s('Validation rules', 'قواعد اعتبارسنجی')} — ${table.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button><button className="btn primary" data-testid="vd-run" disabled={!rules.length} onClick={run}>{s('Check the table', 'بررسی جدول')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <select className="select" data-testid="vd-col" aria-label={s('Column', 'ستون')} value={col} onChange={(e) => setCol(e.target.value)}>{table.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select>
          <select className="select" data-testid="vd-kind" aria-label={s('Rule', 'قاعده')} value={kind} onChange={(e) => setKind(e.target.value as Rule['k'])}>{(Object.keys(RULE_NAMES) as Rule['k'][]).map((k) => <option key={k} value={k}>{s(...RULE_NAMES[k])}</option>)}</select>
          {kind === 'range' && <><input className="input" style={{ width: 80 }} data-testid="vd-a" placeholder={s('min', 'کمینه')} value={a} onChange={(e) => setA(e.target.value)} /><input className="input" style={{ width: 80 }} data-testid="vd-b" placeholder={s('max', 'بیشینه')} value={b} onChange={(e) => setB(e.target.value)} /></>}
          {(kind === 'oneOf' || kind === 'pattern') && <input className="input" dir="auto" data-testid="vd-a" placeholder={kind === 'oneOf' ? s('a, b, c', 'الف، ب، ج') : s('regular expression', 'عبارت منظم')} value={a} onChange={(e) => setA(e.target.value)} />}
          <button className="btn" data-testid="vd-add" onClick={add}>{s('Add rule', 'افزودن قاعده')}</button>
        </div>
        <ul className="rc-steps">{rules.map((r, i) => <li key={i} dir="auto">{ruleText(r)}<button className="btn ghost sm" aria-label={s('Remove rule', 'حذف قاعده')} onClick={() => update(rules.filter((_, k) => k !== i))}>×</button></li>)}</ul>
        {res && (
          <div data-testid="vd-result">
            <b data-testid="vd-count">{res.v.length ? `${fmt(res.v.length)} ${s('violations', 'مورد ناسازگار')}` : s('No violations.', 'ناسازگاری‌ای نیست.')}</b>
            {res.skipped > 0 && <span className="hint"> — {fmt(res.skipped)} {s('rules skipped (missing column or bad pattern)', 'قاعده رد شد (ستون نیست یا الگو نامعتبر)')}</span>}
            <ul className="rc-steps" style={{ maxHeight: 220, overflow: 'auto' }}>{res.v.slice(0, 200).map((v, i) => <li key={i} dir="auto"><button className="btn ghost sm" onClick={() => { onGoto?.(v.row, v.col); onClose(); }}>{s('row', 'ردیف')} {fmt(v.row + 1)}</button> {table.columns[v.col].name}: <i>{v.value === null ? '∅' : String(v.value)}</i> — {v.why}</li>)}</ul>
            {res.v.length > 200 && <p className="hint">{s('First 200 shown.', '۲۰۰ مورد اول نمایش داده شد.')}</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Snapshot a table, and compare the current table with a snapshot. */
export function VersionsDialog({ tables, table, onClose }: { tables: Table[]; table: Table; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const others = tables.filter((x) => x.name !== table.name);
  const [other, setOther] = useState(others[0]?.name ?? '');
  const [key, setKey] = useState(table.columns[0].name);
  const diff = useMemo(() => { const o = tables.find((x) => x.name === other); return o ? diffTables(o, table, key) : null; }, [tables, table, other, key]);
  return (
    <Modal title={`${s('Versions', 'نسخه‌ها')} — ${table.name}`} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <button className="btn" data-testid="ver-snap" onClick={() => { const n = snapshotTable(table.name); if (n) toast('success', `${s('Snapshot saved as', 'نسخه ذخیره شد با نام')} ${n}`); }}>{s('Save a snapshot of this table now', 'ذخیرهٔ یک نسخه از وضعیت فعلی جدول')}</button>
        <hr />
        <b>{s('Compare with another table', 'مقایسه با جدول دیگر')}</b>
        {!others.length ? <p className="hint">{s('Save a snapshot first, or import another table.', 'ابتدا یک نسخه ذخیره کنید یا جدول دیگری وارد کنید.')}</p> : <>
          <label className="col" style={{ gap: 2 }}>{s('Older table', 'جدول قدیمی‌تر')}<select className="select" data-testid="ver-other" value={other} onChange={(e) => setOther(e.target.value)}>{others.map((x) => <option key={x.name}>{x.name}</option>)}</select></label>
          <label className="col" style={{ gap: 2 }}>{s('Key column (unique per row)', 'ستون کلید (یکتا برای هر ردیف)')}<select className="select" data-testid="ver-key" value={key} onChange={(e) => setKey(e.target.value)}>{table.columns.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
          {diff && ('error' in diff ? <p className="hint" data-testid="ver-err">{diff.error === 'no_key' ? s('The key column is missing in one of the tables.', 'ستون کلید در یکی از جدول‌ها نیست.') : s('The key has repeated values; pick a column that is unique.', 'کلید مقدار تکراری دارد؛ ستون یکتا انتخاب کنید.')}</p> : (
            <div data-testid="ver-result">
              <ul className="rc-steps">
                <li>{s('Rows added', 'ردیف اضافه')}: <b data-testid="ver-added">{fmt(diff.added.length)}</b></li>
                <li>{s('Rows removed', 'ردیف حذف‌شده')}: <b data-testid="ver-removed">{fmt(diff.removed.length)}</b></li>
                <li>{s('Rows changed', 'ردیف تغییرکرده')}: <b data-testid="ver-changed">{fmt(diff.changed.length)}</b></li>
                <li>{s('Unchanged', 'بدون تغییر')}: {fmt(diff.unchanged)}</li>
                {diff.columnsAdded.length > 0 && <li dir="auto">{s('Columns added', 'ستون اضافه')}: {diff.columnsAdded.join(', ')}</li>}
                {diff.columnsRemoved.length > 0 && <li dir="auto">{s('Columns removed', 'ستون حذف‌شده')}: {diff.columnsRemoved.join(', ')}</li>}
              </ul>
              <ul className="rc-steps" style={{ maxHeight: 200, overflow: 'auto' }}>{diff.changed.slice(0, 100).map((c, i) => <li key={i} dir="auto"><b>{String(c.key)}</b>: {c.cells.map((x) => `${x.col} ${String(x.before ?? '∅')} → ${String(x.after ?? '∅')}`).join('; ')}</li>)}</ul>
            </div>
          ))}
        </>}
      </div>
    </Modal>
  );
}

/** Add an item to a plan-vs-actual project: its yearly target spread over twelve months. */
export function PlanItemDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const f = useMemo(() => findPlanTables(tables), [tables]);
  const [it, setIt] = useState(f.items[0]?.name ?? '');
  const [pl, setPl] = useState(f.plan[0]?.name ?? '');
  const [name, setName] = useState(''), [unit, setUnit] = useState(''), [weight, setWeight] = useState('1'), [budget, setBudget] = useState(''), [target, setTarget] = useState('');
  const [whole, setWhole] = useState(true);
  const [even, setEven] = useState(true);
  const [shares, setShares] = useState<string[]>(Array(12).fill('1'));
  const items = tables.find((x) => x.name === it);
  const units = useMemo(() => [...new Set((items?.rows ?? []).map((r) => String(r[1])).filter(Boolean))], [items]);
  const ERR: Record<string, [string, string]> = { no_name: ['Enter the item name.', 'نام قلم را وارد کنید.'], exists: ['An item with this name already exists.', 'قلمی با این نام هست.'], bad_target: ['The yearly target must be a number above 0.', 'هدف سالانه باید عددی بزرگ‌تر از صفر باشد.'], bad_budget: ['The budget must be a number, 0 or more.', 'بودجه باید عدد ۰ یا بیشتر باشد.'], bad_weight: ['The weight must be a number above 0.', 'وزن باید عددی بزرگ‌تر از صفر باشد.'], bad_season: ['Shares: twelve numbers, not all zero.', 'سهم ماه‌ها: ۱۲ عدد که همه صفر نباشند.'], bad_tables: ['Choose the items table and the plan table.', 'جدول اقلام و جدول برنامه را انتخاب کنید.'] };
  const go = () => {
    const r = addPlanItemAction(it, pl, { name, unit, weight: Number(weight), target: Number(target), season: even ? null : shares.map(Number), whole, budget: budget.trim() === '' ? null : Number(budget) });
    if ('error' in r) toast('error', s(...(ERR[r.error] ?? ['Not possible.', 'ممکن نشد.']))); else { toast('success', `${s('Item added with 12 months:', 'قلم با ۱۲ ماه اضافه شد:')} ${name.trim()}`); onClose(); }
  };
  if (!f.items.length || !f.plan.length) return (
    <Modal title={s('Add plan item', 'افزودن قلم برنامه')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No plan tables found. Open the “Plan vs actual” template first.', 'جدول برنامه پیدا نشد. ابتدا قالب «برنامه و عملکرد» را باز کنید.')}</p>
    </Modal>
  );
  return (
    <Modal title={s('Add plan item', 'افزودن قلم برنامه')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="pi-go" onClick={go}>{s('Add item', 'افزودن قلم')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <label className="col" style={{ gap: 2, flex: 1 }}>{s('Items table', 'جدول اقلام')}<select className="select" data-testid="pi-items" value={it} onChange={(e) => setIt(e.target.value)}>{f.items.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
          <label className="col" style={{ gap: 2, flex: 1 }}>{s('Plan table', 'جدول برنامه')}<select className="select" data-testid="pi-plan" value={pl} onChange={(e) => setPl(e.target.value)}>{f.plan.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
        </div>
        <input className="input" dir="auto" data-testid="pi-name" placeholder={s('Item name', 'نام قلم')} aria-label={s('Item name', 'نام قلم')} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row" style={{ gap: 8 }}>
          <input className="input" dir="auto" list="pi-units" data-testid="pi-unit" placeholder={s('Unit (count, amount, hours…)', 'واحد (تعداد، مبلغ، ساعت…)')} aria-label={s('Unit', 'واحد')} value={unit} onChange={(e) => setUnit(e.target.value)} />
          <datalist id="pi-units">{units.map((u) => <option key={u} value={u} />)}</datalist>
          <input className="input" type="number" min="0" step="any" style={{ width: 90 }} data-testid="pi-weight" aria-label={s('Weight', 'وزن')} placeholder={s('Weight', 'وزن')} value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        {items?.columns.length === 4 && <input className="input" type="number" min="0" step="any" data-testid="pi-budget" placeholder={s('Yearly budget (money needed, optional)', 'بودجهٔ سالانه (پول لازم، اختیاری)')} aria-label={s('Budget', 'بودجه')} value={budget} onChange={(e) => setBudget(e.target.value)} />}
        <input className="input" type="number" min="0" step="any" data-testid="pi-target" placeholder={s('Yearly target', 'هدف سالانه')} aria-label={s('Yearly target', 'هدف سالانه')} value={target} onChange={(e) => setTarget(e.target.value)} />
        <label className="check"><input type="checkbox" checked={whole} onChange={(e) => setWhole(e.target.checked)} />{s('Whole numbers per month', 'عدد صحیح برای هر ماه')}</label>
        <label className="check"><input type="checkbox" data-testid="pi-even" checked={even} onChange={(e) => setEven(e.target.checked)} />{s('Same plan every month', 'برنامهٔ همهٔ ماه‌ها برابر')}</label>
        {!even && <div className="row" style={{ gap: 4, flexWrap: 'wrap' }} data-testid="pi-shares">{shares.map((v, i) => <input key={i} className="input" type="number" min="0" step="any" style={{ width: 62 }} aria-label={`${s('Share of month', 'سهم ماه')} ${fmt(i + 1)}`} value={v} onChange={(e) => setShares((a) => a.map((x, k) => (k === i ? e.target.value : x)))} />)}</div>}
        <p className="hint">{s('The target is spread over twelve months by these shares; the last month takes the rounding rest so the year adds up exactly. Actuals stay empty.', 'هدف سالانه بر اساس این سهم‌ها بین ۱۲ ماه پخش می‌شود و باقی گردکردن به ماه آخر می‌رود تا جمع سال دقیق باشد. عملکرد خالی می‌ماند.')}</p>
      </div>
    </Modal>
  );
}

/** Enter the results of one month for every plan item, and choose whether a zero result counts as reported. */
export function ResultsDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const f = useMemo(() => findPlanTables(tables), [tables]);
  const [pl, setPl] = useState(f.plan[0]?.name ?? '');
  const plan = tables.find((x) => x.name === pl);
  const months = useMemo(() => (plan ? monthsOf(plan) : []), [plan]);
  const [month, setMonth] = useState(() => (f.plan[0] ? suggestMonth(f.plan[0]) : 1));
  const rows = useMemo(() => (plan ? monthRows(plan, month) : []), [plan, month]);
  const unitOf = useMemo(() => { const m = new Map<string, string>(); for (const t of f.items) for (const r of t.rows) m.set(String(r[0]), String(r[1] ?? '')); return m; }, [f.items]);
  const [text, setText] = useState<Record<number, string>>({});
  const [wtext, setWtext] = useState<Record<number, string>>({});
  const [ctext, setCtext] = useState<Record<number, string>>({});
  const money = !!plan && hasMoney(plan);
  const hasW = plan ? hasRecordWeight(plan) : false;
  const shown = (i: number, cur: unknown) => (i in text ? text[i] : cur === null || cur === undefined ? '' : String(cur));
  const setting = f.settings[0];
  const zeroCounts = setting ? setting.rows[0][1] === 1 : true;
  const save = () => {
    const values: Record<number, number | null> = {};
    const weights: Record<number, number> = {};
    const costs: Record<number, number | null> = {};
    for (const r of rows) {
      if (money && r.rowIndex in ctext) {
        const c = parseResult(ctext[r.rowIndex]);
        if (c === 'bad') { toast('error', `${r.item}: ${s('enter a number (0 or more) or leave it empty.', 'عدد (۰ یا بیشتر) وارد کنید یا خالی بگذارید.')}`); return; }
        costs[r.rowIndex] = c;
      }
      if (r.rowIndex in text) {
        const v = parseResult(text[r.rowIndex]);
        if (v === 'bad') { toast('error', `${r.item}: ${s('enter a number (0 or more) or leave it empty.', 'عدد (۰ یا بیشتر) وارد کنید یا خالی بگذارید.')}`); return; }
        values[r.rowIndex] = v;
      }
      if (hasW && r.rowIndex in wtext) {
        const w = parseWeight(wtext[r.rowIndex]);
        if (w === 'bad') { toast('error', `${r.item}: ${s('the weight must be a number, 0 or more.', 'وزن باید عدد ۰ یا بیشتر باشد.')}`); return; }
        if (w !== null) weights[r.rowIndex] = w;
      }
    }
    const n = recordResultsAction(pl, values, weights, costs);
    toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('results saved', 'نتیجه ذخیره شد')}` : s('Nothing changed.', 'تغییری نبود.'));
    if (n) onClose();
  };
  if (!f.plan.length) return (
    <Modal title={s('Enter monthly results', 'ثبت نتایج ماهانه')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No plan table found. Open the “Plan vs actual” template first.', 'جدول برنامه پیدا نشد. ابتدا قالب «برنامه و عملکرد» را باز کنید.')}</p>
    </Modal>
  );
  return (
    <Modal title={s('Enter monthly results', 'ثبت نتایج ماهانه')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="rs-save" onClick={save}>{s('Save results', 'ذخیرهٔ نتایج')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          {f.plan.length > 1 && <select className="select" aria-label={s('Plan table', 'جدول برنامه')} value={pl} onChange={(e) => { setPl(e.target.value); setText({}); setWtext({}); setCtext({}); }}>{f.plan.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          <select className="select" data-testid="res-month" aria-label={s('Month', 'ماه')} value={month} onChange={(e) => { setMonth(Number(e.target.value)); setText({}); setWtext({}); setCtext({}); }}>{months.map((m) => <option key={m.no} value={m.no}>{m.label}</option>)}</select>
        </div>
        <div className="yg-scroll">
          <table className="yg res">
            <thead>
              <tr>
                <th scope="col" rowSpan={money ? 2 : 1}>{s('Item', 'قلم')}</th>
                <th scope="colgroup" colSpan={money ? 2 : 1}>{s('Forecast', 'پیش‌بینی')}</th>
                <th scope="colgroup" colSpan={money ? 2 : 1}>{s('Actual', 'عملکرد')}</th>
                {hasW && <th scope="col" rowSpan={money ? 2 : 1}>{plan?.columns[5]?.name ?? s('Weight', 'وزن')}</th>}
              </tr>
              {money && <tr>{[0, 1].map((g) => <Fragment key={g}><th scope="col">{s('Quantity', 'تعداد')}</th><th scope="col">{s('Amount', 'مبلغ')}</th></Fragment>)}</tr>}
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.rowIndex}>
                  <th scope="row" dir="auto">{r.item}{unitOf.get(r.item) ? <span className="yg-ref">{unitOf.get(r.item)}</span> : null}</th>
                  <td className="yg-total">{r.plan === null ? '—' : fmt(r.plan)}</td>
                  {money && <td className="yg-total">{r.budget === null ? '—' : fmt(r.budget)}</td>}
                  <td><input className="input" inputMode="decimal" dir="ltr" data-testid={`res-in-${r.rowIndex}`} aria-label={`${r.item} — ${s('Actual quantity', 'عملکرد تعداد')}`} value={shown(r.rowIndex, r.actual)} onChange={(e) => setText((t) => ({ ...t, [r.rowIndex]: e.target.value }))} /></td>
                  {money && <td><input className="input" inputMode="decimal" dir="ltr" data-testid={`res-c-${r.rowIndex}`} aria-label={`${r.item} — ${s('Actual amount', 'عملکرد مبلغ')}`} value={r.rowIndex in ctext ? ctext[r.rowIndex] : r.cost === null ? '' : String(r.cost)} onChange={(e) => setCtext((m) => ({ ...m, [r.rowIndex]: e.target.value }))} /></td>}
                  {hasW && <td><input className="input" inputMode="decimal" dir="ltr" style={{ width: 60 }} data-testid={`res-w-${r.rowIndex}`} aria-label={`${r.item} — ${plan?.columns[5]?.name ?? s('Weight', 'وزن')}`} placeholder={String(r.weight)} value={r.rowIndex in wtext ? wtext[r.rowIndex] : ''} onChange={(e) => setWtext((m) => ({ ...m, [r.rowIndex]: e.target.value }))} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">{s('Leave empty = not reported yet. 0 = reported as zero.', 'خالی = هنوز ثبت نشده. ۰ = صفر ثبت شده.')}</p>
        {hasW && <p className="hint">{s('The box in the last column is the weight of this record (empty = unchanged, now shown inside the box): 1 counts fully, 0.5 counts half, 0 leaves the record out of the percentages.', 'کادر ستون آخر، وزنِ همین ثبت است (خالی = بدون تغییر؛ مقدار فعلی داخل کادر دیده می‌شود): ۱ کامل حساب می‌شود، ۰٫۵ نیمه، و ۰ ثبت را از درصدها بیرون می‌گذارد.')}</p>}
        {setting && <label className="check"><input type="checkbox" data-testid="res-zero" checked={zeroCounts} onChange={(e) => setPlanSettingAction(setting.name, e.target.checked ? 1 : 0)} />{s('Count a result of 0 as reported (otherwise it is treated like empty in all progress numbers)', 'عملکرد ۰ ثبت‌شده حساب شود (وگرنه در همهٔ درصدها مثل خالی حساب می‌شود)')}</label>}
      </div>
    </Modal>
  );
}


/** OKR: record a new check-in — the current value of each key result, in one window. */
export function CheckinDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const f = useMemo(() => findOkrTables(tables), [tables]);
  const [kt, setKt] = useState(f.krs[0]?.name ?? '');
  const [ct, setCt] = useState(f.checkins[0]?.name ?? '');
  const krs = tables.find((x) => x.name === kt), chk = tables.find((x) => x.name === ct);
  const rows = useMemo(() => (krs && chk ? currentState(krs, chk) : []), [krs, chk]);
  const [label, setLabel] = useState(() => (f.checkins[0] ? nextLabel(f.checkins[0]) : ''));
  const [text, setText] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const save = () => {
    const values: Record<string, number> = {};
    for (const r of rows) {
      if (!(r.kr in text)) continue;
      const v = parseValue(text[r.kr]);
      if (v === 'bad') { toast('error', `${r.kr}: ${s('enter a number or leave it empty.', 'عدد وارد کنید یا خالی بگذارید.')}`); return; }
      if (v !== null) values[r.kr] = v;
    }
    const res = addCheckinAction(ct, values, label, notes);
    if (typeof res === 'number') { toast('success', `${fmt(res)} ${s('values saved', 'مقدار ذخیره شد')}`); onClose(); return; }
    toast('error', res.error === 'nothing' ? s('Type at least one new value.', 'دست‌کم یک مقدار تازه وارد کنید.') : res.error === 'no_label' ? s('Give the check-in a name.', 'برای این ثبت یک نام بنویسید.') : s('Tables not found.', 'جدول‌ها پیدا نشد.'));
  };
  if (!f.krs.length || !f.checkins.length) return (
    <Modal title={s('Check-in', 'ثبت پیشرفت')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No OKR tables found. Open the “OKR” template first.', 'جدول‌های OKR پیدا نشد. ابتدا قالب «OKR» را باز کنید.')}</p>
    </Modal>
  );
  return (
    <Modal title={s('Check-in', 'ثبت پیشرفت')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="ck-save" onClick={save}>{s('Save check-in', 'ذخیرهٔ ثبت')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          {f.krs.length > 1 && <select className="select" aria-label={s('Key results table', 'جدول نتایج کلیدی')} value={kt} onChange={(e) => { setKt(e.target.value); setText({}); }}>{f.krs.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          {f.checkins.length > 1 && <select className="select" aria-label={s('Check-ins table', 'جدول ثبت‌ها')} value={ct} onChange={(e) => { setCt(e.target.value); setText({}); const t = f.checkins.find((x) => x.name === e.target.value); if (t) setLabel(nextLabel(t)); }}>{f.checkins.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          <input className="input" data-testid="ck-label" aria-label={s('Check-in name', 'نام این ثبت')} value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="col" style={{ gap: 6 }}>
          {rows.map((r) => (
            <div key={r.kr} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{ flex: 1 }} dir="auto">{r.kr}{r.unit ? <span className="hint"> ({r.unit})</span> : null}</span>
              <span className="hint" style={{ minWidth: 130 }}>{s('Now', 'اکنون')}: {fmt(r.current)} → {fmt(r.target)}{r.progress === null ? '' : ` (${fmt(Math.round(r.progress))}%)`}</span>
              <input className="input" inputMode="decimal" dir="ltr" style={{ width: 100 }} data-testid={`ck-in-${r.kr}`} aria-label={`${r.kr} — ${s('new value', 'مقدار تازه')}`} value={text[r.kr] ?? ''} onChange={(e) => setText((t) => ({ ...t, [r.kr]: e.target.value }))} />
              <input className="input" style={{ width: 140 }} aria-label={`${r.kr} — ${s('note', 'یادداشت')}`} placeholder={s('Note', 'یادداشت')} value={notes[r.kr] ?? ''} onChange={(e) => setNotes((t) => ({ ...t, [r.kr]: e.target.value }))} />
            </div>
          ))}
        </div>
        <p className="hint">{s('Only key results with a new value get a row. Earlier check-ins are never changed.', 'فقط نتایجی که مقدار تازه دارند ردیف می‌گیرند. ثبت‌های قبلی هرگز تغییر نمی‌کنند.')}</p>
      </div>
    </Modal>
  );
}


/** Project tasks: quick progress update for every unfinished task, plus the as-of date. */
export function TaskProgressDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const f = useMemo(() => findProjectTables(tables), [tables]);
  const [tn, setTn] = useState(f.tasks[0]?.name ?? '');
  const tasks = tables.find((x) => x.name === tn);
  const rows = useMemo(() => (tasks ? openTasks(tasks) : []), [tasks]);
  const info = f.info[0];
  const [asOf, setAsOfText] = useState(() => String(info?.rows[0]?.[1] ?? ''));
  const [text, setText] = useState<Record<number, string>>({});
  const [blk, setBlk] = useState<Record<number, boolean>>({});
  const save = () => {
    const updates: Record<number, { progress?: number; blocked?: 0 | 1 }> = {};
    for (const r of rows) {
      const u: { progress?: number; blocked?: 0 | 1 } = {};
      if (r.rowIndex in text) {
        const v = parseValue(text[r.rowIndex]);
        if (v === 'bad' || (v !== null && (v < 0 || v > 100))) { toast('error', `${r.task}: ${s('progress must be a number from 0 to 100.', 'پیشرفت باید عددی بین ۰ تا ۱۰۰ باشد.')}`); return; }
        if (v !== null) u.progress = v;
      }
      if (r.rowIndex in blk && (blk[r.rowIndex] ? 1 : 0) !== r.blocked) u.blocked = blk[r.rowIndex] ? 1 : 0;
      if (u.progress !== undefined || u.blocked !== undefined) updates[r.rowIndex] = u;
    }
    const res = updateTasksAction(tn, updates, info?.name, info ? asOf : undefined);
    if (typeof res === 'number') { toast(res ? 'success' : 'info', res ? `${fmt(res)} ${s('changes saved', 'تغییر ذخیره شد')}` : s('Nothing changed.', 'تغییری نبود.')); if (res) onClose(); return; }
    toast('error', res.error === 'bad_date' ? s('Date must look like 2026-11-20.', 'تاریخ باید مثل 2026-11-20 باشد.') : s('Tables not found.', 'جدول‌ها پیدا نشد.'));
  };
  if (!f.tasks.length) return (
    <Modal title={s('Update progress', 'به‌روزرسانی پیشرفت')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No tasks table found. Open the “Project tasks” template first.', 'جدول وظایف پیدا نشد. ابتدا قالب «وظایف پروژه» را باز کنید.')}</p>
    </Modal>
  );
  return (
    <Modal title={s('Update progress', 'به‌روزرسانی پیشرفت')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="tp-save" onClick={save}>{s('Save', 'ذخیره')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          {f.tasks.length > 1 && <select className="select" aria-label={s('Tasks table', 'جدول وظایف')} value={tn} onChange={(e) => { setTn(e.target.value); setText({}); setBlk({}); }}>{f.tasks.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          {info && <label className="row" style={{ gap: 6, alignItems: 'center' }}><span className="hint">{s('As-of date', 'تاریخ بررسی')}</span><input className="input" dir="ltr" style={{ width: 130 }} data-testid="tp-asof" value={asOf} onChange={(e) => setAsOfText(e.target.value)} /></label>}
        </div>
        <div className="col" style={{ gap: 6 }}>
          {rows.length === 0 && <p className="hint">{s('Every task is finished.', 'همهٔ وظایف تمام شده‌اند.')}</p>}
          {rows.map((r) => (
            <div key={r.rowIndex} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{ flex: 1 }} dir="auto">{r.task}<span className="hint"> · {r.owner} · <bdi dir="ltr">{r.due}</bdi></span></span>
              <span className="hint" style={{ minWidth: 60 }}>{fmt(r.progress)}%</span>
              <input className="input" inputMode="decimal" dir="ltr" style={{ width: 80 }} data-testid={`tp-in-${r.rowIndex}`} aria-label={`${r.task} — ${s('new progress %', 'پیشرفت تازه ٪')}`} value={text[r.rowIndex] ?? ''} onChange={(e) => setText((t) => ({ ...t, [r.rowIndex]: e.target.value }))} />
              <label className="check"><input type="checkbox" data-testid={`tp-bl-${r.rowIndex}`} checked={r.rowIndex in blk ? blk[r.rowIndex] : r.blocked === 1} onChange={(e) => setBlk((b) => ({ ...b, [r.rowIndex]: e.target.checked }))} />{s('Blocked', 'مسدود')}</label>
            </div>
          ))}
        </div>
        <p className="hint">{s('Empty = unchanged. Type 100 to finish a task; it then leaves this list.', 'خالی = بدون تغییر. برای تمام‌کردن وظیفه ۱۰۰ بنویسید؛ از این فهرست خارج می‌شود.')}</p>
      </div>
    </Modal>
  );
}


/** Risk register: change probability / impact / status of existing risks and add a new risk in one window. */
export function RiskDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const found = useMemo(() => findRiskTables(tables), [tables]);
  const [tn, setTn] = useState(found[0]?.name ?? '');
  const t = tables.find((x) => x.name === tn);
  const rows = useMemo(() => (t ? riskRows(t) : []), [t]);
  const statuses = useMemo(() => (t ? statusOptions(t) : []), [t]);
  const [ed, setEd] = useState<Record<number, { prob?: string; impact?: string; status?: string }>>({});
  const blank = { risk: '', category: '', owner: '', prob: '3', impact: '3', tProb: '2', tImpact: '2', status: '', mitigation: '' };
  const [nw, setNw] = useState(blank);
  const num = (x: string) => { const v = parseValue(x); return v === null || v === 'bad' ? NaN : v; };
  const rangeMsg = s('Probability and impact must be whole numbers from 1 to 5.', 'احتمال و اثر باید عدد صحیح از ۱ تا ۵ باشند.');
  const save = () => {
    if (!t) return;
    const updates: Record<number, { prob?: number; impact?: number; status?: string }> = {};
    for (const r of rows) {
      const e = ed[r.rowIndex];
      if (!e) continue;
      const u: { prob?: number; impact?: number; status?: string } = {};
      if (e.prob !== undefined && e.prob.trim() !== '') u.prob = num(e.prob);
      if (e.impact !== undefined && e.impact.trim() !== '') u.impact = num(e.impact);
      if (e.status !== undefined && e.status !== r.status) u.status = e.status;
      if (Object.keys(u).length) updates[r.rowIndex] = u;
    }
    const wantsNew = nw.risk.trim() !== '';
    let changed = 0;
    if (Object.keys(updates).length) {
      const res = updateRisksAction(tn, updates);
      if (typeof res !== 'number') { toast('error', res.error === 'bad_tables' ? s('Table not found.', 'جدول پیدا نشد.') : rangeMsg); return; }
      changed = res;
    }
    let added = 0;
    if (wantsNew) {
      const res = addRiskAction(tn, { ...nw, prob: num(nw.prob), impact: num(nw.impact), tProb: num(nw.tProb), tImpact: num(nw.tImpact), status: nw.status || statuses[0] || '' });
      if (typeof res !== 'string') { toast('error', rangeMsg); return; }
      added = 1;
    }
    if (!changed && !added) { toast('info', s('Nothing changed.', 'تغییری نبود.')); return; }
    toast('success', [changed ? `${fmt(changed)} ${s('risks updated', 'ریسک به‌روز شد')}` : '', added ? s('risk added', 'ریسک افزوده شد') : ''].filter(Boolean).join(' · '));
    onClose();
  };
  if (!found.length) return (
    <Modal title={s('Risks', 'ریسک‌ها')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No risk register found. Open the “Risk register” template first.', 'جدول ثبت ریسک پیدا نشد. ابتدا قالب «مدیریت ریسک» را باز کنید.')}</p>
    </Modal>
  );
  const cols = t?.columns ?? [];
  const nwIn = (k: keyof typeof blank, label: string, w: number, ltr = false) => (
    <label className="col" style={{ gap: 2 }}><span className="hint">{label}</span><input className="input" style={{ width: w }} dir={ltr ? 'ltr' : 'auto'} data-testid={`rk-new-${k}`} value={nw[k]} onChange={(e) => setNw((x) => ({ ...x, [k]: e.target.value }))} /></label>
  );
  return (
    <Modal title={s('Risks', 'ریسک‌ها')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="rk-save" onClick={save}>{s('Save', 'ذخیره')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 10 }}>
        {found.length > 1 && <select className="select" aria-label={s('Risk table', 'جدول ریسک')} value={tn} onChange={(e) => { setTn(e.target.value); setEd({}); setNw(blank); }}>{found.map((x) => <option key={x.name}>{x.name}</option>)}</select>}
        <div className="col" style={{ gap: 6 }}>
          <div className="row hint" style={{ gap: 8 }}><span style={{ flex: 1 }}>{s('Existing risks (empty = unchanged)', 'ریسک‌های موجود (خالی = بدون تغییر)')}</span><span style={{ width: 70 }}>{cols[4]?.name}</span><span style={{ width: 70 }}>{cols[5]?.name}</span><span style={{ width: 120 }}>{cols[8]?.name}</span></div>
          {rows.map((r) => (
            <div key={r.rowIndex} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{ flex: 1 }} dir="auto">{r.id} · {r.risk}<span className="hint"> · <bdi dir="ltr">{fmt(r.prob)}×{fmt(r.impact)}={fmt(r.prob * r.impact)}</bdi></span></span>
              <input className="input" inputMode="numeric" dir="ltr" style={{ width: 70 }} data-testid={`rk-p-${r.rowIndex}`} aria-label={`${r.id} — ${cols[4]?.name}`} placeholder={String(r.prob)} value={ed[r.rowIndex]?.prob ?? ''} onChange={(e) => setEd((m) => ({ ...m, [r.rowIndex]: { ...m[r.rowIndex], prob: e.target.value } }))} />
              <input className="input" inputMode="numeric" dir="ltr" style={{ width: 70 }} data-testid={`rk-i-${r.rowIndex}`} aria-label={`${r.id} — ${cols[5]?.name}`} placeholder={String(r.impact)} value={ed[r.rowIndex]?.impact ?? ''} onChange={(e) => setEd((m) => ({ ...m, [r.rowIndex]: { ...m[r.rowIndex], impact: e.target.value } }))} />
              <select className="select" style={{ width: 120 }} data-testid={`rk-s-${r.rowIndex}`} aria-label={`${r.id} — ${cols[8]?.name}`} value={ed[r.rowIndex]?.status ?? r.status} onChange={(e) => setEd((m) => ({ ...m, [r.rowIndex]: { ...m[r.rowIndex], status: e.target.value } }))}>{statuses.map((o) => <option key={o}>{o}</option>)}</select>
            </div>
          ))}
        </div>
        <div className="col" style={{ gap: 6 }}>
          <span className="hint">{s('New risk (leave the name empty to skip)', 'ریسک تازه (برای رد کردن، نام را خالی بگذارید)')}</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            {nwIn('risk', cols[1]?.name ?? '', 220)}
            {nwIn('category', cols[2]?.name ?? '', 110)}
            {nwIn('owner', cols[3]?.name ?? '', 90)}
            {nwIn('prob', cols[4]?.name ?? '', 70, true)}
            {nwIn('impact', cols[5]?.name ?? '', 70, true)}
            {nwIn('tProb', cols[6]?.name ?? '', 70, true)}
            {nwIn('tImpact', cols[7]?.name ?? '', 70, true)}
            <label className="col" style={{ gap: 2 }}><span className="hint">{cols[8]?.name}</span><select className="select" style={{ width: 120 }} data-testid="rk-new-status" value={nw.status || statuses[0] || ''} onChange={(e) => setNw((x) => ({ ...x, status: e.target.value }))}>{statuses.map((o) => <option key={o}>{o}</option>)}</select></label>
            {nwIn('mitigation', cols[9]?.name ?? '', 220)}
          </div>
        </div>
        <p className="hint">{s('The ID of a new risk is made automatically (R9 → R10). Set the status to “Closed” when a risk is over.', 'شناسهٔ ریسک تازه خودکار ساخته می‌شود (R9 ← R10). وقتی ریسکی تمام شد، وضعیتش را «بسته» کنید.')}</p>
      </div>
    </Modal>
  );
}


/** Budget vs actual: type the actual of every line for one month in one window. */
export function BudgetEntryDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const found = useMemo(() => findBudgetTables(tables), [tables]);
  const [tn, setTn] = useState(found[0]?.name ?? '');
  const t = tables.find((x) => x.name === tn);
  const months = useMemo(() => (t ? budgetMonthsOf(t) : []), [t]);
  const [month, setMonth] = useState<number | null>(() => (found[0] ? nextMonth(found[0]) : null));
  const lines = useMemo(() => (t && month !== null ? linesOfMonth(t, month) : []), [t, month]);
  const [text, setText] = useState<Record<number, string>>({});
  const save = () => {
    const values: Record<number, number> = {};
    for (const l of lines) {
      if (!(l.rowIndex in text)) continue;
      const v = parseValue(text[l.rowIndex]);
      if (v === 'bad') { toast('error', `${l.line}: ${s('enter a number or leave it empty.', 'عدد وارد کنید یا خالی بگذارید.')}`); return; }
      if (v !== null) values[l.rowIndex] = v;
    }
    if (!Object.keys(values).length) { toast('error', s('Type at least one actual.', 'دست‌کم یک عملکرد وارد کنید.')); return; }
    const n = recordBudgetAction(tn, values);
    toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('values saved', 'مقدار ذخیره شد')}` : s('Nothing changed.', 'تغییری نبود.'));
    if (n) onClose();
  };
  if (!found.length) return (
    <Modal title={s('Monthly actuals', 'عملکرد ماهانه')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No budget table found. Open the “Budget vs actual” template first.', 'جدول بودجه پیدا نشد. ابتدا قالب «بودجه و عملکرد» را باز کنید.')}</p>
    </Modal>
  );
  return (
    <Modal title={s('Monthly actuals', 'عملکرد ماهانه')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="be-save" onClick={save}>{s('Save', 'ذخیره')}</button></>}>
      <div className="sx-fc-body col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          {found.length > 1 && <select className="select" aria-label={s('Budget table', 'جدول بودجه')} value={tn} onChange={(e) => { setTn(e.target.value); setText({}); const f = found.find((x) => x.name === e.target.value); setMonth(f ? nextMonth(f) : null); }}>{found.map((x) => <option key={x.name}>{x.name}</option>)}</select>}
          <select className="select" data-testid="be-month" aria-label={s('Month', 'ماه')} value={month ?? ''} onChange={(e) => { setMonth(Number(e.target.value)); setText({}); }}>{months.map((m) => <option key={m.no} value={m.no}>{m.label}</option>)}</select>
          <button className="btn sm" data-testid="be-fill" onClick={() => setText(Object.fromEntries(lines.filter((l) => l.actual === null).map((l) => [l.rowIndex, String(l.budget)])))}>{s('Fill empty with budget', 'پر کردن خالی‌ها با بودجه')}</button>
        </div>
        <div className="col" style={{ gap: 6 }}>
          {lines.map((l) => (
            <div key={l.rowIndex} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{ flex: 1 }} dir="auto">{l.line}<span className="hint"> · {l.category}</span></span>
              <span className="hint" style={{ minWidth: 110 }}>{t?.columns[4]?.name ?? s('Budget', 'بودجه')}: {fmt(l.budget)}</span>
              <span className="hint" style={{ minWidth: 90 }}>{l.actual === null ? s('not reported', 'ثبت‌نشده') : `${t?.columns[5]?.name ?? s('Actual', 'عملکرد')}: ${fmt(l.actual)}`}</span>
              <input className="input" inputMode="decimal" dir="ltr" style={{ width: 110 }} data-testid={`be-in-${l.rowIndex}`} aria-label={`${l.line} — ${s('actual', 'عملکرد')}`} value={text[l.rowIndex] ?? ''} onChange={(e) => setText((x) => ({ ...x, [l.rowIndex]: e.target.value }))} />
            </div>
          ))}
        </div>
        <p className="hint">{s('Empty = unchanged (a month with no actual stays “not reported”). 0 is a real result. Typing over a saved actual replaces it.', 'خالی = بدون تغییر (ماهی که عملکردی ندارد «ثبت‌نشده» می‌ماند). ۰ نتیجهٔ واقعی است. نوشتن روی عملکرد ذخیره‌شده آن را عوض می‌کند.')}</p>
      </div>
    </Modal>
  );
}


/** Data page: colour rules and colour scales for the cells of one table (kept in this browser, per table name). */
export function ColorsDialog({ table, onClose }: { table: Table; onClose: () => void }) {
  const s = useSx();
  const legacy = useMemo(() => loadCf(table.name), [table.name]);
  const cf: DataCf = table.cf ?? legacy;
  const numCols = table.columns.filter((c) => c.type === 'integer' || c.type === 'real').map((c) => c.name);
  // colours live in the table (saved with the project); a copy kept by older versions in this browser is moved over on the first change
  const update = (next: DataCf) => { setTableCf(table.name, next); saveCf(table.name, { rules: [], scales: [] }); };
  const kindLabel: Record<ScaleKind, string> = { gr: s('Low red → high green', 'کم قرمز ← زیاد سبز'), rg: s('Low green → high red', 'کم سبز ← زیاد قرمز'), blue: s('Light blue → dark blue', 'آبی روشن ← آبی تیره') };
  return (
    <Modal title={s('Cell colours', 'رنگ سلول‌ها')} onClose={onClose} footer={<button className="btn primary" onClick={onClose}>{s('Done', 'تمام')}</button>}>
      <div className="sx-fc-body col" style={{ gap: 12 }}>
        <RulesEditor rules={cf.rules} columns={table.columns.map((c) => c.name)} onChange={(rules) => update({ ...cf, rules })} />
        <div className="field">
          <span className="label">{s('Colour scales (numeric columns)', 'مقیاس رنگی (ستون‌های عددی)')}</span>
          <div className="cf-rules" data-testid="cf-scales">
            {cf.scales.map((sc, i) => (
              <div key={i} className="cf-rule">
                <select className="select" aria-label={s('Column', 'ستون')} dir="auto" value={sc.col} onChange={(e) => update({ ...cf, scales: cf.scales.map((x, k) => (k === i ? { ...x, col: e.target.value } : x)) })}>{numCols.map((c) => <option key={c}>{c}</option>)}</select>
                <select className="select" data-testid={`cf-scale-kind-${i}`} aria-label={s('Scale', 'مقیاس')} value={sc.kind} onChange={(e) => update({ ...cf, scales: cf.scales.map((x, k) => (k === i ? { ...x, kind: e.target.value as ScaleKind } : x)) })}>{SCALE_KINDS.map((k) => <option key={k} value={k}>{kindLabel[k]}</option>)}</select>
                <button className="btn sm" aria-label={s('Remove scale', 'حذف مقیاس')} onClick={() => update({ ...cf, scales: cf.scales.filter((_, k) => k !== i) })}>×</button>
              </div>
            ))}
            <div><button className="btn sm" data-testid="cf-scale-add" disabled={!numCols.length} onClick={() => update({ ...cf, scales: [...cf.scales, { col: numCols[0], kind: 'gr' }] })}>{s('Add scale', 'افزودن مقیاس')}</button></div>
          </div>
        </div>
        <p className="hint">{s('Rules win over a scale on the same cell. Colours are saved with the project and never change your data.', 'قاعده‌ها بر مقیاس همان سلول مقدم‌اند. رنگ‌ها همراه پروژه ذخیره می‌شوند و داده‌های شما را تغییر نمی‌دهند.')}</p>
      </div>
    </Modal>
  );
}
