import { COND_OPS, COND_TONES, ruleComplete } from '../core/condFormat';
import type { CondOp, CondRule, CondTone } from '../core/condFormat';
import { useSx } from './sheet/sxText';

/** Editor for the colour rules of a widget. `columns` = the columns a rule can look at; null means the widget's own value (number card, gauge). */
export function RulesEditor({ rules, columns, onChange }: { rules: CondRule[]; columns: string[] | null; onChange: (r: CondRule[]) => void }) {
  const s = useSx();
  const opLabel: Record<CondOp, string> = {
    gt: s('is greater than', 'بزرگ‌تر از'), ge: s('is at least', 'حداقل'), lt: s('is less than', 'کوچک‌تر از'), le: s('is at most', 'حداکثر'),
    eq: s('equals', 'برابر با'), ne: s('is not', 'برابر نیست با'), between: s('is between', 'بین'), contains: s('contains', 'شامل'), empty: s('is empty', 'خالی است'),
  };
  const toneLabel: Record<CondTone, string> = { good: s('Green', 'سبز'), warn: s('Yellow', 'زرد'), bad: s('Red', 'قرمز'), info: s('Blue', 'آبی') };
  const upd = (i: number, p: Partial<CondRule>) => onChange(rules.map((r, k) => (k === i ? { ...r, ...p } : r)));
  return (
    <div className="field">
      <span className="label">{s('Colour rules', 'قاعده‌های رنگ')}</span>
      <div className="cf-rules" data-testid="cf-rules">
        {rules.map((r, i) => (
          <div key={i} className="cf-rule">
            {columns && (
              <select className="select" aria-label={s('Column', 'ستون')} dir="auto" value={r.col} onChange={(e) => upd(i, { col: e.target.value })}>
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <select className="select" data-testid={`cf-op-${i}`} aria-label={s('Condition', 'شرط')} value={r.op} onChange={(e) => upd(i, { op: e.target.value as CondOp })}>
              {COND_OPS.map((o) => <option key={o} value={o}>{opLabel[o]}</option>)}
            </select>
            {r.op !== 'empty' && <input className="input" data-testid={`cf-v-${i}`} dir="auto" aria-label={s('Value', 'مقدار')} value={r.v} onChange={(e) => upd(i, { v: e.target.value })} />}
            {r.op === 'between' && <input className="input" data-testid={`cf-v2-${i}`} dir="auto" aria-label={s('Up to', 'تا')} value={r.v2 ?? ''} onChange={(e) => upd(i, { v2: e.target.value })} />}
            <select className="select" data-testid={`cf-tone-${i}`} aria-label={s('Colour', 'رنگ')} value={r.tone} onChange={(e) => upd(i, { tone: e.target.value as CondTone })}>
              {COND_TONES.map((tn) => <option key={tn} value={tn}>{toneLabel[tn]}</option>)}
            </select>
            {!ruleComplete(r) && <span className="hint">{s('incomplete — ignored', 'ناقص است — نادیده گرفته می‌شود')}</span>}
            <button className="btn sm" aria-label={s('Remove rule', 'حذف قاعده')} onClick={() => onChange(rules.filter((_, k) => k !== i))}>×</button>
          </div>
        ))}
        <div>
          <button className="btn sm" data-testid="cf-add" onClick={() => onChange([...rules, { col: columns?.[0] ?? '', op: 'lt', v: '', tone: 'bad' }])}>{s('Add rule', 'افزودن قاعده')}</button>
        </div>
        <span className="hint">{s('The first rule that matches decides the colour.', 'اولین قاعده‌ای که جور شود رنگ را تعیین می‌کند.')}</span>
      </div>
    </div>
  );
}
