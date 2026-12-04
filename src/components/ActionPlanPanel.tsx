import { useState } from 'react';
import { useSx } from './sheet/sxText';
import { applyActionPlan, askConfirm, closeConfirm, toast } from '../store/actions';
import type { ActionPlan } from '../core/actionQuery';
import { displayCell } from '../core/typeDetect';
import type { Cell } from '../core/types';

/** Preview of an action query (UPDATE / INSERT / DELETE / make-table): what would change, and the button that really does it. */
export function ActionPlanPanel({ plan }: { plan: ActionPlan }) {
  const s = useSx();
  const [done, setDone] = useState(false);
  const cols = plan.after.columns;
  const show = (r: Cell[] | null) => (r ? r.map((v, i) => (v === null ? '∅' : displayCell(v, cols[i]?.type ?? 'text'))).join(' │ ') : '');
  const title = { update: s('UPDATE', 'به‌روزرسانی'), insert: s('INSERT', 'افزودن'), delete: s('DELETE', 'حذف'), make: s('Make table', 'ساخت جدول') }[plan.kind];
  const summary =
    plan.kind === 'make'
      ? s(`A new table “${plan.table}” with ${plan.inserted} row(s) will be created.`, `جدول جدید «${plan.table}» با ${plan.inserted} ردیف ساخته می‌شود.`)
      : s(`${plan.updated} row(s) updated, ${plan.inserted} added, ${plan.deleted} deleted in “${plan.table}”.`, `در «${plan.table}»: ${plan.updated} ردیف به‌روز، ${plan.inserted} ردیف افزوده، ${plan.deleted} ردیف حذف می‌شود.`);
  const none = plan.kind !== 'make' && plan.updated + plan.inserted + plan.deleted === 0;
  const apply = () => {
    const go = () => {
      closeConfirm();
      const r = applyActionPlan(plan);
      if (r.ok) { setDone(true); toast('success', s('Done. You can undo it with Ctrl+Z.', 'انجام شد. با Ctrl+Z می‌توانید برگردانید.'), 5000); }
      else toast('error', r.reason === 'stale' ? s('The table changed since the preview. Run the query again.', 'جدول از زمان پیش‌نمایش تغییر کرده است. کوئری را دوباره اجرا کنید.') : r.reason === 'exists' ? s('A table with this name already exists.', 'جدولی با این نام هست.') : s('The table design refuses these changes.', 'طراحی جدول این تغییرها را نمی‌پذیرد.'));
    };
    if (plan.kind === 'make' || (plan.deleted === 0 && !plan.cascade)) return go();
    askConfirm({ title: s('Delete rows?', 'حذف ردیف‌ها؟'), message: s(`${plan.deleted} row(s) will be deleted from “${plan.table}”.`, `${plan.deleted} ردیف از «${plan.table}» حذف می‌شود.`), confirmLabel: s('Apply', 'اعمال'), danger: true, onConfirm: go });
  };
  return (
    <div className="banner" role="status" data-testid="action-plan" style={{ display: 'block' }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <strong>{title}</strong>
        <span className="grow" dir="auto">{summary}</span>
        <button className="btn sm primary" data-testid="action-apply" disabled={done || none || plan.violations.length > 0} onClick={apply}>{done ? s('Applied', 'اعمال شد') : s('Apply', 'اعمال')}</button>
      </div>
      <div className="hint">{s('Nothing has been changed yet. Review the preview, then press Apply.', 'هنوز چیزی تغییر نکرده است. پیش‌نمایش را ببینید و «اعمال» را بزنید.')}</div>
      {plan.cascade && (Object.keys(plan.cascade.counts).length > 0 || plan.cascade.nulled > 0) && (
        <div className="hint" data-testid="action-cascade">{s('By the relation rules also: ', 'طبق قوانین رابطه‌ها همچنین: ')}{Object.entries(plan.cascade.counts).map(([k, v]) => (k === '↻' ? s(`${v} dependent key(s) updated`, `${v} کلید وابسته به‌روز می‌شود`) : s(`${v} row(s) deleted in “${k}”`, `${v} ردیف در «${k}» حذف می‌شود`))).join(' · ')}{plan.cascade.nulled > 0 ? s(` · ${plan.cascade.nulled} key(s) emptied`, ` · ${plan.cascade.nulled} کلید خالی می‌شود`) : ''}</div>
      )}
      {none && <div className="hint">{s('No row would change.', 'هیچ ردیفی تغییر نمی‌کند.')}</div>}
      {plan.violations.length > 0 && (
        <div data-testid="action-violations" style={{ color: 'var(--danger, #c0392b)', marginTop: 6 }}>
          {s('The table design refuses this statement (nothing is applied):', 'طراحی جدول این دستور را نمی‌پذیرد (هیچ‌چیز اعمال نمی‌شود):')}
          <ul style={{ margin: '4px 0 0', paddingInlineStart: 18 }}>{plan.violations.slice(0, 8).map((v, i) => <li key={i} dir="auto">{v}</li>)}</ul>
        </div>
      )}
      {plan.changes.length > 0 && (
        <div style={{ maxHeight: 220, overflow: 'auto', marginTop: 6 }} dir="ltr">
          <table className="sheet" style={{ fontSize: 12 }}>
            <thead><tr><th>{cols.map((c) => c.name).join(' │ ')}</th></tr></thead>
            <tbody>
              {plan.changes.slice(0, 50).map((c, i) => (
                <tr key={i}>
                  <td className="mono" style={{ whiteSpace: 'pre-wrap' }}>
                    {c.kind === 'update' && <><span style={{ opacity: 0.6 }}>− {show(c.before)}</span>{'\n'}+ {show(c.after)}</>}
                    {c.kind === 'insert' && <>+ {show(c.after)}</>}
                    {c.kind === 'delete' && <span style={{ opacity: 0.7 }}>− {show(c.before)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.changes.length > 50 && <div className="hint">{s('Showing the first 50 changes.', '۵۰ تغییر اول نمایش داده شد.')}</div>}
        </div>
      )}
    </div>
  );
}
