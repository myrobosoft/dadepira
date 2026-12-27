import { useMemo, useState } from 'react';
import { monthName, monthlyMonths } from '../core/monthlyReport';
import { findPlanTables } from '../core/planItem';
import { createMonthlyPresentation, createMonthlyReport, createPlanApp, createPlanEntryApp, createPlanDashboard } from '../store/actions';
import { useStore } from '../store/store';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

/** Pick a month, get a ready-to-print report (plan vs actual, budget, income) on the Reports page. */
export function MonthlyReportDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const tables = useStore((x) => x.tables);
  const { months, latest } = useMemo(() => monthlyMonths(tables), [tables]);
  const [month, setMonth] = useState(latest ?? 1);
  const hasPlan = useMemo(() => findPlanTables(tables).plan.length > 0, [tables]);
  const make = (ok: boolean) => { if (ok) onClose(); };
  return (
    <Modal title={s('Monthly report', 'گزارش ماهانه')} onClose={onClose}>
      <div data-testid="monthly">
        <p className="hint">{s('Builds a report from your plan, budget and income tables: a summary in sentences, tables, charts and a blank table for causes and actions. You can edit and print it on the Reports page. It is a copy of the numbers as they are now.', 'از جدول‌های برنامه، بودجه و درآمد شما گزارش می‌سازد: خلاصه به زبان ساده، جدول، نمودار و جدول خالی برای «علت و اقدام». در صفحهٔ گزارش می‌توانید آن را ویرایش و چاپ کنید. عددها همان عددهای همین لحظه‌اند.')}</p>
        <label className="field">
          <span className="label">{s('Month', 'ماه')}</span>
          <select className="input" data-testid="monthly-month" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {months.map((m) => <option key={m.no} value={m.no}>{monthName(m.label)}</option>)}
          </select>
        </label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button className="btn primary" data-testid="monthly-make" onClick={() => make(createMonthlyReport(month))}>{s('Make the report', 'ساختن گزارش')}</button>
          {hasPlan && <button className="btn" data-testid="monthly-dash" onClick={() => make(createPlanDashboard(month))}>{s('Dashboard', 'داشبورد')}</button>}
          {hasPlan && <button className="btn" data-testid="monthly-slides" onClick={() => make(createMonthlyPresentation(month))}>{s('Presentation', 'ارائه')}</button>}
          {hasPlan && <button className="btn" data-testid="monthly-app" onClick={() => make(createPlanApp())}>{s('App', 'اپ')}</button>}
          {hasPlan && <button className="btn" data-testid="monthly-entry" onClick={() => make(createPlanEntryApp(month))}>{s('Result entry form', 'فرم ورود عملکرد')}</button>}
        </div>
        {hasPlan && <p className="hint">{s('The dashboard and the app follow your data as it changes; the report and the slides keep today’s numbers.', 'داشبورد و اپ همراه با داده‌ها به‌روز می‌شوند؛ گزارش و ارائه عددهای امروز را نگه می‌دارند.')}</p>}
      </div>
    </Modal>
  );
}
