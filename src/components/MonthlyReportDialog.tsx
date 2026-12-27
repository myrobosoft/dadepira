import { useMemo, useState } from 'react';
import { monthName, monthlyMonths } from '../core/monthlyReport';
import { createMonthlyReport } from '../store/actions';
import { useStore } from '../store/store';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';

/** Pick a month, get a ready-to-print report (plan vs actual, budget, income) on the Reports page. */
export function MonthlyReportDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const tables = useStore((x) => x.tables);
  const { months, latest } = useMemo(() => monthlyMonths(tables), [tables]);
  const [month, setMonth] = useState(latest ?? 1);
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
        <button className="btn primary" data-testid="monthly-make" onClick={() => { if (createMonthlyReport(month)) onClose(); }}>
          {s('Make the report', 'ساختن گزارش')}
        </button>
      </div>
    </Modal>
  );
}
