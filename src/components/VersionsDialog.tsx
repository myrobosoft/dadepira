import { useCallback, useEffect, useState } from 'react';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';
import { useStore } from '../store/store';
import { activeProjectKey } from '../store/persistence';
import { INTERVALS, ago } from '../core/versions';
import type { VersionMeta } from '../core/versions';
import { deleteVersion, getInterval, listVersions, readVersion, setIntervalMin, takeVersion, versionsAllowed } from '../store/versions';
import { loadProject, toast } from '../store/actions';
import { parseProject } from '../core/storage';
import { downloadText } from '../core/exporters';
import { humanSize } from '../core/attachments';

/** Automatic versions of this project, kept only in this browser: restore, download, delete, save one now. */
export function VersionsDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const fa = useStore((x) => x.lang) === 'fa';
  const level = useStore((x) => x.accessLevel);
  const key = activeProjectKey();
  const [list, setList] = useState<VersionMeta[] | null>(null);
  const [every, setEvery] = useState(getInterval());
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const allowed = versionsAllowed();
  const refresh = useCallback(async () => { setList(key ? await listVersions(key) : []); }, [key]);
  useEffect(() => { void refresh(); }, [refresh]);

  const when = (m: VersionMeta) => new Date(m.at).toLocaleString(fa ? 'fa-IR' : undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const why = (m: VersionMeta) => (m.reason === 'manual' ? s('Saved by you', 'ذخیرهٔ دستی') : m.reason === 'before-restore' ? s('Before a restore', 'پیش از بازگردانی') : s('Automatic', 'خودکار'));

  const saveNow = async () => {
    if (!key) return;
    setBusy(true);
    const m = await takeVersion(key, 'manual', label.trim() || undefined, true);
    setBusy(false);
    setLabel('');
    toast(m ? 'success' : 'error', m ? s('Version saved.', 'نسخه ذخیره شد.') : s('Could not save a version (browser storage may be blocked or full).', 'نسخه ذخیره نشد (ذخیره‌سازی مرورگر بسته یا پر است).'));
    await refresh();
  };
  const restore = async (m: VersionMeta) => {
    if (!key) return;
    if (!window.confirm(s(`Restore the version from ${when(m)}? Your current state is saved as a version first, so you can come back.`, `نسخهٔ ${when(m)} بازگردانده شود؟ وضعیت فعلی پیش از آن به‌عنوان یک نسخه ذخیره می‌شود تا بتوانی برگردی.`))) return;
    setBusy(true);
    try {
      const text = await readVersion(key, m.id);
      if (!text) { toast('error', s('This version could not be read.', 'این نسخه خوانده نشد.')); return; }
      const snap = parseProject(text);
      await takeVersion(key, 'before-restore', undefined, true);
      loadProject(snap);
      toast('success', s('Version restored.', 'نسخه بازگردانده شد.'));
      onClose();
    } catch (e) {
      toast('error', String(e));
    } finally { setBusy(false); }
  };
  const download = async (m: VersionMeta) => {
    if (!key) return;
    const text = await readVersion(key, m.id);
    if (text) downloadText(`${(m.name || 'project').replace(/[^\p{L}\p{N}_-]+/gu, '_')}-${new Date(m.at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`, text, 'application/json');
  };
  const del = async (m: VersionMeta) => { if (key) { await deleteVersion(key, m.id); await refresh(); } };

  return (
    <Modal title={s('Versions of this project', 'نسخه‌های این پروژه')} onClose={onClose} narrow
      footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div className="col" style={{ gap: 8, maxHeight: '70vh', overflow: 'auto' }}>
        <p className="hint">{s('Versions are kept only in this browser, next to the automatic copy, and are removed when that copy is removed. They are not a backup: save the project file too.', 'نسخه‌ها فقط در همین مرورگر و کنار نسخهٔ خودکار می‌مانند و با پاک شدن آن پاک می‌شوند. پشتیبان نیستند: فایل پروژه را هم ذخیره کن.')}</p>
        {!allowed && <p className="hint" data-testid="ver-off">{s('Versions are off: the browser copy is off or the project is password-protected (its plain text is never stored here).', 'نسخه‌ها خاموش است: نسخهٔ مرورگر خاموش است یا پروژه رمز دارد (متن ساده‌اش هیچ‌جا ذخیره نمی‌شود).')}</p>}
        <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label>{s('Automatic version every', 'نسخهٔ خودکار هر')} <select className="input" data-testid="ver-every" value={every} onChange={(e) => { const v = Number(e.target.value); setEvery(v); setIntervalMin(v); }}>
            {INTERVALS.map((m) => <option key={m} value={m}>{m === 0 ? s('never', 'هرگز') : `${m} ${s('min', 'دقیقه')}`}</option>)}
          </select></label>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <input className="input" data-testid="ver-label" style={{ flex: 1 }} placeholder={s('Name for this version (optional)', 'نام این نسخه (اختیاری)')} value={label} onChange={(e) => setLabel(e.target.value)} />
          <button className="btn primary" data-testid="ver-save" disabled={busy || !key} onClick={() => void saveNow()}>{s('Save a version now', 'ذخیرهٔ نسخه')}</button>
        </div>
        {level !== 'admin' && <p className="hint">{s('Restoring needs the admin level.', 'بازگردانی به سطح مدیر نیاز دارد.')}</p>}
        {list === null ? <p className="hint">…</p> : list.length === 0 ? <p className="hint" data-testid="ver-empty">{s('No versions yet.', 'هنوز نسخه‌ای نیست.')}</p> : (
          <div data-testid="ver-list">
            {list.map((m) => (
              <div key={m.id} className="ver-row" data-testid="ver-row" dir="auto">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b>{when(m)}</b> <span className="muted">({ago(Date.now() - m.at, fa)})</span>
                  <div className="hint">{why(m)}{m.label ? ` · ${m.label}` : ''} · {m.tables} {s('tables', 'جدول')} · {m.rows.toLocaleString()} {s('rows', 'ردیف')} · {humanSize(m.bytes)}{m.name ? ` · ${m.name}` : ''}</div>
                </div>
                <button className="btn sm" data-testid="ver-restore" disabled={busy || level !== 'admin'} onClick={() => void restore(m)}>{s('Restore', 'بازگردانی')}</button>
                <button className="btn sm" data-testid="ver-download" onClick={() => void download(m)}>⬇</button>
                <button className="btn sm" data-testid="ver-delete" aria-label={s('Delete', 'حذف')} onClick={() => void del(m)}>✕</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
