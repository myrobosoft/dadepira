import { useRef } from 'react';
import { SheetApp } from '../components/sheet/SheetApp';
import { useSx } from '../components/sheet/sxText';
import { Icon } from '../components/Icon';
import { uid } from '../core/ids';
import { decodeBytes, detectDelimiter, parseCsv } from '../core/importers';
import { freeSheetName } from '../core/sheetOps';
import { newSheet, sheetFromCsv, sheetFromTable } from '../core/sheet';
import { addSheet, toast } from '../store/actions';
import { useStore } from '../store/store';

export function SheetView() {
  const s = useSx();
  const lang = useStore((st) => st.lang);
  const count = useStore((st) => st.sheets.length);
  const tables = useStore((st) => st.tables);
  const file = useRef<HTMLInputElement>(null);
  if (count > 0) return <SheetApp />;

  const rtl = lang === 'fa';
  const blank = () => addSheet(newSheet(uid('sh'), freeSheetName(rtl ? 'برگه' : 'Sheet', []), rtl));
  const fromTable = (i: number) => {
    const t = tables[i];
    const sh = sheetFromTable(uid('sh'), t, rtl);
    sh.name = t.name.replace(/[[\]:*?/\\'!]/g, '_');
    addSheet(sh);
  };
  const fromFile = async (f: File) => {
    try {
      const text = decodeBytes(await f.arrayBuffer());
      const name = f.name.replace(/\.[^.]+$/, '').replace(/[[\]:*?/\\'!]/g, '_').slice(0, 40) || 'CSV';
      addSheet(sheetFromCsv(uid('sh'), name, text, (t) => parseCsv(t, detectDelimiter(text)), rtl));
    } catch (e) {
      toast('error', e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="empty-state" data-testid="sheet-empty">
      <div className="empty-card">
        <Icon name="sheet" size={40} />
        <h2>{s('Spreadsheets', 'برگه‌های محاسباتی')}</h2>
        <p>{s('Edit data like in Excel: formulas, formatting, sorting, filters, CSV import and export. Save the result as a table for dashboards and reports.', 'داده را مثل اکسل ویرایش کنید: فرمول، قالب‌بندی، مرتب‌سازی، فیلتر، ورود و خروج CSV. نتیجه را به صورت جدول ذخیره کنید تا در داشبورد و گزارش استفاده شود.')}</p>
        <div className="empty-actions">
          <button className="btn primary" data-testid="sx-empty-new" onClick={blank}>{s('New blank sheet', 'برگهٔ خالی جدید')}</button>
          <button className="btn" onClick={() => file.current?.click()}>{s('Import CSV…', 'ورود CSV…')}</button>
        </div>
        {tables.length > 0 && (
          <div className="sx-empty-tables">
            <span className="muted">{s('Or open a table:', 'یا یک جدول را باز کنید:')}</span>
            {tables.map((t, i) => (
              <button key={t.name} className="btn sm" onClick={() => fromTable(i)}>{t.name}</button>
            ))}
          </div>
        )}
        <input ref={file} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void fromFile(f); }} />
      </div>
    </div>
  );
}
