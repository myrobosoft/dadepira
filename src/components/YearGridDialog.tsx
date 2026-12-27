import { useMemo, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { findPlanTables } from '../core/planItem';
import { buildGrid, parseAmount, parseBlock } from '../core/planGrid';
import type { GridEdit, GridField as Field } from '../core/planGrid';
import { hasMoney } from '../core/planMoney';
import { monthName } from '../core/monthlyReport';
import { addPlanMoneyAction, askConfirm, saveYearGridAction, toast } from '../store/actions';
import type { Table } from '../core/types';
import { useFmt } from '../i18n';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

const id = (field: Field, row: number, month: number) => `${field}:${row}:${month}`;

/** A whole year at once: items are rows, months are columns. Type, move with Enter and arrows, or paste from a spreadsheet. */
export function YearGridDialog({ tables, onClose }: { tables: Table[]; onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const f = useMemo(() => findPlanTables(tables), [tables]);
  const [pl, setPl] = useState(f.plan[0]?.name ?? '');
  const plan = tables.find((x) => x.name === pl);
  // items without any month yet can only be placed safely when there is one plan and one items table
  const extra = useMemo(() => (f.plan.length === 1 && f.items.length === 1 ? f.items[0].rows.map((r) => String(r[0] ?? '')) : []), [f]);
  const grid = useMemo(() => (plan ? buildGrid(plan, extra) : null), [plan, extra]);
  const [field, setField] = useState<Field>('actual');
  const [text, setText] = useState<Record<string, string>>({});
  const dirty = Object.keys(text).length > 0;
  const money = !!plan && hasMoney(plan);
  const unitOf = useMemo(() => new Map(f.items.flatMap((t) => t.rows.map((r) => [String(r[0]), String(r[1] ?? '')] as const))), [f]);
  const FIELDS: [Field, string][] = [['plan', s('Forecast quantity', 'پیش‌بینی تعداد')], ...(money ? [['budget', s('Forecast amount', 'پیش‌بینی مبلغ')]] as [Field, string][] : []), ['actual', s('Actual quantity', 'عملکرد تعداد')], ...(money ? [['cost', s('Actual amount', 'عملکرد مبلغ')]] as [Field, string][] : [])];
  const HINT: Record<Field, string> = {
    plan: s('You are entering the forecast quantity, in each item’s own unit.', 'در حال وارد کردن پیش‌بینی تعداد هستید، هر قلم با واحد خودش.'),
    actual: s('You are entering the actual quantity. Empty = not reported yet, 0 = reported as zero. The small grey number is the forecast.', 'در حال وارد کردن عملکرد تعداد هستید. خالی = هنوز ثبت نشده، ۰ = صفر ثبت شده. عدد خاکستری کوچک، پیش‌بینی است.'),
    budget: s('You are entering the forecast amount (budget) of each month. 0 = no budget.', 'در حال وارد کردن پیش‌بینی مبلغ (بودجه) هر ماه هستید. ۰ = بدون بودجه.'),
    cost: s('You are entering the actual amount (cost). Empty = not reported yet. The small grey number is the forecast.', 'در حال وارد کردن عملکرد مبلغ (هزینه) هستید. خالی = هنوز ثبت نشده. عدد خاکستری کوچک، پیش‌بینی است.'),
  };
  // the small grey number under a cell: what the typed value is measured against
  const reference: Partial<Record<Field, 'plan' | 'budget'>> = { actual: 'plan', cost: 'budget' };
  const totals: [Field, string][] = field === 'budget' || field === 'cost' ? [['budget', s('Year forecast (amount)', 'پیش‌بینی سال (مبلغ)')], ['cost', s('Total actual (amount)', 'جمع عملکرد (مبلغ)')]] : [['plan', s('Year forecast (quantity)', 'پیش‌بینی سال (تعداد)')], ['actual', s('Total actual (quantity)', 'جمع عملکرد (تعداد)')]];

  const close = () => {
    if (!dirty) return onClose();
    askConfirm({ title: s('Close without saving?', 'بدون ذخیره بسته شود؟'), message: s('What you typed in this grid will be lost.', 'چیزهایی که در این جدول نوشته‌اید از بین می‌رود.'), confirmLabel: s('Close', 'بستن'), danger: true, onConfirm: onClose });
  };
  if (!plan || !grid) return (
    <Modal title={s('Year grid', 'جدول سالانه')} onClose={onClose} footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <p className="hint">{s('No plan table found. Open the “Plan vs actual” template first.', 'جدول برنامه پیدا نشد. ابتدا قالب «برنامه و عملکرد» را باز کنید.')}</p>
    </Modal>
  );

  const saved = (row: number, month: number, fl: Field) => grid.cell(grid.items[row], month)[fl];
  const shown = (row: number, month: number) => { const k = id(field, row, month); if (k in text) return text[k]; const v = saved(row, month, field); return v === null ? '' : String(v); };
  const total = (row: number, fl: Field) => {
    let sum = 0, n = 0;
    for (const m of grid.months) {
      const k = id(fl, row, m.no);
      const v = k in text ? parseAmount(text[k]) : saved(row, m.no, fl);
      if (typeof v === 'number') { sum += v; n++; }
    }
    return n ? fmt(Math.round(sum * 100) / 100) : '—';
  };

  const save = () => {
    const edits: GridEdit[] = [];
    for (const [k, raw] of Object.entries(text)) {
      const [fl, row, month] = k.split(':');
      const value = parseAmount(raw);
      if (value === 'bad') {
        setField(fl as Field);
        toast('error', `${grid.items[Number(row)]} — ${monthName(grid.months[Number(month) - 1].label)}: ${s('enter a number (0 or more) or leave it empty.', 'عدد (۰ یا بیشتر) وارد کنید یا خالی بگذارید.')}`);
        return;
      }
      edits.push({ item: grid.items[Number(row)], month: Number(month), field: fl as Field, value });
    }
    const n = saveYearGridAction(pl, edits);
    toast(n ? 'success' : 'info', n ? `${fmt(n)} ${s('cells saved', 'خانه ذخیره شد')}` : s('Nothing changed.', 'تغییری نبود.'));
    onClose();
  };

  const focus = (row: number, month: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-cell="${row}:${month}"]`);
    el?.focus();
    el?.select();
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>, row: number, month: number) => {
    const step = e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'Enter' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    focus(row + step, month);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>, row: number, month: number) => {
    const block = parseBlock(e.clipboardData.getData('text/plain'));
    if (!block) return;
    e.preventDefault();
    const next = { ...text };
    let left = 0;
    block.forEach((line, r) => line.forEach((v, c) => {
      const rr = row + r, mm = month + c;
      if (rr >= grid.items.length || mm > grid.months.length || grid.cell(grid.items[rr], mm).rows.length > 1) { if (v.trim()) left++; return; }
      next[id(field, rr, mm)] = v.trim();
    }));
    setText(next);
    if (left) toast('info', `${fmt(left)} ${s('pasted values did not fit in the grid and were left out.', 'مقدار چسبانده‌شده در جدول جا نشد و کنار گذاشته شد.')}`);
  };

  return (
    <Modal wide title={s('Year grid', 'جدول سالانه')} onClose={close} footer={<><button className="btn" onClick={close}>{s('Cancel', 'انصراف')}</button><button className="btn primary" data-testid="yg-save" onClick={save}>{s('Save', 'ذخیره')}</button></>}>
      <div className="col" style={{ gap: 8 }} data-testid="yg">
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {f.plan.length > 1 && <select className="select" aria-label={s('Plan table', 'جدول برنامه')} value={pl} onChange={(e) => { const next = e.target.value; const go = () => { setPl(next); setText({}); }; if (dirty) askConfirm({ title: s('Change the table?', 'جدول عوض شود؟'), message: s('What you typed and did not save will be lost.', 'چیزهایی که نوشته و ذخیره نکرده‌اید از بین می‌رود.'), confirmLabel: s('Change', 'عوض شود'), danger: true, onConfirm: go }); else go(); }}>{f.plan.map((t) => <option key={t.name}>{t.name}</option>)}</select>}
          {FIELDS.map(([k, label]) => <button key={k} className={`btn ${field === k ? 'primary' : ''}`} aria-pressed={field === k} data-testid={`yg-${k}`} onClick={() => setField(k)}>{label}</button>)}
          {!money && <button className="btn" data-testid="yg-addmoney" onClick={() => addPlanMoneyAction(pl)}>{s('Add budget and cost', 'افزودن بودجه و هزینه')}</button>}
        </div>
        <p className="hint">{HINT[field]}{' '}{s('Enter and the arrow keys move up and down. You can copy a block of cells in Excel and paste it here.', 'با Enter و کلیدهای بالا و پایین جابه‌جا شوید. می‌توانید یک محدوده را از اکسل کپی کنید و اینجا بچسبانید.')}</p>
        <div className="yg-scroll">
          <table className="yg">
            <thead><tr><th scope="col">{s('Item', 'قلم')}</th>{grid.months.map((m) => <th scope="col" key={m.no}>{monthName(m.label)}</th>)}{totals.map(([k, label]) => <th scope="col" key={k}>{label}</th>)}</tr></thead>
            <tbody>
              {grid.items.map((item, row) => (
                <tr key={item}>
                  <th scope="row" dir="auto">{item}{unitOf.get(item) && <span className="yg-ref">{unitOf.get(item)}</span>}</th>
                  {grid.months.map((m) => {
                    const cell = grid.cell(item, m.no);
                    const many = cell.rows.length > 1;
                    const value = shown(row, m.no);
                    return (
                      <td key={m.no}>
                        <input className="input" inputMode="decimal" dir="ltr" data-cell={`${row}:${m.no}`} data-testid={`yg-${row}-${m.no}`} aria-label={`${item} — ${monthName(m.label)}`} aria-invalid={parseAmount(value) === 'bad'} readOnly={many} title={many ? s('This month has more than one record: edit it in the table.', 'این ماه بیش از یک ثبت دارد: در خود جدول ویرایش کنید.') : undefined} value={value}
                          onChange={(e) => setText((t) => ({ ...t, [id(field, row, m.no)]: e.target.value }))} onKeyDown={(e) => onKey(e, row, m.no)} onPaste={(e) => onPaste(e, row, m.no)} />
                        {reference[field] && <span className="yg-ref">{cell[reference[field]!] === null ? '—' : fmt(cell[reference[field]!]!)}</span>}
                      </td>
                    );
                  })}
                  {totals.map(([k]) => <td className="yg-total" key={k}>{total(row, k)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
