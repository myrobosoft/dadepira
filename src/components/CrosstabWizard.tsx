import { useState } from 'react';
import { Modal } from './ui';
import { useStore } from '../store/store';

const qi = (n: string) => `"${n.replace(/"/g, '""')}"`;
const AGGS = ['Sum', 'Count', 'Avg', 'Min', 'Max'] as const;

/** Builds a TRANSFORM … PIVOT statement from a few choices (the SQL is then editable like any other). */
export function CrosstabWizard({ onInsert, onClose }: { onInsert: (sql: string) => void; onClose: () => void }) {
  const fa = useStore((x) => x.lang) === 'fa';
  const sx = (en: string, f: string) => (fa ? f : en);
  const tables = useStore((x) => x.tables);
  const [tn, setTn] = useState(tables[0]?.name ?? '');
  const t = tables.find((x) => x.name === tn);
  const names = t?.columns.map((c) => c.name) ?? [];
  const [rowCol, setRowCol] = useState('');
  const [pivCol, setPivCol] = useState('');
  const [valCol, setValCol] = useState('');
  const [agg, setAgg] = useState<(typeof AGGS)[number]>('Sum');
  const [total, setTotal] = useState(true);
  const [bottom, setBottom] = useState(false);
  const r = names.includes(rowCol) ? rowCol : names[0] ?? '';
  const p = names.includes(pivCol) && pivCol !== r ? pivCol : names.find((n) => n !== r) ?? '';
  const v = names.includes(valCol) ? valCol : names.find((n) => n !== r && n !== p) ?? names[0] ?? '';
  const ok = !!t && !!r && !!p && !!v && r !== p;
  const sql = ok ? `TRANSFORM ${agg}(${agg === 'Count' ? '*' : qi(v)})\nSELECT ${qi(r)}\nFROM ${qi(tn)}\nGROUP BY ${qi(r)}\nPIVOT ${qi(p)}${total ? (bottom ? ' WITH TOTALS' : ' WITH TOTAL') : ''}` : '';
  const sel = (label: string, val: string, set: (x: string) => void, id: string, list: string[]) => (
    <label className="field"><span className="label">{label}</span>
      <select className="input sm" data-testid={id} value={val} onChange={(e) => set(e.target.value)} dir="auto">{list.map((n) => <option key={n}>{n}</option>)}</select></label>
  );
  return (
    <Modal title={sx('Crosstab wizard', 'ساخت کوئری متقاطع')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{sx('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="xt-insert" disabled={!ok} onClick={() => { onInsert(sql); onClose(); }}>{sx('Use this SQL', 'استفاده از این SQL')}</button></>}>
      <div style={{ display: 'grid', gap: 8 }}>
        {sel(sx('Table', 'جدول'), tn, setTn, 'xt-table', tables.map((x) => x.name))}
        {sel(sx('Row headings (down the side)', 'سرتیتر سطرها'), r, setRowCol, 'xt-row', names)}
        {sel(sx('Column headings (one column per value)', 'سرتیتر ستون‌ها (برای هر مقدار یک ستون)'), p, setPivCol, 'xt-col', names)}
        {sel(sx('Values', 'مقدار'), v, setValCol, 'xt-val', names)}
        <label className="field"><span className="label">{sx('Summary', 'خلاصه')}</span>
          <select className="input sm" data-testid="xt-agg" value={agg} onChange={(e) => setAgg(e.target.value as (typeof AGGS)[number])}>{AGGS.map((a) => <option key={a}>{a}</option>)}</select></label>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={total} onChange={(e) => setTotal(e.target.checked)} data-testid="xt-total" /> {sx('Add a total column', 'ستون جمع/کل هم اضافه شود')}</label>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" disabled={!total} checked={bottom && total} onChange={(e) => setBottom(e.target.checked)} data-testid="xt-bottom" /> {sx('…and a total row at the bottom', '…و یک سطر جمع در پایین')}</label>
        {!ok && <div className="hint">{sx('Choose different columns for rows and columns.', 'برای سطر و ستون دو ستون متفاوت انتخاب کنید.')}</div>}
        <pre className="mono" dir="ltr" data-testid="xt-sql" style={{ margin: 0, padding: 8, background: 'var(--surface-2, #f5f5f5)', borderRadius: 6, whiteSpace: 'pre-wrap' }}>{sql}</pre>
      </div>
    </Modal>
  );
}
