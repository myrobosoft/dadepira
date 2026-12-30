import { useState } from 'react';
import { LIGHT_GROUPS, readLight, type LightOptions } from '../core/lightCopy';
import { openPasswordPrompt } from '../store/actions';
import { useStore } from '../store/store';
import { useSx } from './sheet/sxText';
import { Modal } from './ui';
import { saveLightHtml } from './projectIO';

/** Choose what a second, lighter copy of the page contains. The open file is never changed. */
export function LightCopyDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const protectedProject = useStore((x) => x.protectedProject);
  const own = readLight(); // made from a light copy: what was left out cannot be brought back here
  const noEditorHere = own?.editor === false;
  const noAnalystHere = own?.analyst === false;
  const [groups, setGroups] = useState<string[]>(['sheets', 'data', 'dashboard']);
  const [editor, setEditor] = useState(false);
  const [analyst, setAnalyst] = useState(false);
  const [enc, setEnc] = useState(false);
  const useEditor = editor && !noEditorHere;
  const views = LIGHT_GROUPS.filter((g) => groups.includes(g.id) && (g.id !== 'report' || useEditor)).flatMap((g) => [...g.views]);

  const go = () => {
    const light: LightOptions = { views, editor: useEditor, analyst: useEditor && analyst && !noAnalystHere };
    onClose();
    if (enc || protectedProject) openPasswordPrompt({ mode: 'encrypt', as: 'html', light });
    else void saveLightHtml(light);
  };
  return (
    <Modal
      title={s('Light copy (a new file)', 'نسخهٔ سبک (فایل جدید)')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{s('Cancel', 'انصراف')}</button>
          <button className="btn primary" data-testid="lc-go" disabled={!views.length} onClick={go}>{s('Save light copy', 'ذخیرهٔ نسخهٔ سبک')}</button>
        </>
      }
    >
      <div className="col" style={{ gap: 8 }} data-testid="lc-dialog">
        <span className="label">{s('Pages in the menu of the copy', 'صفحه‌هایی که در منوی نسخه باشند')}</span>
        {LIGHT_GROUPS.map((g) => {
          const off = g.id === 'report' && !useEditor;
          return (
            <label key={g.id} className="check" style={{ opacity: off ? 0.5 : 1 }}>
              <input type="checkbox" data-testid={`lc-${g.id}`} disabled={off} checked={groups.includes(g.id) && !off} onChange={(e) => setGroups(e.target.checked ? [...groups, g.id] : groups.filter((x) => x !== g.id))} />{' '}
              {s(g.en, g.fa)}
            </label>
          );
        })}
        <span className="label">{s('Heavy parts (each adds roughly 1 MB)', 'بخش‌های سنگین (هر کدام حدود ۱ مگابایت)')}</span>
        <label className="check" style={{ opacity: noEditorHere ? 0.5 : 1 }}>
          <input type="checkbox" data-testid="lc-editor" disabled={noEditorHere} checked={useEditor} onChange={(e) => setEditor(e.target.checked)} />{' '}
          {s('Document editor (designing reports and forms)', 'ویرایشگر سند (طراحی گزارش و فرم)')}
        </label>
        <label className="check" style={{ opacity: useEditor && !noAnalystHere ? 1 : 0.5 }}>
          <input type="checkbox" data-testid="lc-analyst" disabled={!useEditor || noAnalystHere} checked={useEditor && analyst && !noAnalystHere} onChange={(e) => setAnalyst(e.target.checked)} />{' '}
          {s('Data analysis assistant (inside the editor)', 'دستیار تحلیل داده (داخل ویرایشگر)')}
        </label>
        <label className="check">
          <input type="checkbox" data-testid="lc-enc" disabled={protectedProject} checked={enc || protectedProject} onChange={(e) => setEnc(e.target.checked)} /> {s('Protect with a password', 'محافظت با رمز عبور')}
        </label>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>
          {s('All the data goes into the copy, and this file stays as it is. To get the left-out parts back, save the project in the copy and open or merge that file in the full version.', 'همهٔ داده‌ها در نسخهٔ سبک می‌آید و همین فایل دست نمی‌خورد. برای برگشتن بخش‌های حذف‌شده، در نسخهٔ سبک «ذخیرهٔ پروژه» را بزنید و آن فایل را در نسخهٔ کامل باز یا ادغام کنید.')}
        </p>
      </div>
    </Modal>
  );
}
