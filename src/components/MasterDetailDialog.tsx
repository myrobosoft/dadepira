import { useMemo, useState } from 'react';
import { Modal } from './ui';
import { appendRows, addRow, deleteRows, toast, updateCell } from '../store/actions';
import { useStore } from '../store/store';
import { ends } from '../core/integrity';
import type { Cell, Table } from '../core/types';

const key = (v: Cell | undefined): string => (v === null || v === undefined || v === '' ? '' : typeof v === 'string' ? v.trim().toLowerCase() : String(v));
const text = (v: Cell | undefined): string => (v === null || v === undefined ? '' : String(v));

/** Data-entry master–detail (like an Access form with a subform): pick a parent record, edit it and its child rows together. */
export function MasterDetailDialog({ table, onClose }: { table: string; onClose: () => void }) {
  const fa = useStore((x) => x.lang) === 'fa';
  const sx = (en: string, f: string) => (fa ? f : en);
  const tables = useStore((x) => x.tables);
  const relations = useStore((x) => x.relations);
  const rels = useMemo(() => relations.filter((r) => !r.off && ends(r) && (ends(r)!.parent.table === table || ends(r)!.child.table === table)), [relations, table]);
  const [relId, setRelId] = useState(rels[0]?.id ?? '');
  const [pos, setPos] = useState(0);
  const [, setTick] = useState(0);
  const rel = rels.find((r) => r.id === relId) ?? rels[0];
  const e = rel ? ends(rel)! : null;
  const parent: Table | undefined = e ? tables.find((t) => t.name === e.parent.table) : undefined;
  const child: Table | undefined = e ? tables.find((t) => t.name === e.child.table) : undefined;
  const pCol = parent && e ? parent.columns.findIndex((c) => c.name === e.parent.column) : -1;
  const cCol = child && e ? child.columns.findIndex((c) => c.name === e.child.column) : -1;

  const body = (() => {
    if (!rel || !e || !parent || !child || pCol < 0 || cCol < 0) return <div className="hint">{sx('This table has no one-to-many relation. Define one in Relations first.', 'این جدول رابطهٔ یک به چند ندارد. اول در بخش روابط تعریف کنید.')}</div>;
    const n = parent.rows.length;
    const at = Math.min(pos, Math.max(0, n - 1));
    const prow = parent.rows[at];
    const label = (r: Cell[]) => parent.columns.slice(0, 3).map((_, i) => text(r[i])).filter(Boolean).join(' · ') || '—';
    const pk = prow ? key(prow[pCol]) : '';
    const kids = prow && pk !== '' ? child.rows.map((r, i) => (key(r[cCol]) === pk ? i : -1)).filter((i) => i >= 0) : [];
    const commit = (tname: string, row: number, col: number, v: string, before: Cell | undefined) => {
      if (v === text(before)) return;
      if (!updateCell(tname, row, col, v)) { toast('error', sx('Value refused (type, design or relation rule).', 'مقدار پذیرفته نشد (نوع، طراحی یا قانون رابطه).'), 4000); setTick((x) => x + 1); }
    };
    const input = (tname: string, row: number, col: number, v: Cell | undefined, dis = false) => (
      <input key={`${tname}:${row}:${col}:${text(v)}`} className="input sm" dir="auto" disabled={dis} defaultValue={text(v)}
        onBlur={(ev) => commit(tname, row, col, ev.currentTarget.value, v)} onKeyDown={(ev) => { if (ev.key === 'Enter') ev.currentTarget.blur(); }} />
    );
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        {rels.length > 1 && (
          <select className="input sm" data-testid="md-rel" value={rel.id} onChange={(ev) => { setRelId(ev.target.value); setPos(0); }}>
            {rels.map((r) => { const x = ends(r)!; return <option key={r.id} value={r.id}>{x.parent.table} ▸ {x.child.table}</option>; })}
          </select>
        )}
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          <button className="btn sm" data-testid="md-prev" disabled={at <= 0} onClick={() => setPos(at - 1)}>◀</button>
          <select className="input sm grow" data-testid="md-pick" value={at} onChange={(ev) => setPos(Number(ev.target.value))} dir="auto">
            {parent.rows.map((r, i) => <option key={i} value={i}>{i + 1}. {label(r)}</option>)}
          </select>
          <button className="btn sm" data-testid="md-next" disabled={at >= n - 1} onClick={() => setPos(at + 1)}>▶</button>
          <span className="hint">{n ? `${at + 1} / ${n}` : '0'}</span>
          <button className="btn sm" data-testid="md-addparent" onClick={() => { setPos(addRow(parent.name)); }}>＋ {sx('New record', 'رکورد جدید')}</button>
          <button className="btn sm danger" data-testid="md-delparent" disabled={!prow} onClick={() => { if (deleteRows(parent.name, [at])) setPos(Math.max(0, at - 1)); }}>{sx('Delete', 'حذف')}</button>
        </div>
        {prow ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))', gap: 8 }} data-testid="md-parent">
              {parent.columns.map((c, i) => <label key={c.name} className="field"><span className="label" dir="auto">{c.name}</span>{input(parent.name, at, i, prow[i])}</label>)}
            </div>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <strong dir="auto">{child.name}</strong><span className="hint">({kids.length})</span>
              <button className="btn sm primary" data-testid="md-addchild" disabled={pk === ''} onClick={() => appendRows(child.name, [child.columns.map((_, i) => (i === cCol ? prow[pCol] : null))])}>＋ {sx('Add row', 'افزودن ردیف')}</button>
              {pk === '' && <span className="hint">{sx('Fill the key of this record first.', 'اول کلید این رکورد را پر کنید.')}</span>}
            </div>
            <div style={{ overflow: 'auto', maxHeight: 280 }}>
              <table className="sheet" data-testid="md-child" style={{ width: '100%' }}>
                <thead><tr>{child.columns.map((c) => <th key={c.name} dir="auto">{c.name}</th>)}<th /></tr></thead>
                <tbody>
                  {kids.map((ri) => (
                    <tr key={ri}>
                      {child.columns.map((_, ci) => <td key={ci}>{input(child.name, ri, ci, child.rows[ri][ci], ci === cCol)}</td>)}
                      <td><button className="btn ghost sm danger" aria-label={sx('Delete row', 'حذف ردیف')} onClick={() => deleteRows(child.name, [ri])}>✕</button></td>
                    </tr>
                  ))}
                  {kids.length === 0 && <tr><td colSpan={child.columns.length + 1} className="hint">{sx('No rows yet.', 'هنوز ردیفی نیست.')}</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        ) : <div className="hint">{sx('No records yet. Press “New record”.', 'هنوز رکوردی نیست. «رکورد جدید» را بزنید.')}</div>}
      </div>
    );
  })();

  return <Modal wide title={sx('Master–detail', 'اصلی–جزئی') + ' — ' + table} onClose={onClose} footer={<button className="btn" onClick={onClose}>{sx('Close', 'بستن')}</button>}>{body}</Modal>;
}
