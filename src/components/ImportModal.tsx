import { useState } from 'react';
import { useSx } from './sheet/sxText';
import { deleteTemplate, loadTemplates, matchTemplate, saveTemplate } from '../core/importTemplates';
import type { ImportTemplate } from '../core/importTemplates';
import { buildCsvDraftAsync, decodeWith, draftToTableAsync, ENCODINGS } from '../core/importers';
import type { ImportDraft } from '../core/importers';
import { uniqueName } from '../core/ids';
import { useFmt, useT } from '../i18n';
import { planAppend } from '../core/appendTable';
import { appendImported, addTables, clearImports, removeDraft, setProgress, toast, updateDraft } from '../store/actions';
import { useStore } from '../store/store';
import { Modal, TypeSelect } from './ui';

const DELIMS: { value: string; key: 'delim.auto' | 'delim.comma' | 'delim.semicolon' | 'delim.tab' | 'delim.pipe' | 'delim.space' }[] = [
  { value: 'auto', key: 'delim.auto' },
  { value: ',', key: 'delim.comma' },
  { value: ';', key: 'delim.semicolon' },
  { value: '\t', key: 'delim.tab' },
  { value: '|', key: 'delim.pipe' },
  { value: ' ', key: 'delim.space' },
];

export function ImportModal() {
  const t = useT();
  const fmt = useFmt();
  const drafts = useStore((s) => s.pendingImports);
  const tables = useStore((s) => s.tables);
  const busy = useStore((s) => s.progress) !== null;
  const [idx, setActive] = useActiveIndex(drafts.length);
  const sx = useSx();
  const [tpls, setTpls] = useState<ImportTemplate[]>(() => loadTemplates());
  const [tplName, setTplName] = useState('');

  if (drafts.length === 0) return null;
  const d = drafts[idx];

  const reparse = async (options: CsvOpts) => {
    if (!d.csv) return;
    try {
      const next = await buildCsvDraftAsync(d.fileName, d.csv.text, options, (p) => setProgress({ label: d.fileName, pct: p }));
      updateDraft(idx, { ...next, csv: keepFile(next), name: d.name, appendTo: d.appendTo });
    } catch {
      toast('error', t('import.err.empty'));
    } finally {
      setProgress(null);
    }
  };

  // a re-read draft must not lose the file it came from
  const keepFile = (next: ImportDraft) => next.csv && { ...next.csv, bytes: d.csv?.bytes, encoding: d.csv?.encoding };

  const reEncode = async (encoding: string) => {
    if (!d.csv?.bytes) return;
    try {
      const next = await buildCsvDraftAsync(d.fileName, decodeWith(d.csv.bytes, encoding), d.csv.options, (p) => setProgress({ label: d.fileName, pct: p }));
      updateDraft(idx, { ...next, csv: next.csv && { ...next.csv, bytes: d.csv.bytes, encoding }, name: d.name, appendTo: d.appendTo });
    } catch {
      toast('error', t('import.err.empty'));
    } finally {
      setProgress(null);
    }
  };

  const taken = tables.map((x) => x.name);
  const finalName = uniqueName(d.name, taken);

  const commit = async () => {
    const taken2 = tables.map((x) => x.name);
    const out = [];
    let appended = 0;
    for (const dr of drafts) {
      const target = dr.appendTo && tables.some((x) => x.name === dr.appendTo) ? dr.appendTo : undefined;
      if (target) {
        const tmp = await draftToTableAsync(dr, '__incoming__', (p) => setProgress({ label: dr.fileName, pct: p }));
        const r = appendImported(target, tmp);
        if (r) {
          appended++;
          toast(r.bad || r.missing.length ? 'info' : 'success', sx(`${r.added} rows added to “${target}”${r.missing.length ? `; empty: ${r.missing.join(', ')}` : ''}${r.extra.length ? `; left out: ${r.extra.join(', ')}` : ''}${r.bad ? `; ${r.bad} values did not fit the column type` : ''}.`, `${r.added} ردیف به «${target}» اضافه شد${r.missing.length ? `؛ خالی ماند: ${r.missing.join('، ')}` : ''}${r.extra.length ? `؛ کنار گذاشته شد: ${r.extra.join('، ')}` : ''}${r.bad ? `؛ ${r.bad} مقدار با نوع ستون نخواند` : ''}.`), 7000);
          continue;
        }
        toast('error', sx(`No column of “${target}” matches this file; it was imported as a new table.`, `هیچ ستونی از «${target}» با این فایل نمی‌خواند؛ به‌صورت جدول جدید وارد شد.`));
      }
      const name = uniqueName(dr.name, taken2);
      taken2.push(name);
      out.push(await draftToTableAsync(dr, name, (p) => setProgress({ label: dr.fileName, pct: p })));
      if (dr.meta && dr.meta.length) {
        // the metadata lines (sample, mass, settings…) are kept as a small key/value table next to the data
        const mname = uniqueName(`${name}_meta`, taken2);
        taken2.push(mname);
        out.push({ name: mname, columns: [{ name: 'key', type: 'text' as const }, { name: 'value', type: 'text' as const }], rows: dr.meta.map((r) => { const c = r.map((x) => (x ?? '').trim()).filter(Boolean); return [c[0] ?? '', c.slice(1).join('; ')]; }).filter((r) => r[0] !== '' || r[1] !== '') });
      }
    }
    setProgress(null);
    if (out.length) addTables(out);
    clearImports();
    if (out.length || !appended) toast('success', t('import.done', { n: fmt(out.length) }));
  };

  const rowsShown = d.raw.slice(0, 8);
  const suggested = d.csv ? matchTemplate(tpls, d.orig ?? d.headers) : null;
  const kept = d.headers.filter((_, i) => !d.skip?.[i]);
  const appendTarget = d.appendTo ? tables.find((x) => x.name === d.appendTo) : undefined;
  const appendPlan = appendTarget ? planAppend(appendTarget, { name: '', columns: d.headers.map((h, i) => ({ name: h, type: d.types[i] })).filter((_, i) => !d.skip?.[i]), rows: [] }) : null;
  const badNames = kept.some((h) => h.trim() === '') || new Set(kept.map((h) => h.trim().toLowerCase())).size !== kept.length || kept.length === 0;

  const applyTemplate = async (tpl: ImportTemplate) => {
    if (!d.csv) return;
    try {
      const next = await buildCsvDraftAsync(d.fileName, d.csv.text, { delimiter: tpl.delimiter, hasHeader: tpl.hasHeader, skipLines: tpl.skipLines, headerRows: tpl.headerRows }, (p) => setProgress({ label: d.fileName, pct: p }));
      const types = next.headers.map((h, i) => tpl.types[tpl.renames?.[h] ?? h] ?? next.types[i]);
      const hasRen = !!tpl.renames && Object.keys(tpl.renames).length > 0;
      const headers = next.headers.map((h) => tpl.renames?.[h] ?? h);
      updateDraft(idx, { ...next, csv: keepFile(next), types, headers, orig: hasRen ? next.headers : undefined, skip: tpl.skips?.length ? next.headers.map((h) => tpl.skips!.includes(h)) : undefined, name: d.name, appendTo: d.appendTo });
      toast('success', sx(`Template “${tpl.name}” applied.`, `قالب «${tpl.name}» اعمال شد.`));
    } catch {
      toast('error', t('import.err.empty'));
    } finally {
      setProgress(null);
    }
  };
  const saveAsTemplate = () => {
    if (!d.csv || !tplName.trim()) return;
    const lay = d.csv.layout ?? { skip: 0, headerRows: 1 };
    const types: Record<string, ImportTemplate['types'][string]> = {};
    const orig = d.orig ?? d.headers;
    const renames: Record<string, string> = {};
    orig.forEach((o, i) => { if (d.headers[i] !== o) renames[o] = d.headers[i]; });
    d.headers.forEach((h, i) => { types[h] = d.types[i]; });
    const skips = orig.filter((_, i) => d.skip?.[i]);
    setTpls(saveTemplate({ name: tplName.trim(), delimiter: d.csv.options.delimiter === 'auto' ? d.csv.detectedDelimiter : d.csv.options.delimiter, hasHeader: d.csv.options.hasHeader, skipLines: lay.skip, headerRows: lay.headerRows, headers: orig, types, renames, skips }));
    toast('success', sx(`Template “${tplName.trim()}” saved.`, `قالب «${tplName.trim()}» ذخیره شد.`));
    setTplName('');
  };

  return (
    <Modal
      title={t('import.title')}
      onClose={clearImports}
      footer={
        <>
          <button className="btn" onClick={clearImports}>
            {t('common.cancel')}
          </button>
          {drafts.length > 1 && (
            <button className="btn danger" onClick={() => removeDraft(idx)}>
              {t('import.skip')}
            </button>
          )}
          <button className="btn primary" onClick={commit} disabled={busy || badNames || drafts.some((x) => x.name.trim() === '')}>
            {drafts.length > 1 ? t('import.all', { n: drafts.length }) : t('import.one')}
          </button>
        </>
      }
    >
      {drafts.length > 1 && (
        <div className="import-tabs">
          {drafts.map((x, i) => (
            <button key={i} className={`import-tab${i === idx ? ' active' : ''}`} onClick={() => setActive(i)}>
              {x.fileName}
            </button>
          ))}
        </div>
      )}

      <div className="import-grid">
        <div className="col" style={{ minWidth: 0 }}>
          <div className="label">{t('import.preview', { n: fmt(Math.min(8, d.raw.length)), total: fmt(d.raw.length) })}</div>
          <div className="preview-scroll">
            <table>
              <thead>
                <tr>
                  {d.headers.map((h, c) => (
                    <th key={c} style={d.skip?.[c] ? { opacity: 0.45 } : undefined}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 130 }}>
                      <input
                        className="input col-name"
                        dir="auto"
                        data-testid={`imp-colname-${c}`}
                        value={h}
                        onChange={(e) => updateDraft(idx, { ...d, orig: d.orig ?? d.headers, headers: d.headers.map((x, i) => (i === c ? e.target.value.replace(/"/g, '') : x)) })}
                      />
                      <label className="check" style={{ fontSize: 11 }}>
                        <input type="checkbox" data-testid={`imp-skipcol-${c}`} checked={!!d.skip?.[c]} onChange={(e) => updateDraft(idx, { ...d, skip: d.headers.map((_, i) => (i === c ? e.target.checked : !!d.skip?.[i])) })} />
                        {sx('skip', 'نادیده')}
                      </label>
                      <TypeSelect
                        value={d.types[c]}
                        onChange={(type) => updateDraft(idx, { ...d, types: d.types.map((x, i) => (i === c ? type : x)) })}
                      />
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rowsShown.map((r, i) => (
                  <tr key={i}>
                    {r.map((v, c) => (
                      <td key={c} dir="auto" className={v === null ? 'muted' : ''}>
                        {v === null ? '—' : v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d.raw.length === 0 && <div className="hint" data-testid="imp-norows" style={{ color: 'var(--danger, #c0392b)' }}>{sx('No data rows found: only a header (or text that is not a table). Check the delimiter and “Lines before the table”, or import it only to design an empty table.', 'ردیف داده‌ای پیدا نشد: فقط سرستون است (یا متنی که جدول نیست). جداکننده و «خط‌های پیش از جدول» را بررسی کنید، یا فقط برای ساخت جدول خالی وارد کنید.')}</div>}
          {badNames && <div className="hint" data-testid="imp-badnames" style={{ color: 'var(--danger, #c0392b)' }}>{sx('Column names must be filled in and different from each other.', 'نام ستون‌ها باید پر و غیرتکراری باشد.')}</div>}
          <div className="hint">{t('import.typeHint')}</div>
        </div>

        <div className="col" style={{ gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="imp-name">
              {t('import.tableName')}
            </label>
            <input
              id="imp-name"
              className="input"
              dir="auto"
              value={d.name}
              onChange={(e) => updateDraft(idx, { ...d, name: e.target.value.replace(/"/g, '') })}
            />
            {finalName !== d.name.trim() && d.name.trim() !== '' && (
              <span className="hint">{t('import.renamed', { name: finalName })}</span>
            )}
          </div>

          {tables.length > 0 && (
            <div className="field" data-testid="imp-append">
              <label className="label" htmlFor="imp-append-sel">{sx('Destination', 'مقصد')}</label>
              <select id="imp-append-sel" className="select" data-testid="imp-append-sel" value={d.appendTo ?? ''} onChange={(e) => updateDraft(idx, { ...d, appendTo: e.target.value || undefined })}>
                <option value="">{sx('New table', 'جدول جدید')}</option>
                {tables.map((x) => <option key={x.name} value={x.name}>{sx('Add rows to: ', 'افزودن ردیف به: ')}{x.name}</option>)}
              </select>
              {appendPlan && <div className="hint" data-testid="imp-append-info">{sx(`${appendPlan.matched} of ${appendTarget!.columns.length} columns match by name.`, `${appendPlan.matched} از ${appendTarget!.columns.length} ستون با نام می‌خواند.`)}{appendPlan.missing.length > 0 && sx(` Stay empty: ${appendPlan.missing.join(', ')}.`, ` خالی می‌مانند: ${appendPlan.missing.join('، ')}.`)}{appendPlan.extra.length > 0 && sx(` Left out: ${appendPlan.extra.join(', ')}.`, ` کنار گذاشته می‌شوند: ${appendPlan.extra.join('، ')}.`)}</div>}
            </div>
          )}

          {d.csv?.bytes && (
            <div className="field">
              <label className="label" htmlFor="imp-enc">{sx('Text encoding', 'کدگذاری متن')}</label>
              <select id="imp-enc" className="select" data-testid="imp-enc" value={d.csv.encoding ?? 'auto'} disabled={busy} onChange={(e) => void reEncode(e.target.value)}>
                {ENCODINGS.map((x) => <option key={x.value} value={x.value}>{sx(x.en, x.fa)}</option>)}
              </select>
              <div className="hint">{sx('Change it if the preview shows strange characters.', 'اگر در پیش‌نمایش حروف عجیب می‌بینید، عوضش کنید.')}</div>
            </div>
          )}

          {d.csv && <CsvOptions d={d} onChange={reparse} />}

          {d.csv && (
            <div className="field" data-testid="imp-tpl">
              <label className="label">{sx('Import template', 'قالب ورود')}</label>
              {suggested && <div className="hint" data-testid="imp-tpl-suggest">{sx(`This looks like “${suggested.name}”. `, `این فایل شبیه «${suggested.name}» است. `)}<button className="btn" data-testid="imp-tpl-apply-suggested" onClick={() => void applyTemplate(suggested)}>{sx('Apply', 'اعمال')}</button></div>}
              {tpls.length > 0 && (
                <div className="row">
                  <select className="select" data-testid="imp-tpl-select" defaultValue="" onChange={(e) => { const x = tpls.find((q) => q.name === e.target.value); if (x) void applyTemplate(x); e.target.value = ''; }}>
                    <option value="">{sx('Apply a saved template…', 'اعمال قالب ذخیره‌شده…')}</option>
                    {tpls.map((q) => <option key={q.name} value={q.name}>{q.name}</option>)}
                  </select>
                  <select className="select" data-testid="imp-tpl-delete" defaultValue="" onChange={(e) => { if (e.target.value) setTpls(deleteTemplate(e.target.value)); e.target.value = ''; }}>
                    <option value="">{sx('Delete…', 'حذف…')}</option>
                    {tpls.map((q) => <option key={q.name} value={q.name}>{q.name}</option>)}
                  </select>
                </div>
              )}
              <div className="row">
                <input className="input" dir="auto" data-testid="imp-tpl-name" placeholder={sx('Template name (e.g. TGA Netzsch)', 'نام قالب (مثلاً TGA Netzsch)')} value={tplName} onChange={(e) => setTplName(e.target.value)} />
                <button className="btn" data-testid="imp-tpl-save" disabled={!tplName.trim()} onClick={saveAsTemplate}>{sx('Save as template', 'ذخیره به‌عنوان قالب')}</button>
              </div>
              <div className="hint">{sx('Remembers delimiter, lines before the table, header rows and column types. Stored in this browser.', 'جداکننده، خط‌های پیش از جدول، ردیف‌های سرستون و نوع ستون‌ها را به‌خاطر می‌سپارد. در همین مرورگر ذخیره می‌شود.')}</div>
            </div>
          )}

          <div className="card" style={{ padding: '10px 12px' }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted">{t('import.rows')}</span>
              <b>{fmt(d.raw.length)}</b>
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted">{t('import.cols')}</span>
              <b>{fmt(d.headers.length)}</b>
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="muted">{t('import.kind')}</span>
              <b>{d.kind.toUpperCase()}</b>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

type CsvOpts = { delimiter: string; hasHeader: boolean; skipLines?: number | 'auto'; headerRows?: number | 'auto' };

function CsvOptions({ d, onChange }: { d: ImportDraft; onChange: (o: CsvOpts) => void }) {
  const t = useT();
  const s = useSx();
  const lay = d.csv!.layout ?? { skip: 0, headerRows: 1 };
  const opts = d.csv!.options;
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="imp-delim">
          {t('import.delimiter')}
        </label>
        <select
          id="imp-delim"
          className="select"
          value={opts.delimiter}
          onChange={(e) => onChange({ ...opts, delimiter: e.target.value })}
        >
          {DELIMS.map((x) => (
            <option key={x.value} value={x.value}>
              {t(x.key)}
            </option>
          ))}
        </select>
      </div>
      <label className="check">
        <input type="checkbox" checked={opts.hasHeader} onChange={(e) => onChange({ ...opts, hasHeader: e.target.checked })} />
        {t('import.hasHeader')}
      </label>
      <div className="field" data-testid="imp-layout">
        <label className="label">{s('Lines before the table', 'خط‌های پیش از جدول')}
          <input type="number" min={0} max={200} className="input" data-testid="imp-skip" value={lay.skip} onChange={(e) => onChange({ ...opts, skipLines: Math.max(0, Number(e.target.value) || 0), headerRows: lay.headerRows })} />
        </label>
        <label className="label">{s('Header rows (name, unit…)', 'ردیف‌های سرستون (نام، واحد…)')}
          <input type="number" min={0} max={5} className="input" data-testid="imp-hrows" value={lay.headerRows} onChange={(e) => onChange({ ...opts, skipLines: lay.skip, headerRows: Math.max(0, Number(e.target.value) || 0) })} />
        </label>
        {d.notes && d.notes.length > 0 && <ul className="hint" data-testid="imp-notes" style={{ margin: '4px 0', paddingInlineStart: 18 }}>{d.notes.map((n, i) => <li key={i}>{s(n.en, n.fa)}</li>)}</ul>}
        {d.meta && d.meta.length > 0 && <div className="hint" data-testid="imp-meta">{s(`${d.meta.length} metadata line(s) skipped.`, `${d.meta.length} خط متادیتا کنار گذاشته شد.`)}</div>}
      </div>
    </>
  );
}

/** Keeps the active tab index valid as drafts are removed. */
function useActiveIndex(len: number): [number, (i: number) => void] {
  const [i, setI] = useState(0);
  return [Math.min(i, Math.max(0, len - 1)), setI];
}
