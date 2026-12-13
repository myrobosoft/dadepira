import { useMemo, useRef, useState } from 'react';
import { Modal } from './ui';
import { filesToDrafts } from './projectIO';
import { combineTables, folderDataFiles, matchLabel } from '../core/combineTables';
import { draftToTableAsync } from '../core/importers';
import type { ImportDraft } from '../core/importers';
import type { Table } from '../core/types';
import { addTables, toast } from '../store/actions';
import { useFmt } from '../i18n';
import { useSx } from './sheet/sxText';

interface Item { label: string; table: Table; on: boolean }

/** Stack several files (or Excel sheets) with the same or similar headers into one table. */
export function CombineDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const pick = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState(s('combined', 'ترکیبی'));
  const [mode, setMode] = useState<'union' | 'common'>('union');
  const [withSrc, setWithSrc] = useState(true);
  const [srcName, setSrcName] = useState(s('Source file', 'فایل منبع'));
  const [busy, setBusy] = useState(false);
  const [pat, setPat] = useState('');
  const dirPick = useRef<HTMLInputElement>(null);

  const load = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    try {
      const drafts: ImportDraft[] = await filesToDrafts(files);
      const add: Item[] = [];
      for (const d of drafts) add.push({ label: d.fileName.replace(/\.(csv|txt|tsv|json)$/i, ''), table: await draftToTableAsync(d, d.name), on: true });
      // the same file picked twice would double its rows
      const sig = (i: Item) => i.label + '|' + i.table.rows.length + '|' + i.table.columns.map((c) => c.name).join(',');
      const have = new Set(items.map(sig));
      const fresh = add.filter((i) => !have.has(sig(i)) && have.add(sig(i)));
      if (fresh.length < add.length) toast('info', s('Skipped a file that is already in the list.', 'فایلی که قبلاً در فهرست بود نادیده گرفته شد.'));
      setItems((cur) => [...cur, ...fresh]);
    } finally {
      setBusy(false);
    }
  };

  const chosen = useMemo(() => items.filter((i) => i.on), [items]);
  const res = useMemo(() => (chosen.length ? combineTables(chosen.map((i) => ({ label: i.label, table: i.table })), { name, mode, sourceColumn: withSrc ? srcName : '' }) : null), [chosen, name, mode, withSrc, srcName]);

  const create = () => {
    if (!res || !name.trim()) return;
    if (!res.table.columns.length) { toast('error', s('The files share no column names; choose “all columns”.', 'فایل‌ها هیچ ستون هم‌نامی ندارند؛ «همهٔ ستون‌ها» را انتخاب کنید.')); return; }
    const [n] = addTables([{ ...res.table, name: name.trim() }]);
    toast('success', s(`Table “${n}” created: ${fmt(res.table.rows.length)} rows from ${chosen.length} file(s).`, `جدول «${n}» ساخته شد: ${fmt(res.table.rows.length)} ردیف از ${chosen.length} فایل.`));
    onClose();
  };

  return (
    <Modal
      title={s('Combine files into one table', 'ترکیب چند فایل در یک جدول')}
      onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="cmb-create" disabled={!res || !name.trim() || busy} onClick={create}>{s('Create table', 'ساخت جدول')}</button></>}
    >
      <div className="col" style={{ gap: 10, minWidth: 520 }} data-testid="cmb-dialog">
        <p className="hint">{s('Choose several Excel/CSV files. Rows are stacked under each other; columns are matched by header name (case, spaces and Arabic/Persian letter variants are ignored), in any order.', 'چند فایل اکسل/CSV انتخاب کنید. ردیف‌ها زیر هم قرار می‌گیرند و ستون‌ها بر اساس نام سرستون جور می‌شوند (حروف بزرگ و کوچک، فاصله و تفاوت ی/ک عربی و فارسی نادیده گرفته می‌شود)، به هر ترتیبی.')}</p>
        <div className="row" style={{ gap: 8 }}>
          <input ref={pick} type="file" multiple hidden accept=".xlsx,.xlsm,.csv,.tsv,.txt,.dat,.xy,.xye,.chi,.jas,.asc,.prn,.json" data-testid="cmb-file" onChange={(e) => { void load(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          <input ref={dirPick} type="file" hidden data-testid="cmb-dir" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} onChange={(e) => { void load(folderDataFiles(Array.from(e.target.files ?? []))); e.target.value = ''; }} />
          <button className="btn" data-testid="cmb-folder" disabled={busy} onClick={() => dirPick.current?.click()}>{s('Add folder…', 'افزودن پوشه…')}</button>
          <button className="btn" data-testid="cmb-pick" disabled={busy} onClick={() => pick.current?.click()}>{busy ? s('Reading…', 'در حال خواندن…') : s('Add files…', 'افزودن فایل…')}</button>
          {items.length > 0 && <button className="btn ghost" onClick={() => setItems([])}>{s('Clear list', 'پاک‌کردن فهرست')}</button>}
        </div>
        {items.length > 1 && (
          <label className="row" style={{ gap: 6, alignItems: 'center' }}>
            <span className="hint">{s('Use only names matching', 'فقط نام‌های مطابق')}</span>
            <input className="input" dir="auto" style={{ width: 200 }} data-testid="cmb-pat" placeholder={s('e.g. Month *  or  Sheet1', 'مثلاً «ماه *» یا «Sheet1»')} value={pat} onChange={(e) => { setPat(e.target.value); setItems((c) => c.map((x) => ({ ...x, on: matchLabel(e.target.value, x.label) }))); }} />
            <span className="hint">{s('text = contains; * and ? are wildcards', 'متن = شامل؛ * و ? جایگزین‌اند')}</span>
          </label>
        )}
        {items.length > 0 && (
          <div style={{ maxHeight: 190, overflow: 'auto' }}>
            <table className="mini-table" data-testid="cmb-list">
              <thead><tr><th></th><th>{s('File / sheet', 'فایل / برگه')}</th><th>{s('Rows', 'ردیف')}</th><th>{s('Columns', 'ستون')}</th><th>{s('Differences', 'تفاوت‌ها')}</th></tr></thead>
              <tbody>
                {items.map((it, i) => {
                  const rep = it.on ? res?.report.perFile[items.slice(0, i).filter((x) => x.on).length] : undefined;
                  return (
                    <tr key={i} style={it.on ? undefined : { opacity: 0.5 }}>
                      <td><input type="checkbox" checked={it.on} aria-label={it.label} onChange={(e) => setItems((c) => c.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)))} /></td>
                      <td dir="auto">{it.label}</td>
                      <td>{fmt(it.table.rows.length)}</td>
                      <td>{it.table.columns.length}</td>
                      <td className="hint" dir="auto">{it.on && rep ? [rep.missing.length ? s(`missing: ${rep.missing.join(', ')}`, `ندارد: ${rep.missing.join('، ')}`) : '', rep.extra.length ? s(`left out: ${rep.extra.join(', ')}`, `کنار گذاشته: ${rep.extra.join('، ')}`) : ''].filter(Boolean).join(' · ') : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <label className="col" style={{ gap: 2 }}><span className="hint">{s('New table name', 'نام جدول جدید')}</span><input className="input" dir="auto" data-testid="cmb-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="col" style={{ gap: 4 }}>
          <label className="row" style={{ gap: 6 }}><input type="radio" name="cmb-mode" checked={mode === 'union'} onChange={() => setMode('union')} />{s('All columns (missing ones stay empty)', 'همهٔ ستون‌ها (جاهای ناموجود خالی می‌ماند)')}</label>
          <label className="row" style={{ gap: 6 }}><input type="radio" name="cmb-mode" data-testid="cmb-common" checked={mode === 'common'} onChange={() => setMode('common')} />{s('Only columns present in every file', 'فقط ستون‌های مشترک همهٔ فایل‌ها')}</label>
        </div>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <label className="row" style={{ gap: 6 }}><input type="checkbox" data-testid="cmb-src" checked={withSrc} onChange={(e) => setWithSrc(e.target.checked)} />{s('Add a column with the file name', 'افزودن ستون نام فایل')}</label>
          {withSrc && <input className="input" dir="auto" style={{ width: 160 }} aria-label={s('Column name', 'نام ستون')} value={srcName} onChange={(e) => setSrcName(e.target.value)} />}
        </div>
        {res && <p className="hint" data-testid="cmb-sum">{s(`Result: ${fmt(res.table.rows.length)} rows × ${res.table.columns.length} columns.`, `نتیجه: ${fmt(res.table.rows.length)} ردیف × ${res.table.columns.length} ستون.`)}</p>}
      </div>
    </Modal>
  );
}
