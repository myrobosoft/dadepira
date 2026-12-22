import { useState } from 'react';
import { Modal } from './ui';
import { useStore } from '../store/store';
import { duplicatesSql, unmatchedSql } from '../core/queryWizards';

/** Access-style "Find duplicates" and "Find unmatched" wizards: they write the SQL, which stays editable. */
export function QueryWizards({ onInsert, onClose }: { onInsert: (sql: string) => void; onClose: () => void }) {
  const fa = useStore((x) => x.lang) === 'fa';
  const sx = (en: string, f: string) => (fa ? f : en);
  const tables = useStore((x) => x.tables);
  const [kind, setKind] = useState<'dup' | 'unm'>('dup');
  const [tn, setTn] = useState(tables[0]?.name ?? '');
  const t = tables.find((x) => x.name === tn) ?? tables[0];
  const names = t?.columns.map((c) => c.name) ?? [];
  const [keys, setKeys] = useState<string[]>([]);
  const k = keys.filter((n) => names.includes(n));
  const [col, setCol] = useState('');
  const [other, setOther] = useState('');
  const [otherCol, setOtherCol] = useState('');
  const c1 = names.includes(col) ? col : names[0] ?? '';
  const ot = tables.find((x) => x.name === other && x.name !== t?.name) ?? tables.find((x) => x.name !== t?.name);
  const onames = ot?.columns.map((c) => c.name) ?? [];
  const c2 = onames.includes(otherCol) ? otherCol : onames[0] ?? '';
  const ok = kind === 'dup' ? !!t && k.length > 0 : !!t && !!ot && !!c1 && !!c2;
  const sql = !ok ? '' : kind === 'dup' ? duplicatesSql(t!.name, k) : unmatchedSql(t!.name, c1, ot!.name, c2);
  const sel = (label: string, val: string, set: (x: string) => void, id: string, list: string[]) => (
    <label className="field"><span className="label">{label}</span>
      <select className="input sm" data-testid={id} value={val} onChange={(e) => set(e.target.value)} dir="auto">{list.map((n) => <option key={n}>{n}</option>)}</select></label>
  );
  return (
    <Modal title={sx('Query wizards', 'جادوگرهای کوئری')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{sx('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="qw-insert" disabled={!ok} onClick={() => { onInsert(sql); onClose(); }}>{sx('Create query', 'ساخت کوئری')}</button></>}>
      <div style={{ display: 'grid', gap: 8 }}>
        <label className="field"><span className="label">{sx('What do you want to find?', 'چه چیزی را می‌خواهید پیدا کنید؟')}</span>
          <select className="input sm" data-testid="qw-kind" value={kind} onChange={(e) => setKind(e.target.value as 'dup' | 'unm')}>
            <option value="dup">{sx('Duplicate rows in a table', 'ردیف‌های تکراری در یک جدول')}</option>
            <option value="unm">{sx('Rows with no match in another table (e.g. customers without orders)', 'ردیف‌های بدون جفت در جدول دیگر (مثلاً مشتری بدون سفارش)')}</option>
          </select></label>
        {sel(sx('Table', 'جدول'), t?.name ?? '', setTn, 'qw-table', tables.map((x) => x.name))}
        {kind === 'dup' ? (
          <label className="field"><span className="label">{sx('Rows count as duplicates when these columns are the same (hold Ctrl for several)', 'ردیف‌ها وقتی تکراری‌اند که این ستون‌ها یکسان باشند (چندتا با Ctrl)')}</span>
            <select multiple size={Math.min(6, Math.max(3, names.length))} className="input sm" data-testid="qw-keys" value={k} onChange={(e) => setKeys([...e.target.selectedOptions].map((o) => o.value))} dir="auto">{names.map((n) => <option key={n}>{n}</option>)}</select></label>
        ) : (
          <>
            {sel(sx('Column to look up', 'ستونی که جست‌وجو می‌شود'), c1, setCol, 'qw-col', names)}
            {sel(sx('Other table', 'جدول دیگر'), ot?.name ?? '', setOther, 'qw-other', tables.filter((x) => x.name !== t?.name).map((x) => x.name))}
            {sel(sx('Matching column there', 'ستون متناظر در آن'), c2, setOtherCol, 'qw-ocol', onames)}
          </>
        )}
        {!ok && <div className="hint">{kind === 'dup' ? sx('Choose at least one column.', 'دست‌کم یک ستون انتخاب کنید.') : sx('You need two tables.', 'دو جدول لازم است.')}</div>}
        <pre className="mono" dir="ltr" data-testid="qw-sql" style={{ margin: 0, padding: 8, background: 'var(--surface-2, #f5f5f5)', borderRadius: 6, whiteSpace: 'pre-wrap' }}>{sql}</pre>
      </div>
    </Modal>
  );
}
