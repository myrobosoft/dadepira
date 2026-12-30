import { foldLetters } from '../core/persianLetters';
import { findPlanTables } from '../core/planItem';
import { findOkrTables } from '../core/okr';
import { findProjectTables } from '../core/projectTasks';
import { findRiskTables } from '../core/riskRegister';
import { findBudgetTables } from '../core/budgetActual';
import { loadCf, scaleColor, scaleRanges, toneFor } from '../core/condFormat';
import type { DataCf } from '../core/condFormat';
import { SqlExportDialog } from '../components/SqlExportDialog';
import { Fragment, memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { PanelToggle, usePanelClasses } from '../components/PanelToggle';
import { downloadText, safeFileName, toCsv, toJson } from '../core/exporters';
import { displayCell } from '../core/typeDetect';
import { baseName, bestKeyColumn, fileToDataUrl } from '../core/imageData';
import type { Cell, ColType, Table } from '../core/types';
import { Icon } from '../components/Icon';
import { RibbonBtn, RibbonGroup, RibbonTab } from '../components/AppRibbon';
import { Modal, TypeSelect } from '../components/ui';
import { TableDesigner } from '../components/TableDesigner';
import { TableDesignDialog } from '../components/TableDesignDialog';
import { MasterDetailDialog } from '../components/MasterDetailDialog';
import { ends } from '../core/integrity';
import { hasDesign } from '../core/tableDesign';
import { importFiles, openProjectText } from '../components/projectIO';
import { STARTERS, starterText } from '../core/starters';
import { CombineDialog } from '../components/CombineDialog';
import { useFmt, useT } from '../i18n';
import {
  addColumn,
  addRow,
  askConfirm,
  changeColumnType,
  closeConfirm,
  deleteRow,
  deleteRows,
  duplicateRows,
  duplicateTable,
  renameTable,
  deleteTable,
  selectTable,
  toast,
  cellProblem,
  updateCell,
  setView,
  attachFiles,
  detachFile,
} from '../store/actions';
import { createPortal } from 'react-dom';
import { parseNames, humanSize, fileBytes, ATTACH_MAX_BYTES, ATTACH_MAX_FILES } from '../core/attachments';
import type { NewFile } from '../core/attachments';
import { useStore } from '../store/store';
import { openGuide } from '../components/GuideDialog';
import { ColumnMenu, FilterBar, FindReplaceDialog, PasteDialog, ReshapeDialog, RecipeDialog, useRecorder, ValidateDialog, VersionsDialog, PlanItemDialog, ResultsDialog, CheckinDialog, TaskProgressDialog, RiskDialog, BudgetEntryDialog, ColorsDialog, ProfileDrawer, dedupeAction } from '../components/DataTools';
import { YearGridDialog } from '../components/YearGridDialog';
import { rowMatches } from '../core/dataTools';
import type { ColFilter } from '../core/dataTools';
import { useSx } from '../components/sheet/sxText';
import { formatMask, maskExample } from '../core/inputMask';
import { subLinks, subRows, type Sub } from '../core/subdata';
import { redoData, undoData, useUndoDepth } from '../store/undo';

const ACCEPT = '.csv,.tsv,.txt,.dat,.xy,.xye,.chi,.jas,.asc,.prn,.xlsx,.xlsm,.xltx,.xltm,.db,.sqlite,.sqlite3,.db3,.json,.ndjson,.jsonl,text/csv,application/json';
const PAGE_SIZE = 100;

export function DataView() {
  const pc = usePanelClasses(['tables']);
  const lang = useStore((s) => s.lang);
  const tables = useStore((s) => s.tables);
  const selected = useStore((s) => s.selectedTable);
  const table = tables.find((x) => x.name === selected) ?? tables[0];
  if (!table) return <EmptyState />;
  return (
    <div className={`data-layout ${pc}`}>
      <PanelToggle id="tables" side="start" label={lang === 'fa' ? 'جمع/باز کردن لیست جدول‌ها' : 'Toggle table list'} />
      <TableList tables={tables} active={table.name} />
      <Datasheet key={table.name} table={table} />
    </div>
  );
}

function CombineButton({ big }: { big?: boolean }) {
  const sx = useSx();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={big ? 'btn' : 'btn sm'} data-testid="data-combine" title={sx('Stack several files with the same headers into one table', 'چند فایل با سرستون مشترک را زیر هم در یک جدول بگذار')} onClick={() => setOpen(true)}>
        <Icon name="table" size={big ? 16 : 14} />
        {sx('Combine files', 'ترکیب فایل‌ها')}
      </button>
      {open && <CombineDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function usePickFiles() {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept={ACCEPT}
      multiple
      hidden
      onChange={(e) => {
        void importFiles(Array.from(e.target.files ?? []));
        e.target.value = '';
      }}
    />
  );
  return { input, pick: () => ref.current?.click() };
}

function EmptyState() {
  const t = useT();
  const sx = useSx();
  const [designing, setDesigning] = useState(false);
  const { input, pick } = usePickFiles();
  const lang = useStore((x) => x.lang);
  return (
    <div className="empty">
      <div className="empty-inner">
        <div className="empty-art" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <h2>{t('empty.title')}</h2>
        <p>{t('empty.text')}</p>
        <div className="empty-actions">
          {input}
          <button className="btn primary" onClick={pick}>
            <Icon name="upload" size={16} />
            {t('data.import')}
          </button>
          <CombineButton big />
          <button className="btn" data-testid="empty-design" onClick={() => setDesigning(true)}>
            <Icon name="table" size={16} />
            {sx('Design a table', 'طراحی جدول')}
          </button>
          {designing && <TableDesigner onClose={() => setDesigning(false)} />}
        </div>
        <div className="starters" data-testid="starters">
          <div className="qs-title">{sx('Or start from a ready template', 'یا از یک قالب آماده شروع کنید')}</div>
          <div className="st-grid">
            {STARTERS.map((st) => {
              const [name, what] = st[lang === 'fa' ? 'fa' : 'en'];
              return (
                <div key={st.id} className="st-item">
                  <button type="button" className="st-card" data-testid={`starter-${st.id}`} onClick={() => openProjectText(starterText(st.id, lang === 'fa' ? 'fa' : 'en'))}>
                    <b>{name}</b>
                    <span>{what}</span>
                  </button>
                  {st.blankKeeps && (
                    <button type="button" className="btn ghost sm" data-testid={`starter-empty-${st.id}`} onClick={() => openProjectText(starterText(st.id, lang === 'fa' ? 'fa' : 'en', true))}>
                      {sx('Open empty, for my own data', 'خالی باز کن، برای دادهٔ خودم')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="hint" style={{ marginTop: 6 }}>{sx('Templates come with example rows: replace them with your own.', 'قالب‌ها با ردیف‌های نمونه می‌آیند؛ آن‌ها را با دادهٔ خودتان جایگزین کنید.')}</div>
        </div>
        <div className="quick-start" data-testid="quick-start">
          <div className="qs-title">{sx('Quick start', 'شروع سریع')}</div>
          <ol className="qs-steps">
            <li><b>{sx('Bring data in', 'داده را وارد کنید')}</b><span>{sx('CSV, txt, Excel (.xlsx, .xlsm), SQLite (.db) or JSON. Pick several files at once and each becomes a table. Instrument files with notes above the table and two header rows are understood; check the preview and save a template for next time.', 'CSV، txt، اکسل (.xlsx و .xlsm)، SQLite (.db) یا JSON. چند فایل را همزمان انتخاب کنید؛ هر کدام یک جدول می‌شود. فایل دستگاه‌ها با توضیح بالای جدول و دو ردیف سرستون فهمیده می‌شود؛ پیش‌نمایش را ببینید و برای دفعهٔ بعد قالب ذخیره کنید.')}</span><button className="btn sm" onClick={pick}>{t('data.import')}</button></li>
            <li><b>{sx('Check and clean', 'بررسی و پاک‌سازی')}</b><span>{sx('Fix types, rename or skip columns, remove duplicates, find and replace.', 'نوع‌ها را درست کنید، ستون‌ها را تغییر نام دهید یا نادیده بگیرید، تکراری‌ها را حذف کنید، جایگزینی کنید.')}</span><button className="btn sm" onClick={() => openGuide('data')}>{sx('Guide', 'راهنما')}</button></li>
            <li><b>{sx('Analyze', 'تحلیل کنید')}</b><span>{sx('The Analysis page suggests a method, runs it, checks the assumptions and explains the result. Samples side by side (Origin style) are stacked for you.', 'صفحهٔ تحلیل روش را پیشنهاد می‌دهد، اجرا می‌کند، فرض‌ها را می‌سنجد و نتیجه را توضیح می‌دهد. نمونه‌های کنار هم (سبک اوریجین) خودکار زیر هم گذاشته می‌شوند.')}</span><button className="btn sm" data-testid="qs-analysis" onClick={() => setView('analysis')}>{sx('Open Analysis', 'باز کردن تحلیل')}</button></li>
            <li><b>{sx('Share', 'خروجی بگیرید')}</b><span>{sx('Dashboards, reports and presentations, exported as files that open offline.', 'داشبورد، گزارش و ارائه؛ خروجی به‌صورت فایل‌هایی که آفلاین باز می‌شوند.')}</span><button className="btn sm" onClick={() => openGuide('export')}>{sx('Guide', 'راهنما')}</button></li>
          </ol>
        </div>
        <div className="hint" style={{ marginTop: 6 }}>
          {t('empty.formats')}
        </div>
        <div className="hint" style={{ marginTop: 4 }} data-testid="empty-samples">
          {t('empty.samples')}
        </div>
      </div>
    </div>
  );
}

function TableList({ tables, active }: { tables: Table[]; active: string }) {
  const sx = useSx();
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const [designing, setDesigning] = useState(false);
  const t = useT();
  const fmt = useFmt();
  const { input, pick } = usePickFiles();

  const confirmDelete = (name: string) =>
    askConfirm({
      title: t('table.deleteTitle'),
      message: t('table.deleteMsg', { name }),
      confirmLabel: t('common.delete'),
      danger: true,
      onConfirm: () => {
        closeConfirm();
        deleteTable(name);
      },
    });

  return (
    <aside className="table-list">
      <div className="table-list-head">
        <span>{t('data.tables')}</span>
        {input}
        <button className="btn sm" data-testid="table-design" title={sx('Design a table', 'طراحی جدول')} onClick={() => setDesigning(true)}>
          <Icon name="table" size={14} />
          {sx('Design', 'طراحی')}
        </button>
        <CombineButton />
        <button className="btn sm primary" onClick={pick}>
          <Icon name="plus" size={14} />
          {t('data.import')}
        </button>
        {designing && <TableDesigner onClose={() => setDesigning(false)} />}
      </div>
      {tables.map((tb) => (
        <div key={tb.name} className={`table-item${tb.name === active ? ' active' : ''}`} style={{ cursor: 'pointer' }} onClick={() => selectTable(tb.name)}>
          <Icon name="table" size={17} />
          <div className="grow">
            <div className="tname truncate" dir="auto">
              {tb.name}
            </div>
            <div className="meta">{t('table.meta', { rows: fmt(tb.rows.length), cols: fmt(tb.columns.length) })}</div>
          </div>
          <button className="btn ghost icon-only sm del" data-testid="table-rename" title={sx('Rename', 'تغییر نام')} aria-label={sx('Rename', 'تغییر نام')} onClick={(e) => { e.stopPropagation(); setRenaming({ from: tb.name, to: tb.name }); }}>✎</button>
          <button className="btn ghost icon-only sm del" data-testid="table-dup" title={sx('Duplicate', 'کپی جدول')} aria-label={sx('Duplicate', 'کپی جدول')} onClick={(e) => { e.stopPropagation(); duplicateTable(tb.name); }}>⧉</button>
          <button
            className="btn ghost danger icon-only sm del"
            title={t('common.delete')}
            aria-label={t('common.delete')}
            onClick={(e) => {
              e.stopPropagation();
              confirmDelete(tb.name);
            }}
          >
            <Icon name="trash" size={15} />
          </button>
        </div>
      ))}
      {renaming && (
        <Modal title={sx('Rename table', 'تغییر نام جدول')} onClose={() => setRenaming(null)} footer={<><button className="btn" onClick={() => setRenaming(null)}>{sx('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="tablerename-ok" onClick={() => { if (renameTable(renaming.from, renaming.to)) setRenaming(null); else toast('error', sx('Empty or already used name.', 'نام خالی یا تکراری است.')); }}>{sx('Rename', 'تغییر نام')}</button></>}>
          <div className="sx-fc-body">
            <input className="input" autoFocus dir="auto" data-testid="tablerename-input" value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') (document.querySelector('[data-testid=tablerename-ok]') as HTMLElement | null)?.click(); }} />
            <p className="hint">{sx('Relations follow the new name. Saved queries, dashboards and apps that mention the old name must be edited by hand.', 'رابطه‌ها نام جدید را دنبال می‌کنند. کوئری‌ها، داشبوردها و اپ‌هایی که نام قدیمی را دارند باید دستی اصلاح شوند.')}</p>
          </div>
        </Modal>
      )}
    </aside>
  );
}

function compareCells(a: Cell, b: Cell, dir: 1 | -1): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1; // nulls always last
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return (a - b) * dir;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }) * dir;
}

function Datasheet({ table }: { table: Table }) {
  const t = useT();
  const fmt = useFmt();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<{ row: number; col: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sx = useSx();
  const [filters, setFilters] = useState<ColFilter[]>([]);
  const [addingFilter, setAddingFilter] = useState<number | null>(null);
  const [profileCol, setProfileCol] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const depth = useUndoDepth();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable) return;
      if (e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); undoData(); }
      else if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) { e.preventDefault(); redoData(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [frOpen, setFrOpen] = useState(false);
  const [rsOpen, setRsOpen] = useState(false);
  const [rcOpen, setRcOpen] = useState(false);
  const [vdOpen, setVdOpen] = useState(false);
  const [goto, setGoto] = useState<number | null>(null);
  const [verOpen, setVerOpen] = useState(false);
  const allTables = useStore((s) => s.tables);
  const allRelations = useStore((s) => s.relations);
  const subs = useMemo(() => subLinks(allTables, allRelations, table), [allTables, allRelations, table]);
  const [subOpen, setSubOpen] = useState<Set<number>>(new Set());
  useEffect(() => { setSubOpen(new Set()); }, [table.name]);
  const [piOpen, setPiOpen] = useState(false);
  const [resOpen, setResOpen] = useState(false);
  const [ygOpen, setYgOpen] = useState(false);
  const [ckOpen, setCkOpen] = useState(false);
  const [tpOpen, setTpOpen] = useState(false);
  const [rkOpen, setRkOpen] = useState(false);
  const hasRisk = useMemo(() => findRiskTables(allTables).length > 0, [allTables]);
  const [beOpen, setBeOpen] = useState(false);
  const [clOpen, setClOpen] = useState(false);
  const [dsOpen, setDsOpen] = useState(false);
  const [mdOpen, setMdOpen] = useState(false);
  const hasMd = useStore((x) => x.relations.some((r) => !r.off && ends(r) && (ends(r)!.parent.table === table.name || ends(r)!.child.table === table.name)));
  const legacyCf = useMemo(() => loadCf(table.name), [table.name]); // colours an older version kept in this browser
  const cf: DataCf = table.cf ?? legacyCf;
  const cfView = useMemo(() => (cf.rules.length || cf.scales.length ? { rules: cf.rules, ranges: scaleRanges(cf, table.columns.map((c) => c.name), table.rows) } : undefined), [cf, table.columns, table.rows]);
  const hasBudget = useMemo(() => findBudgetTables(allTables).length > 0, [allTables]);
  const hasTasks = useMemo(() => findProjectTables(allTables).tasks.length > 0, [allTables]);
  const hasOkr = useMemo(() => { const f = findOkrTables(allTables); return f.krs.length > 0 && f.checkins.length > 0; }, [allTables]);
  const hasPlan = useMemo(() => { const f = findPlanTables(allTables); return f.items.length > 0 && f.plan.length > 0; }, [allTables]);
  const recState = useRecorder();
  const [pasteOpen, setPasteOpen] = useState(false);
  // a different table or changed structure invalidates filters, selection and profile
  const shape = table.name + '|' + table.columns.map((c) => c.name).join('\u0001');
  useEffect(() => { setFilters([]); setProfileCol(null); setAddingFilter(null); }, [shape]);
  useEffect(() => { setPicked(new Set()); }, [table.name, table.rows.length]);

  // Indices of rows to show, after search and sort. Source rows are never reordered.
  const order = useMemo(() => {
    let idx: number[] = [];
    const q = deferredSearch.trim().toLowerCase();
    if (q === '') idx = table.rows.map((_, i) => i);
    else {
      for (let i = 0; i < table.rows.length; i++) {
        const r = table.rows[i];
        for (let c = 0; c < r.length; c++) {
          const v = r[c];
          if (v !== null && foldLetters(displayCell(v, table.columns[c].type)).includes(foldLetters(q))) {
            idx.push(i);
            break;
          }
        }
      }
    }
    if (filters.length) idx = idx.filter((i) => rowMatches(table.rows[i], table.columns, filters));
    if (sort) {
      const { col, dir } = sort;
      idx.sort((a, b) => compareCells(table.rows[a][col], table.rows[b][col], dir) || a - b);
    }
    return idx;
  }, [table.rows, table.columns, deferredSearch, sort, filters]);

  const pages = Math.max(1, Math.ceil(order.length / PAGE_SIZE));
  const cur = Math.min(page, pages - 1);
  const slice = order.slice(cur * PAGE_SIZE, cur * PAGE_SIZE + PAGE_SIZE);
  // jump to a row asked for by a dialog (e.g. validation): show its page, select it, scroll it into view
  useEffect(() => {
    if (goto === null) return;
    const at = order.indexOf(goto);
    if (at < 0) { setFilters([]); setSearch(''); return; } // hidden by a filter: clear it, the effect runs again
    const pg = Math.floor(at / PAGE_SIZE);
    if (pg !== cur) { setPage(pg); return; }
    setPicked(new Set([goto]));
    const el = scrollRef.current?.querySelector(`tr[data-ri="${goto}"]`);
    el?.scrollIntoView({ block: 'center' });
    setGoto(null);
  }, [goto, order, cur]);

  useEffect(() => {
    if (page > pages - 1) setPage(pages - 1);
  }, [page, pages]);

  const toggleSort = (col: number) =>
    setSort((s) => (!s || s.col !== col ? { col, dir: 1 } : s.dir === 1 ? { col, dir: -1 } : null));

  const onAddRow = () => {
    const idx = addRow(table.name);
    setSearch('');
    setSort(null);
    setPage(Math.floor(idx / PAGE_SIZE));
    setEditing({ row: idx, col: 0 });
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    });
  };

  const [sqlOpen, setSqlOpen] = useState(false);
  const exportTable = (kind: 'csv' | 'json') => {
    const cols = table.columns.map((c) => c.name);
    // Booleans are exported as true/false rather than 1/0 so they stay readable.
    const rows = table.rows.map((r) =>
      r.map((v, c) => (table.columns[c].type === 'boolean' && v !== null ? displayCell(v, 'boolean') : v)),
    );
    const base = safeFileName(table.name);
    if (kind === 'csv') downloadText(`${base}.csv`, toCsv(cols, rows), 'text/csv');
    else downloadText(`${base}.json`, toJson(cols, rows), 'application/json');
  };

  const photosRef = useRef<HTMLInputElement>(null);
  const onPhotos = async (e: { target: HTMLInputElement }) => {
    const files: File[] = Array.from(e.target.files ?? []);
    e.target.value = '';
    const imgCol = table.columns.findIndex((c) => c.type === 'image');
    if (!files.length || imgCol < 0) return;
    const key = bestKeyColumn(table.columns, table.rows, files.map((f) => baseName(f.name)));
    if (!key) {
      toast('error', t('img.nomatch'), 6000);
      return;
    }
    const byKey = new Map<string, number[]>();
    table.rows.forEach((r, i) => {
      const v = r[key.col];
      if (v === null) return;
      const k = String(v).trim().toLowerCase();
      byKey.set(k, [...(byKey.get(k) ?? []), i]);
    });
    let done = 0;
    for (const f of files) {
      const rows = byKey.get(baseName(f.name));
      if (!rows) continue;
      const url = await fileToDataUrl(f);
      if (!url) continue;
      for (const r of rows) if (updateCell(table.name, r, imgCol, url)) done++;
    }
    toast(done ? 'success' : 'error', t('img.bulkDone', { n: fmt(done), key: table.columns[key.col].name }), 6000);
  };

  const commit = useCallback(
    (row: number, col: number, text: string): boolean => {
      const ok = updateCell(table.name, row, col, text);
      if (!ok) { const why = cellProblem(table.name, row, col, text); if (why) { toast('error', why); return false; } }
      if (!ok) toast('error', t('cell.invalid', { type: t(`type.${table.columns[col].type}`) }));
      return ok;
    },
    [table.name, table.columns, t],
  );

  return (
    <section className="sheet-pane">
      <div className="sheet-toolbar">
        <h3 dir="auto">{table.name}</h3>
        <div className="search">
          <Icon name="search" size={15} />
          <input
            className="input sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder={t('sheet.search')}
            aria-label={t('sheet.search')}
          />
        </div>
        <span className="spacer" />
        {picked.size > 0 && (
          <>
            <button className="btn sm" data-testid="rows-dup" onClick={() => { duplicateRows(table.name, [...picked]); setPicked(new Set()); }}>{sx(`Duplicate ${picked.size}`, `کپی ${fmt(picked.size)} سطر`)}</button>
            <button className="btn sm danger" data-testid="rows-del" onClick={() => askConfirm({ title: sx('Delete rows', 'حذف سطرها'), message: sx(`Delete ${picked.size} selected rows?`, `${fmt(picked.size)} سطر انتخاب‌شده حذف شود؟`), confirmLabel: sx('Delete', 'حذف'), danger: true, onConfirm: () => { closeConfirm(); deleteRows(table.name, [...picked]); } })}>{sx(`Delete ${picked.size}`, `حذف ${fmt(picked.size)} سطر`)}</button>
          </>
        )}
        {table.columns.some((c) => c.type === 'image') && <input ref={photosRef} type="file" accept="image/*" multiple hidden data-testid="photos-input" onChange={onPhotos} />}
        <RibbonTab id="data-home" label={sx('Table', 'جدول')} order={10}>
          <RibbonGroup label={sx('Rows', 'سطرها')}>
            <RibbonBtn icon="rowPlus" label={t('sheet.addRow')} onClick={onAddRow} />
            <RibbonBtn icon="copy" label={sx('Paste rows', 'چسباندن سطر')} data-testid="data-paste" onClick={() => setPasteOpen(true)} />
            {table.columns.some((c) => c.type === 'image') && <RibbonBtn icon="upload" label={t('img.bulk')} data-testid="photos-bulk" title={t('img.bulkHint')} onClick={() => photosRef.current?.click()} />}
          </RibbonGroup>
          <RibbonGroup label={sx('Edit', 'ویرایش')}>
            <RibbonBtn glyph="↶" label={sx('Undo', 'واگرد')} data-testid="data-undo" disabled={depth.undo === 0} title="Ctrl+Z" onClick={() => undoData()} />
            <RibbonBtn glyph="↷" label={sx('Redo', 'ازنو')} data-testid="data-redo" disabled={depth.redo === 0} title="Ctrl+Y" onClick={() => redoData()} />
            <RibbonBtn icon="search" label={sx('Find & replace', 'جایگزینی')} data-testid="data-fr" onClick={() => setFrOpen(true)} />
          </RibbonGroup>
          <RibbonGroup label={sx('View', 'نمایش')}>
            <RibbonBtn icon="filter" label={sx('Filter', 'فیلتر')} data-testid="data-filter" onClick={() => setAddingFilter(0)} />
            <RibbonBtn icon="palette" label={sx('Colours…', 'رنگ‌ها…')} data-testid="data-colors" onClick={() => setClOpen(true)} />
          </RibbonGroup>
        </RibbonTab>
        <RibbonTab id="data-clean" label={sx('Clean', 'پاک‌سازی')} order={20}>
          <RibbonGroup label={sx('Fix the data', 'درست‌کردن داده')}>
            <RibbonBtn icon="layers" label={sx('Remove duplicates', 'حذف تکراری‌ها')} data-testid="data-dedupe" onClick={() => dedupeAction(table, sx, fmt)} />
            <RibbonBtn icon="check" label={sx('Validate…', 'اعتبارسنجی…')} data-testid="data-validate" onClick={() => setVdOpen(true)} />
            <RibbonBtn icon="pivot" label={sx('Reshape…', 'تغییر شکل…')} data-testid="data-reshape" onClick={() => setRsOpen(true)} />
          </RibbonGroup>
          <RibbonGroup label={sx('Repeat later', 'تکرار برای بعد')}>
            <RibbonBtn icon="reset" label={recState.on ? `● ${sx('Recording', 'در حال ضبط')} (${recState.steps.length})` : sx('Recipes…', 'دستورکار…')} data-testid="data-recipe" onClick={() => setRcOpen(true)} />
          </RibbonGroup>
        </RibbonTab>
        <RibbonTab id="data-design" label={sx('Design', 'طراحی')} order={30}>
          <RibbonGroup label={sx('Table', 'جدول')}>
            <RibbonBtn icon="edit" label={`${hasDesign(table) ? '● ' : ''}${sx('Design…', 'طراحی…')}`} data-testid="data-design" onClick={() => setDsOpen(true)} />
            <RibbonBtn icon="clock" label={sx('Versions…', 'نسخه‌ها…')} data-testid="data-versions" onClick={() => setVerOpen(true)} />
            {hasMd && <RibbonBtn icon="relations" label={sx('Master–detail…', 'اصلی–جزئی…')} data-testid="data-masterdetail" onClick={() => setMdOpen(true)} />}
          </RibbonGroup>
          {(hasBudget || hasRisk || hasTasks || hasOkr || hasPlan) && (
            <RibbonGroup label={sx('Plans and follow-up', 'برنامه و پیگیری')}>
              {hasBudget && <RibbonBtn icon="kpi" label={sx('Monthly actuals…', 'عملکرد ماهانه…')} data-testid="data-budget" onClick={() => setBeOpen(true)} />}
              {hasRisk && <RibbonBtn icon="alert" label={sx('Risks…', 'ریسک‌ها…')} data-testid="data-risk" onClick={() => setRkOpen(true)} />}
              {hasTasks && <RibbonBtn icon="check" label={sx('Update progress…', 'به‌روزرسانی پیشرفت…')} data-testid="data-taskprog" onClick={() => setTpOpen(true)} />}
              {hasOkr && <RibbonBtn icon="kpi" label={sx('Check-in…', 'ثبت پیشرفت…')} data-testid="data-checkin" onClick={() => setCkOpen(true)} />}
              {hasPlan && <RibbonBtn icon="chartBar" label={sx('Monthly results…', 'نتایج ماهانه…')} data-testid="data-results" onClick={() => setResOpen(true)} />}
              {hasPlan && <RibbonBtn icon="table" label={sx('Year grid…', 'جدول سالانه…')} data-testid="data-yeargrid" title={sx('Plan and results of the whole year in one grid; paste from Excel', 'برنامه و عملکرد کل سال در یک جدول؛ چسباندن از اکسل')} onClick={() => setYgOpen(true)} />}
              {hasPlan && <RibbonBtn icon="note" label={sx('Plan item…', 'قلم برنامه…')} data-testid="data-planitem" onClick={() => setPiOpen(true)} />}
            </RibbonGroup>
          )}
        </RibbonTab>
        <RibbonTab id="data-export" label={sx('Export', 'خروجی')} order={40}>
          <RibbonGroup label={sx('Save this table as', 'ذخیرهٔ این جدول به‌صورت')}>
            <RibbonBtn icon="download" label="CSV" onClick={() => exportTable('csv')} />
            <RibbonBtn icon="download" label="JSON" onClick={() => exportTable('json')} />
            <RibbonBtn icon="download" label="SQL" data-testid="table-sql" onClick={() => setSqlOpen(true)} />
          </RibbonGroup>
        </RibbonTab>
        {sqlOpen && <SqlExportDialog only={table.name} onClose={() => setSqlOpen(false)} />}
        {mdOpen && <MasterDetailDialog table={table.name} onClose={() => setMdOpen(false)} />}
        {dsOpen && <TableDesignDialog table={table} onClose={() => setDsOpen(false)} />}
        {clOpen && <ColorsDialog table={table} onClose={() => setClOpen(false)} />}
        {beOpen && <BudgetEntryDialog tables={allTables} onClose={() => setBeOpen(false)} />}
        {rkOpen && <RiskDialog tables={allTables} onClose={() => setRkOpen(false)} />}
        {tpOpen && <TaskProgressDialog tables={allTables} onClose={() => setTpOpen(false)} />}
        {ckOpen && <CheckinDialog tables={allTables} onClose={() => setCkOpen(false)} />}
        {resOpen && <ResultsDialog tables={allTables} onClose={() => setResOpen(false)} />}
        {ygOpen && <YearGridDialog tables={allTables} onClose={() => setYgOpen(false)} />}
        {piOpen && <PlanItemDialog tables={allTables} onClose={() => setPiOpen(false)} />}
        {vdOpen && <ValidateDialog table={table} onClose={() => setVdOpen(false)} onGoto={(row) => setGoto(row)} />}
        {verOpen && <VersionsDialog tables={allTables} table={table} onClose={() => setVerOpen(false)} />}
        {rcOpen && <RecipeDialog table={table} onClose={() => setRcOpen(false)} />}
        {rsOpen && <ReshapeDialog table={table} onClose={() => setRsOpen(false)} />}
        {frOpen && <FindReplaceDialog table={table} onClose={() => setFrOpen(false)} />}
        {pasteOpen && <PasteDialog table={table} onClose={() => setPasteOpen(false)} />}
      </div>
      <FilterBar table={table} filters={filters} onChange={(f) => { setFilters(f); setPage(0); }} adding={addingFilter} setAdding={setAddingFilter} />

      <div className="sheet-scroll" ref={scrollRef}>
        <table className="sheet">
          <thead>
            <tr>
              <th className="rownum">
                <input type="checkbox" aria-label={sx('Select all rows', 'انتخاب همهٔ سطرها')} data-testid="rows-all" checked={slice.length > 0 && slice.every((r) => picked.has(r))} onChange={(e) => setPicked((p) => { const n = new Set(p); for (const r of slice) e.target.checked ? n.add(r) : n.delete(r); return n; })} />
              </th>
              {table.columns.map((c, ci) => (
                <th key={ci}>
                  <div className="th-in">
                    <button className="sort" onClick={() => toggleSort(ci)} title={t('sheet.sort')}>
                      <span dir="auto">{c.name}</span>
                      {sort?.col === ci && <Icon name={sort.dir === 1 ? 'sortAsc' : 'sortDesc'} size={14} />}
                    </button>
                    <ColumnMenu table={table} col={ci} onSort={(dir) => setSort({ col: ci, dir })} onProfile={() => setProfileCol(ci)} onFilter={() => setAddingFilter(ci)} />
                    <TypeSelect
                      value={c.type}
                      onChange={(type) => {
                        const lost = changeColumnType(table.name, ci, type);
                        if (lost > 0) toast('info', t('col.lost', { n: fmt(lost) }), 5000);
                      }}
                    />
                  </div>
                </th>
              ))}
              <th className="addcol-th">
                <AddColumn table={table.name} />
              </th>
            </tr>
          </thead>
          <tbody>
            {slice.map((ri) => (
              <Fragment key={ri}>
              <SheetRow
                table={table}
                subs={subs.length}
                subOpen={subOpen.has(ri)}
                onSub={() => setSubOpen((p) => { const n = new Set(p); if (n.has(ri)) n.delete(ri); else n.add(ri); return n; })}
                cf={cfView}
                ri={ri}
                editingCol={editing && editing.row === ri ? editing.col : -1}
                onEdit={setEditing}
                onCommit={commit}
                checked={picked.has(ri)}
                onCheck={(on) => setPicked((p) => { const n = new Set(p); if (on) n.add(ri); else n.delete(ri); return n; })}
              />
              {subOpen.has(ri) && (
                <tr className="subrow" data-testid="sub-panel">
                  <td colSpan={table.columns.length + 2}><SubPanel parent={table} row={ri} subs={subs} /></td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {order.length === 0 && (
          <div className="results-empty" style={{ padding: 40 }}>
            {table.rows.length === 0 ? t('sheet.noRows') : t('sheet.noMatch')}
          </div>
        )}
      </div>

      {profileCol !== null && <ProfileDrawer table={table} col={profileCol} onClose={() => setProfileCol(null)} />}
      <div className="sheet-foot">
        <span>
          {deferredSearch.trim() || filters.length
            ? t('sheet.matching', { n: fmt(order.length), total: fmt(table.rows.length) })
            : t('sheet.count', { n: fmt(table.rows.length) })}
        </span>
        <span className="spacer" />
        <button className="btn sm icon-only" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label={t('common.prev')}>
          <Icon name="chevronLeft" size={15} className="flip" />
        </button>
        <span>{t('common.pageOf', { page: fmt(cur + 1), pages: fmt(pages) })}</span>
        <button className="btn sm icon-only" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label={t('common.next')}>
          <Icon name="chevronRight" size={15} className="flip" />
        </button>
      </div>
    </section>
  );
}

const SheetRow = memo(function SheetRow({
  table,
  cf,
  ri,
  editingCol,
  onEdit,
  onCommit,
  checked,
  onCheck,
  subs = 0,
  subOpen = false,
  onSub,
}: {
  /** number of child tables (relations); the row gets a button that opens them underneath */
  subs?: number;
  subOpen?: boolean;
  onSub?: () => void;
  checked: boolean;
  onCheck: (on: boolean) => void;
  cf?: { rules: DataCf['rules']; ranges: ReturnType<typeof scaleRanges> };
  table: Table;
  ri: number;
  editingCol: number;
  onEdit: (e: { row: number; col: number } | null) => void;
  onCommit: (row: number, col: number, text: string) => boolean;
}) {
  const t = useT();
  const fmtN = useFmt();
  const row = table.rows[ri];
  return (
    <tr data-ri={ri}>
      <td className="rownum">
        <input type="checkbox" className="rowck" aria-label={t('sheet.deleteRow')} data-testid="row-check" checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        {subs > 0 && (
          <button className="btn ghost icon-only sm" data-testid="sub-toggle" aria-expanded={subOpen} title={t('sheet.related')} aria-label={t('sheet.related')} onClick={onSub}>{subOpen ? '▾' : '▸'}</button>
        )}
        <span className="rn">{ri + 1}</span>
        <button
          className="btn ghost danger icon-only sm rm"
          style={{ display: undefined }}
          title={t('sheet.deleteRow')}
          aria-label={t('sheet.deleteRow')}
          onClick={() =>
            askConfirm({
              title: t('row.deleteTitle'),
              message: t('row.deleteMsg', { n: fmtN(ri + 1) }),
              confirmLabel: t('common.delete'),
              danger: true,
              onConfirm: () => {
                closeConfirm();
                deleteRow(table.name, ri);
              },
            })
          }
        >
          <Icon name="trash" size={13} />
        </button>
      </td>
      {table.columns.map((c, ci) => {
        const v = row[ci];
        if (c.type === 'file') {
          return (
            <td key={ci}>
              <AttachCell table={table} row={ri} col={ci} value={v} />
            </td>
          );
        }
        if (c.type === 'image') {
          return (
            <td key={ci}>
              <ImageCell
                value={v}
                onPick={(url) => onCommit(ri, ci, url)}
                onClear={() => onCommit(ri, ci, '')}
              />
            </td>
          );
        }
        if (editingCol === ci) {
          return (
            <td key={ci}>
              <CellEditor
                initial={displayCell(v, c.type)}
                numeric={c.type === 'integer' || c.type === 'real'}
                mask={c.spec?.mask}
                onDone={(text, move) => {
                  if (text !== null && !onCommit(ri, ci, text)) return false;
                  onEdit(move && ci + 1 < table.columns.length ? { row: ri, col: ci + 1 } : null);
                  return true;
                }}
              />
            </td>
          );
        }
        const numeric = c.type === 'integer' || c.type === 'real';
        const tone = cf ? toneFor(cf.rules, c.name, v) : null;
        const rg = cf && !tone ? cf.ranges.get(c.name) : undefined;
        const bg = rg ? scaleColor(rg.kind, v, rg.min, rg.max) : null;
        const cls = ['cell', numeric ? 'num' : '', tone ? `cf-${tone}` : '', v === null ? 'null' : '', c.type === 'boolean' && v !== null ? (v === 1 ? 'bool-true' : 'bool-false') : '']
          .filter(Boolean)
          .join(' ');
        return (
          <td key={ci}>
            <span
              className={cls}
              style={bg ? { background: bg, borderRadius: 4 } : undefined}
              tabIndex={0}
              onDoubleClick={() => onEdit({ row: ri, col: ci })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'F2') onEdit({ row: ri, col: ci });
              }}
              title={v === null ? undefined : displayCell(v, c.type)}
            >
              {v === null ? '' : displayCell(v, c.type)}
            </span>
          </td>
        );
      })}
    </tr>
  );
});

/** The related rows of the child tables, under one row (read-only; "Open table" goes to the child table to edit). */
function SubPanel({ parent, row, subs }: { parent: Table; row: number; subs: Sub[] }) {
  const t = useT();
  const fmtN = useFmt();
  return (
    <div className="subpanel" style={{ padding: '6px 12px 10px 28px', display: 'grid', gap: 10 }}>
      {subs.map((sb, i) => {
        const { rows, total } = subRows(parent, row, sb);
        const cols = sb.child.columns.slice(0, 8);
        return (
          <div key={i} data-testid="sub-child">
            <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 4 }}>
              <strong dir="auto">{sb.child.name}</strong>
              <span className="hint" data-testid="sub-count">{t('sheet.relatedCount', { n: fmtN(total) })}</span>
              <button className="btn ghost sm" onClick={() => selectTable(sb.child.name)}>{t('sheet.openTable')}</button>
            </div>
            {total === 0 ? <div className="hint">{t('sheet.relatedNone')}</div> : (
              <table className="sheet" style={{ width: 'auto' }}>
                <thead><tr>{cols.map((c, ci) => <th key={ci}><span dir="auto">{c.name}</span></th>)}</tr></thead>
                <tbody>
                  {rows.map((ri) => (
                    <tr key={ri}>{cols.map((c, ci) => { const v = sb.child.rows[ri][ci]; return <td key={ci}><span className={`cell${c.type === 'integer' || c.type === 'real' ? ' num' : ''}`} dir="auto">{v === null ? '' : displayCell(v, c.type)}</span></td>; })}</tr>
                  ))}
                </tbody>
              </table>
            )}
            {total > rows.length && <div className="hint">{t('sheet.relatedMore', { n: fmtN(total - rows.length) })}</div>}
          </div>
        );
      })}
    </div>
  );
}

function CellEditor({
  initial,
  numeric,
  mask,
  onDone,
}: {
  initial: string;
  numeric: boolean;
  /** Input mask of the column: the text is formatted while typing. */
  mask?: string;
  /** text === null means cancel. Return false to keep editing (invalid value). */
  onDone: (text: string | null, moveNext: boolean) => boolean;
}) {
  const [text, setText] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const finished = useRef(false);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  const finish = (value: string | null, move: boolean) => {
    if (finished.current) return;
    const ok = onDone(value, move);
    if (ok) finished.current = true;
    else setInvalid(true);
  };

  return (
    <input
      ref={ref}
      className={`cell-edit${invalid ? ' invalid' : ''}`}
      value={text}
      dir={numeric ? 'ltr' : 'auto'}
      placeholder={mask ? maskExample(mask) : undefined}
      onChange={(e) => {
        setText(mask ? formatMask(mask, e.target.value) : e.target.value);
        setInvalid(false);
      }}
      onBlur={() => {
        if (invalid) finish(null, false);
        else finish(text, false);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(text, false);
        else if (e.key === 'Escape') finish(null, false);
        else if (e.key === 'Tab' && !e.shiftKey) {
          e.preventDefault();
          finish(text, true);
        }
      }}
    />
  );
}

function readDataUrl(f: File): Promise<string | null> {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(typeof r.result === 'string' ? r.result : null);
    r.onerror = () => res(null);
    r.readAsDataURL(f);
  });
}

/** Cell of an attachment column: "📎 n" opens a small panel to add, download and remove files. */
function AttachCell({ table, row, col, value }: { table: Table; row: number; col: number; value: Cell }) {
  const t = useT();
  const fa = useStore((s) => s.lang) === 'fa';
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const inp = useRef<HTMLInputElement>(null);
  const names = parseNames(value);
  const L = (en: string, faText: string) => (fa ? faText : en);
  const msg: Record<string, string> = {
    too_big: L(`File is larger than ${humanSize(ATTACH_MAX_BYTES)}.`, `حجم فایل بیشتر از ${humanSize(ATTACH_MAX_BYTES)} است.`),
    too_many: L(`At most ${ATTACH_MAX_FILES} files per cell.`, `در هر خانه حداکثر ${ATTACH_MAX_FILES} فایل.`),
    bad_col: L('This is not an attachment column.', 'این ستون پیوست نیست.'),
    bad_cell: L('Cell not found.', 'خانه پیدا نشد.'),
  };
  async function add(list: FileList | null) {
    if (!list || !list.length) return;
    const out: NewFile[] = [];
    for (const f of Array.from(list)) {
      if (f.size > ATTACH_MAX_BYTES) { toast('error', `${f.name}: ${msg.too_big}`); return; }
      const data = await readDataUrl(f);
      if (!data) { toast('error', `${f.name}: ${L('could not be read.', 'خوانده نشد.')}`); return; }
      out.push({ name: f.name, type: f.type || 'application/octet-stream', data, size: f.size });
    }
    const err = attachFiles(table.name, row, col, out);
    if (err) toast('error', msg[err]);
  }
  function download(n: string) {
    const f = table.files?.[n];
    if (!f) return;
    const a = document.createElement('a');
    a.href = f.data;
    a.download = n;
    a.click();
  }
  return (
    <span className="attach-cell">
      <input ref={inp} type="file" multiple hidden data-testid="attach-input" onChange={(e) => { const l = e.target.files; void add(l).then(() => { e.target.value = ''; }); }} />
      <button
        ref={btn}
        className="btn ghost sm"
        data-testid="attach-btn"
        onClick={() => {
          const r = btn.current?.getBoundingClientRect();
          if (r) setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - 300)), y: r.bottom + 4 });
          setOpen((o) => !o);
        }}
        title={names.join('، ') || t('type.file')}
      >
        📎 {names.length || ''}
      </button>
      {open &&
        createPortal(
          <div className="attach-pop" data-testid="attach-pop" style={{ left: pos.x, top: pos.y }} role="dialog">
            {names.length === 0 && <div className="muted">{L('No files yet.', 'هنوز فایلی نیست.')}</div>}
            {names.map((n) => (
              <div key={n} className="attach-row">
                <button className="btn ghost sm" data-testid="attach-download" disabled={!table.files?.[n]} onClick={() => download(n)} title={table.files?.[n] ? L('Download', 'دانلود') : L('Name only — the file itself was not stored', 'فقط نام — خود فایل ذخیره نشده')}>⬇ {n}</button>
                <span className="muted">{table.files?.[n] ? humanSize(fileBytes(table.files[n])) : ''}</span>
                <button className="btn ghost icon-only sm" data-testid="attach-remove" onClick={() => detachFile(table.name, row, col, n)} aria-label={L('Remove', 'حذف')}>
                  <Icon name="x" size={12} />
                </button>
              </div>
            ))}
            <div className="row" style={{ gap: 6, marginTop: 6 }}>
              <button className="btn sm" data-testid="attach-add" disabled={names.length >= ATTACH_MAX_FILES} onClick={() => inp.current?.click()}>
                <Icon name="upload" size={13} /> {L('Add file', 'افزودن فایل')}
              </button>
              <button className="btn ghost sm" onClick={() => setOpen(false)}>{L('Close', 'بستن')}</button>
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}

function ImageCell({ value, onPick, onClear }: { value: Cell; onPick: (url: string) => void; onClear: () => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <span className="img-cell">
      <input
        ref={ref}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          const url = await fileToDataUrl(f);
          if (url) onPick(url);
          else toast('error', t('img.bad'));
        }}
      />
      {typeof value === 'string' && value ? (
        <>
          <img src={value} alt="" className="img-thumb" onClick={() => ref.current?.click()} title={t('img.replace')} />
          <button className="btn ghost icon-only sm" onClick={onClear} aria-label={t('img.remove')} title={t('img.remove')}>
            <Icon name="x" size={12} />
          </button>
        </>
      ) : (
        <button className="btn ghost sm" onClick={() => ref.current?.click()}>
          <Icon name="upload" size={13} />
          {t('img.add')}
        </button>
      )}
    </span>
  );
}

function AddColumn({ table }: { table: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<ColType>('text');
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const go = () => {
    if (addColumn(table, name, type)) {
      setOpen(false);
      setName('');
      setType('text');
    } else toast('error', t('col.badName'));
  };
  if (!open)
    return (
      <button
        className="btn ghost sm"
        data-testid="add-col"
        onClick={(e) => {
          // the form is a floating card kept inside the window, so it never depends on the grid's horizontal scroll
          const r = e.currentTarget.getBoundingClientRect();
          const w = Math.min(340, window.innerWidth - 16);
          const rtl = document.documentElement.dir === 'rtl';
          const left = Math.max(8, Math.min(rtl ? r.right - w : r.left, window.innerWidth - w - 8));
          setPos({ top: Math.min(r.bottom + 4, Math.max(8, window.innerHeight - 140)), left });
          setOpen(true);
        }}
      >
        <Icon name="rowPlus" size={14} />
        {t('col.add')}
      </button>
    );
  return (
    <div className="addcol-pop" data-testid="add-col-form" style={{ top: pos.top, left: pos.left }}>
      <input
        className="input sm"
        autoFocus
        dir="auto"
        value={name}
        placeholder={t('col.name')}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') go();
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      <TypeSelect value={type} onChange={setType} chip={false} />
      <button className="btn primary sm" data-testid="add-col-ok" onClick={go}>
        OK
      </button>
      <button className="btn ghost sm" onClick={() => setOpen(false)} aria-label="Cancel">
        <Icon name="x" size={13} />
      </button>
    </div>
  );
}
