import { useMemo } from 'react';
import { behindPlan } from '../core/behindPlan';
import type { BehindItem, BehindSource } from '../core/behindPlan';
import { selectTable, setView } from '../store/actions';
import { useStore } from '../store/store';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';
import { useFmt } from '../i18n';

/** Plain-language text of one item (both languages). */
export function behindText(s: (en: string, fa: string) => string, n: (v: number) => string, i: BehindItem): string {
  const who = i.owner ? s(` (${i.owner})`, ` (${i.owner})`) : '';
  switch (i.kind) {
    case 'behind': return s(`${i.name}: ${n(i.pct ?? 0)}% of the plan to date.`, `${i.name}: ${n(i.pct ?? 0)}٪ از برنامه تا امروز انجام شده.`);
    case 'missing': return i.source === 'budget'
      ? s(`${i.name}: ${n(i.count ?? 0)} line(s) have no actual although later months are filled in.`, `${i.name}: ${n(i.count ?? 0)} خط عملکرد ندارد، در حالی که ماه‌های بعد پر شده‌اند.`)
      : s(`${i.name}: no result for ${(i.months ?? []).join(', ')} although later months are filled in.`, `${i.name}: برای ${(i.months ?? []).join('، ')} نتیجه‌ای ثبت نشده، در حالی که ماه‌های بعد پر شده‌اند.`);
    case 'overdue': return s(`${i.name}${who}: ${n(i.days ?? 0)} day(s) past its due date, ${n(i.pct ?? 0)}% done${i.count ? ', and blocked' : ''}.`, `${i.name}${who}: ${n(i.days ?? 0)} روز از موعد گذشته، ${n(i.pct ?? 0)}٪ انجام شده${i.count ? ' و متوقف است' : ''}.`);
    case 'blocked': return s(`${i.name}${who}: blocked, ${n(i.pct ?? 0)}% done.`, `${i.name}${who}: متوقف شده، ${n(i.pct ?? 0)}٪ انجام شده.`);
    case 'late': return s(`${i.name}${who}: ${n(i.pct ?? 0)}% done but about ${n(i.expected ?? 0)}% of its time is gone.`, `${i.name}${who}: ${n(i.pct ?? 0)}٪ انجام شده ولی حدود ${n(i.expected ?? 0)}٪ از زمانش گذشته.`);
    case 'overBudget': return s(`${i.name}: spending is ${n(i.pct ?? 0)}% of the budget to date.`, `${i.name}: هزینه تا امروز ${n(i.pct ?? 0)}٪ بودجه است.`);
    case 'noBudget': return s(`${i.name}: there is spending but no budget.`, `${i.name}: هزینه ثبت شده ولی بودجه‌ای ندارد.`);
    case 'noCheckin': return s(`${i.name}${who}: no check-in yet.`, `${i.name}${who}: هنوز پیشرفتی ثبت نشده.`);
    case 'wrongWay': return s(`${i.name}${who}: moving away from its target (${n(i.pct ?? 0)}%).`, `${i.name}${who}: از هدف دور می‌شود (${n(i.pct ?? 0)}٪).`);
  }
}

/** What is late or off track across plan, tasks, OKR and budget tables. Read-only; click an item to open its table. */
export function BehindPlanDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const f = useFmt();
  const tables = useStore((x) => x.tables);
  const items = useMemo(() => behindPlan(tables), [tables]);
  const head: Record<BehindSource, string> = { plan: s('Plan vs actual', 'برنامه در برابر عملکرد'), tasks: s('Project tasks', 'کارهای پروژه'), okr: s('Key results', 'نتایج کلیدی'), budget: s('Budget', 'بودجه') };
  const groups = (['plan', 'tasks', 'okr', 'budget'] as BehindSource[]).map((src) => ({ src, list: items.filter((x) => x.source === src) })).filter((g) => g.list.length);
  return (
    <Modal title={s('Behind plan', 'عقب‌مانده‌ها')} onClose={onClose}>
      <div data-testid="behind">
        {items.length === 0 ? (
          <p className="hint" data-testid="behind-ok">{s('Nothing is behind: plan items are on track and within budget, tasks are on time and key results have check-ins. This only reads your tables; months you have not entered yet are not counted as late.', 'چیزی عقب نیست: قلم‌های برنامه روی مسیر و در حد بودجه‌اند، کارها سر وقت‌اند و نتایج کلیدی پیشرفت ثبت‌شده دارند. این بررسی فقط جدول‌ها را می‌خواند و ماه‌هایی که هنوز وارد نکرده‌اید عقب‌مانده حساب نمی‌شوند.')}</p>
        ) : (
          <>
            <p className="hint">{s('Read-only. Red: clearly late (below 80% of plan, overdue, moving the wrong way, or far over budget). Yellow: needs a look. Click one to open its table.', 'فقط خواندنی. قرمز: روشن عقب است (زیر ۸۰٪ برنامه، سررسید گذشته، در جهت خلاف یا بسیار بیشتر از بودجه). زرد: نیاز به نگاه دارد. روی هر مورد بزنید تا جدولش باز شود.')}</p>
            {groups.map((g) => (
              <section key={g.src} aria-label={head[g.src]}>
                <h4 style={{ margin: '12px 0 6px' }}>{head[g.src]} <span className="hint">({f(g.list.length)})</span></h4>
                {g.list.map((it, k) => (
                  <button key={k} className={`check-item ${it.level === 'red' ? 'warn' : 'tip'}`} data-testid="behind-item" data-kind={it.kind} data-level={it.level} onClick={() => { selectTable(it.table); setView('data'); onClose(); }}>
                    <span aria-hidden="true">{it.level === 'red' ? '🔴' : '🟡'}</span>
                    <span dir="auto">{behindText(s, f, it)} <i className="check-snip">{it.table}</i></span>
                  </button>
                ))}
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
