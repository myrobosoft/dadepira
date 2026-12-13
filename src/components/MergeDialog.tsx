import { useRef, useState } from 'react';
import { Modal } from './ui';
import { useSx } from './sheet/sxText';
import { useFmt } from '../i18n';
import { getState } from '../store/store';
import { applyMergedProject, toast } from '../store/actions';
import { ProjectFormatError, parseProject } from '../core/storage';
import type { ProjectSnapshot } from '../core/storage';
import { isEncryptedText } from '../core/crypto';
import { ITEM_KINDS, mergeProjects, planMerge } from '../core/mergeProject';
import type { MergePlan, TableChoice } from '../core/mergeProject';
import { currentProjectJson } from './projectIO';

const KIND_NAMES: Record<string, [string, string]> = {
  relations: ['Relations', 'ارتباط‌ها'], queries: ['Queries', 'پرس‌وجوها'], dashboards: ['Dashboards', 'داشبوردها'], presentations: ['Presentations', 'ارائه‌ها'],
  reports: ['Reports', 'گزارش‌ها'], forms: ['Forms', 'فرم‌ها'], apps: ['Apps', 'برنامه‌ها'], surveys: ['Surveys', 'نظرسنجی‌ها'], decisions: ['Decisions', 'تصمیم‌ها'],
  sheets: ['Sheets', 'کاربرگ‌ها'], themes: ['Themes', 'قالب‌ها'], functions: ['Functions', 'توابع'],
};

/** Merge another project file into the open one: new things are added, same things skipped, differing tables are your choice. */
export function MergeDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const fmt = useFmt();
  const fileRef = useRef<HTMLInputElement>(null);
  const [other, setOther] = useState<{ name: string; snap: ProjectSnapshot } | null>(null);
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [choice, setChoice] = useState<Record<string, TableChoice>>({});
  const [warn, setWarn] = useState<string[]>([]);

  const load = async (f: File) => {
    const text = await f.text();
    if (isEncryptedText(text)) { toast('error', s('This file is password-protected. Open it once, remove the password and save it, then merge.', 'این فایل رمز دارد. یک بار بازش کن، رمز را بردار و ذخیره کن، بعد ادغام کن.')); return; }
    let snap: ProjectSnapshot;
    try { snap = parseProject(text); } catch (e) { toast('error', e instanceof ProjectFormatError ? s('This is not a DadePira project file.', 'این فایل پروژهٔ داده‌پیرا نیست.') : String(e)); return; }
    const cur = parseProject(currentProjectJson(getState().projectName));
    const p = planMerge(cur, snap);
    setOther({ name: f.name, snap });
    setPlan(p);
    setChoice(Object.fromEntries(p.tables.filter((t) => t.status === 'conflict').map((t) => [t.name, t.suggested])));
    setWarn([]);
  };

  const go = () => {
    if (!other) return;
    const cur = parseProject(currentProjectJson(getState().projectName));
    const r = mergeProjects(cur, other.snap, choice);
    applyMergedProject(r.snapshot, r.addedFunctions);
    const n = ITEM_KINDS.reduce((a, k) => a + r.added[k], 0);
    toast('success', `${fmt(n)} ${s('items added', 'مورد اضافه شد')}${r.rowsAdded ? ` · ${fmt(r.rowsAdded)} ${s('rows added', 'ردیف اضافه شد')}` : ''}`);
    if (r.addedFunctions) toast('info', s('Functions from the other file are untrusted until you approve them.', 'توابع فایل دیگر تا تأیید تو اجرا نمی‌شوند.'), 8000);
    if (r.warnings.length) { setWarn(r.warnings); setPlan(null); setOther(null); } else onClose();
  };

  const conflicts = plan?.tables.filter((t) => t.status === 'conflict') ?? [];
  const newT = plan?.tables.filter((t) => t.status === 'new') ?? [];
  const sameT = plan?.tables.filter((t) => t.status === 'same') ?? [];
  return (
    <Modal title={s('Merge another project file', 'ادغام یک فایل پروژهٔ دیگر')} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>{plan && <button className="btn primary" data-testid="mg-go" onClick={go}>{s('Merge', 'ادغام')}</button>}</>}>
      <div className="col" style={{ gap: 8 }}>
        <p className="hint">{s('Two people can work on their own copies and then merge. Nothing of yours is overwritten unless you choose “Replace”. Save your project first — merging cannot be fully undone.', 'دو نفر می‌توانند هرکدام روی نسخهٔ خودشان کار کنند و بعد ادغام کنند. چیزی از پروژهٔ تو رونویسی نمی‌شود مگر «جایگزین» را انتخاب کنی. اول پروژه را ذخیره کن — ادغام کامل برگشت‌پذیر نیست.')}</p>
        <input ref={fileRef} type="file" hidden accept=".json,application/json" data-testid="mg-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
        <div><button className="btn" data-testid="mg-pick" onClick={() => fileRef.current?.click()}>{other ? s('Choose another file…', 'انتخاب فایل دیگر…') : s('Choose project file…', 'انتخاب فایل پروژه…')}</button> {other && <span dir="auto" className="hint">{other.name}</span>}</div>
        {plan && (
          <div data-testid="mg-plan" className="col" style={{ gap: 6 }}>
            <div>{s('Tables', 'جدول‌ها')}: {fmt(newT.length)} {s('new', 'جدید')} · {fmt(sameT.length)} {s('identical', 'یکسان')} · {fmt(conflicts.length)} {s('differ', 'متفاوت')}</div>
            {newT.length > 0 && <div className="hint" dir="auto">{s('Will be added', 'اضافه می‌شود')}: {newT.map((t) => t.name).join('، ')}</div>}
            {conflicts.map((t) => (
              <div key={t.name} className="row" style={{ gap: 8, alignItems: 'center' }} data-testid="mg-conflict">
                <b dir="auto">{t.name}</b>
                <select className="select" data-testid="mg-choice" aria-label={t.name} value={choice[t.name]} onChange={(e) => setChoice({ ...choice, [t.name]: e.target.value as TableChoice })}>
                  <option value="rows" disabled={!t.compatible}>{s(`Add their new rows (${t.newRows})`, `افزودن ردیف‌های تازهٔ آن‌ها (${fmt(t.newRows)})`)}</option>
                  <option value="copy">{s('Keep both (add as a copy)', 'نگه داشتن هر دو (افزودن به‌صورت کپی)')}</option>
                  <option value="replace">{s('Replace mine with theirs', 'جایگزین کردن با نسخهٔ آن‌ها')}</option>
                  <option value="skip">{s('Skip', 'نادیده گرفتن')}</option>
                </select>
              </div>
            ))}
            {Object.entries(plan.items).filter(([, v]) => v.new + v.same + v.conflict > 0).map(([k, v]) => (
              <div key={k} className="hint">{s(...KIND_NAMES[k] as [string, string])}: {fmt(v.new)} {s('new', 'جدید')} · {fmt(v.same)} {s('identical', 'یکسان')}{v.conflict ? ` · ${fmt(v.conflict)} ${s('differ (kept as copies)', 'متفاوت (به‌صورت کپی)')}` : ''}</div>
            ))}
          </div>
        )}
        {warn.length > 0 && <div data-testid="mg-warn"><b>{s('Please check', 'لطفاً بررسی کن')}</b><ul>{warn.map((w, i) => <li key={i} dir="auto">{w}</li>)}</ul></div>}
      </div>
    </Modal>
  );
}
