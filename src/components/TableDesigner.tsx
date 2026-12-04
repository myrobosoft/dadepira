import { useState } from 'react';
import { useSx } from './sheet/sxText';
import { Modal, TypeSelect } from './ui';
import { addTables, toast } from '../store/actions';
import type { ColType } from '../core/types';

interface Col { name: string; type: ColType }

/** Designs an empty table: a name and the columns (name + type) you want, for data you will type, paste or import later. */
export function TableDesigner({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const [name, setName] = useState('');
  const [cols, setCols] = useState<Col[]>([{ name: '', type: 'text' }, { name: '', type: 'real' }]);
  const names = cols.map((c) => c.name.trim());
  const dup = new Set(names.map((n) => n.toLowerCase())).size !== names.length;
  const bad = !name.trim() || names.some((n) => n === '') || dup || cols.length === 0;
  const set = (i: number, patch: Partial<Col>) => setCols((c) => c.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const create = () => {
    const [used] = addTables([{ name: name.trim().replace(/"/g, ''), columns: cols.map((c) => ({ name: c.name.trim().replace(/"/g, ''), type: c.type })), rows: [] }]);
    toast('success', s(`Table “${used}” created.`, `جدول «${used}» ساخته شد.`));
    onClose();
  };
  return (
    <Modal title={s('Design a table', 'طراحی جدول')} onClose={onClose} footer={<><button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="td-create" disabled={bad} onClick={create}>{s('Create table', 'ساخت جدول')}</button></>}>
      <div className="field">
        <label className="label">{s('Table name', 'نام جدول')}</label>
        <input className="input" dir="auto" data-testid="td-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="label" style={{ marginTop: 10 }}>{s('Columns', 'ستون‌ها')}</div>
      {cols.map((c, i) => (
        <div className="row" key={i} style={{ gap: 6, marginBottom: 6 }}>
          <input className="input" dir="auto" data-testid={`td-col-${i}`} placeholder={s('Column name (e.g. Temp (C))', 'نام ستون (مثلاً Temp (C))')} value={c.name} onChange={(e) => set(i, { name: e.target.value })} />
          <TypeSelect value={c.type} onChange={(type) => set(i, { type })} />
          <button className="btn ghost danger icon-only sm" title={s('Remove', 'حذف')} onClick={() => setCols((x) => x.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button className="btn" data-testid="td-add" onClick={() => setCols((x) => [...x, { name: '', type: 'real' }])}>＋ {s('Add column', 'افزودن ستون')}</button>
      {dup && <div className="hint" style={{ color: 'var(--danger, #c0392b)' }}>{s('Column names must be different.', 'نام ستون‌ها باید متفاوت باشد.')}</div>}
      <div className="hint" style={{ marginTop: 8 }}>{s('Then type rows in the Data page, paste from a sheet, or import files and use “Append” later.', 'بعد در صفحهٔ داده ردیف‌ها را تایپ کنید، از شیت بچسبانید، یا فایل وارد کنید.')}</div>
    </Modal>
  );
}
