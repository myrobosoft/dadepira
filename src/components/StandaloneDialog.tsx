import { useMemo, useState } from 'react';
import { canSaveStandalone } from '../core/standalone';
import type { SubsetKind } from '../core/exportSubset';
import { openPasswordPrompt } from '../store/actions';
import { useStore } from '../store/store';
import { useSx } from './sheet/sxText';
import { Modal } from './ui';
import { saveStandaloneHtml, setPendingStandaloneStart } from './projectIO';
import type { StandaloneStart } from './projectIO';

/** Options for the offline HTML page: which item it opens on, whether it runs full screen, and whether it is password protected. */
export function StandaloneDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const apps = useStore((x) => x.apps);
  const dashboards = useStore((x) => x.dashboards);
  const forms = useStore((x) => x.forms);
  const presentations = useStore((x) => x.presentations);
  const items = useMemo(
    () => [
      ...apps.map((a) => ({ key: 'apps:' + a.id, kind: 'apps' as SubsetKind, id: a.id, label: `${s('App', 'اپ')}: ${a.name}`, kioskOk: true })),
      ...dashboards.map((d) => ({ key: 'dashboard:' + d.id, kind: 'dashboard' as SubsetKind, id: d.id, label: `${s('Dashboard', 'داشبورد')}: ${d.name}`, kioskOk: true })),
      ...forms.map((f) => ({ key: 'forms:' + f.id, kind: 'forms' as SubsetKind, id: f.id, label: `${s('Form', 'فرم')}: ${f.name}`, kioskOk: true })),
      ...presentations.map((p) => ({ key: 'present:' + p.id, kind: 'present' as SubsetKind, id: p.id, label: `${s('Presentation', 'ارائه')}: ${p.name}`, kioskOk: false })),
    ],
    [apps, dashboards, forms, presentations, s],
  );
  const [key, setKey] = useState('');
  const [kiosk, setKiosk] = useState(true);
  const [lock, setLock] = useState(false);
  const [only, setOnly] = useState(false);
  const [enc, setEnc] = useState(false);
  const item = items.find((i) => i.key === key);

  const go = () => {
    const start: StandaloneStart | undefined = item ? { kind: item.kind, id: item.id, kiosk: kiosk && item.kioskOk, lock: kiosk && item.kioskOk && lock, only } : undefined;
    onClose();
    if (enc) {
      setPendingStandaloneStart(start);
      openPasswordPrompt({ mode: 'encrypt', as: 'html' });
    } else void saveStandaloneHtml(undefined, start);
  };
  return (
    <Modal
      title={s('Offline HTML — startup options', 'خروجی HTML آفلاین — تنظیم شروع')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="sa-go" disabled={!canSaveStandalone()} onClick={go}>{s('Save HTML', 'ذخیرهٔ HTML')}</button>
        </>
      }
    >
      <div className="col" style={{ gap: 12 }} data-testid="sa-dialog">
        <label className="col" style={{ gap: 4 }}>
          <span className="label">{s('When the file opens, start on', 'هنگام باز شدن فایل، شروع با')}</span>
          <select className="select" data-testid="sa-start" dir="auto" value={key} onChange={(e) => setKey(e.target.value)}>
            <option value="">{s('The normal workspace (nothing special)', 'محیط کامل برنامه (حالت معمول)')}</option>
            {items.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
          </select>
        </label>
        <label className="check" style={{ opacity: item?.kioskOk ? 1 : 0.5 }}>
          <input type="checkbox" data-testid="sa-kiosk" disabled={!item?.kioskOk} checked={kiosk && !!item?.kioskOk} onChange={(e) => setKiosk(e.target.checked)} />{' '}
          {s('Full screen: show only this item, without menus or code', 'تمام‌صفحه: فقط همین مورد، بدون منو و کد نمایش داده شود')}
        </label>
        <label className="check" style={{ opacity: item?.kioskOk && kiosk ? 1 : 0.5 }}>
          <input type="checkbox" data-testid="sa-lock" disabled={!item?.kioskOk || !kiosk} checked={lock && !!item?.kioskOk && kiosk} onChange={(e) => setLock(e.target.checked)} />{' '}
          {s('Lock: Shift+click and #full do not open the workspace', 'قفل: Shift+کلیک و #full محیط کامل را باز نکنند')}
        </label>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          {s('Hold Shift and click anywhere in the page to open the whole workspace (like holding Shift to open an Access database). Adding #full to the address does the same. This only hides the interface: without a password, the data is still readable inside the file.', 'برای باز کردن محیط کامل، Shift را نگه دارید و در صفحه کلیک کنید (مثل نگه داشتن Shift هنگام باز کردن Access). افزودن #full به آدرس هم همین کار را می‌کند. این فقط رابط را پنهان می‌کند: بدون رمز عبور، داده‌ها داخل فایل همچنان خواناست.')}
        </p>
        <label className="check" style={{ opacity: item ? 1 : 0.5 }}>
          <input type="checkbox" data-testid="sa-only" disabled={!item} checked={only && !!item} onChange={(e) => setOnly(e.target.checked)} />{' '}
          {s('Include only the data this item needs (smaller file, no other tables or sheets)', 'فقط داده‌های لازم برای همین مورد در فایل بیاید (فایل کوچک‌تر، بدون جدول‌ها و برگه‌های دیگر)')}
        </label>
        <label className="check">
          <input type="checkbox" data-testid="sa-enc" checked={enc} onChange={(e) => setEnc(e.target.checked)} /> {s('Protect with a password', 'محافظت با رمز عبور')}
        </label>
      </div>
    </Modal>
  );
}
