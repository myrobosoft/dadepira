import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { backupDue, daysSince, getBackup, getBackupDays, snoozeBackup } from '../core/backupReminder';
import { useStore } from '../store/store';
import { backupProject } from '../store/backupKey';
import { saveProjectFile } from './projectIO';

/** A small card that asks to save a copy of the project as a file when too long has passed (see core/backupReminder). */
export function BackupReminder() {
  const fa = useStore((s) => s.lang) === 'fa';
  const dirty = useStore((s) => s.fileDirty);
  const hasData = useStore((s) => s.tables.length > 0 || s.sheets.length > 0 || s.presentations.length > 0 || s.queries.length > 0);
  const [now, setNow] = useState(() => Date.now());
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { setNow(Date.now()); setGone(false); }, [dirty]);
  const k = backupProject();
  const st = getBackup(k);
  if (gone || !backupDue(st, getBackupDays(), dirty, hasData, now)) return null;
  const d = daysSince(st, now);
  const msg = d === null
    ? (fa ? 'این پروژه هنوز در فایل ذخیره نشده است. نسخه‌ای از آن را در یک فایل نگه دارید تا با پاک شدن اطلاعات مرورگر از دست نرود.' : 'This project has never been saved to a file. Keep a copy so it survives clearing the browser data.')
    : (fa ? `آخرین ذخیره در فایل ${d} روز پیش بوده و تغییرات تازه‌ای دارید. یک نسخهٔ پشتیبان ذخیره کنید.` : `Your last saved file is ${d} day(s) old and you have newer changes. Save a backup copy.`);
  return createPortal(
    <div className="backup-card" role="status" data-testid="backup-reminder">
      <div className="backup-msg" dir="auto">{msg}</div>
      <div className="backup-actions">
        <button className="btn primary sm" data-testid="backup-save" onClick={() => { void saveProjectFile(); setGone(true); }}>{fa ? 'ذخیره در فایل' : 'Save to file'}</button>
        <button className="btn sm" data-testid="backup-later" onClick={() => { snoozeBackup(k); setGone(true); }}>{fa ? 'فردا یادآوری کن' : 'Remind me tomorrow'}</button>
      </div>
    </div>,
    document.body,
  );
}
