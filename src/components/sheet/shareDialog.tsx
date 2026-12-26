import { useEffect, useState } from 'react';
import { canShareFolder, pickFolder } from '../../core/collab/fsDir';
import { forgetLastShare, loadLastShare, reopenShare, saveLastShare } from '../../core/collab/lastShare';
import type { LastShare, ShareRef } from '../../core/collab/lastShare';
import { httpDir, pingServer } from '../../core/collab/httpDir';
import { rotateKey, newIdentity, openIdentity, openProject, pendingJoins, requestJoin, setMember, createProject, sealIdentity } from '../../core/collab/secure';
import type { Dir, Identity, Role } from '../../core/collab/secure';
import { lastLamportOf, collabSession, reapplyRejected, dismissRejected, setCollabSession, startCollab, stopCollab, syncNow, useCollab } from '../../store/collab';
import { askConfirm, toast } from '../../store/actions';
import { Modal } from '../ui';
import { parseRangeText } from '../../core/a1';
import type { Perm, SheetRule, WholeRule } from '../../core/collab/permissions';
import { COLLECTIONS } from '../../core/collab/projectSync';
import { currentPerm, setPermissions } from '../../store/collab';
import { getState } from '../../store/store';
import { useSx } from './sxText';

const KEY = 'dadepira.collab.identity';
// the admin of a project seen on this device: a different one later means the folder was tampered with
const pinKey = (project: string) => 'dadepira.collab.admin.' + project;
const readPin = (project: string): string | null => { try { return localStorage.getItem(pinKey(project)); } catch { return null; } };
const savePin = (project: string, fp: string) => { try { localStorage.setItem(pinKey(project), fp); } catch { /* private mode */ } };
const load = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
let unlocked: Identity | null = null;

function PermEditor({ members }: { members: { id: string; name: string; role: Role }[] }) {
  const s = useSx();
  const cv = useCollab();
  const [rng, setRng] = useState<Record<string, string>>({});
  void cv.rev;
  const perm = currentPerm();
  const editors = members.filter((m) => m.role === 'editor');
  const put = (id: string, rule: SheetRule | null) => {
    const next: Perm = { sheets: { ...perm.sheets } };
    if (rule && (rule.lock || rule.editors || rule.ranges?.length)) next.sheets[id] = rule; else delete next.sheets[id];
    setPermissions(next);
  };
  return (
    <fieldset data-testid="share-perm"><legend>{s('Permissions (admin)', 'دسترسی‌ها (مدیر)')}</legend>
      {getState().sheets.map((sh) => {
        const r: SheetRule = perm.sheets[sh.id] ?? {};
        const mode = r.lock ? 'lock' : r.editors ? 'some' : 'all';
        return (
          <div key={sh.id} style={{ marginBottom: 8 }}>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <b>{sh.name}</b>
              <select data-testid="perm-mode" value={mode} onChange={(e) => { const v = e.target.value; put(sh.id, { ...r, lock: v === 'lock' || undefined, editors: v === 'some' ? r.editors ?? [] : undefined }); }}>
                <option value="all">{s('Everyone who can edit', 'همهٔ ویرایشگران')}</option>
                <option value="lock">{s('Only the admin', 'فقط مدیر')}</option>
                <option value="some">{s('Chosen members', 'اعضای انتخابی')}</option>
              </select>
              {mode === 'some' && editors.map((m) => (
                <label key={m.id}><input type="checkbox" checked={r.editors?.includes(m.id) ?? false} onChange={(e) => put(sh.id, { ...r, editors: e.target.checked ? [...(r.editors ?? []), m.id] : (r.editors ?? []).filter((x) => x !== m.id) })} /> {m.name}</label>
              ))}
            </div>
            {(r.ranges ?? []).map((g, i) => (
              <div key={i} className="hint">{s('Range', 'محدوده')} {g.r1 + 1}:{g.r2 + 1} / {g.c1 + 1}:{g.c2 + 1} → {g.editors.map((id) => members.find((m) => m.id === id)?.name ?? id).join('، ') || s('admin only', 'فقط مدیر')} <button className="btn" onClick={() => put(sh.id, { ...r, ranges: (r.ranges ?? []).filter((_, j) => j !== i) })}>✕</button></div>
            ))}
            <div className="row" style={{ gap: 6 }}>
              <input data-testid="perm-range" style={{ width: 110 }} placeholder="A1:C10" value={rng[sh.id] ?? ''} onChange={(e) => setRng({ ...rng, [sh.id]: e.target.value })} />
              <button className="btn" data-testid="perm-range-add" onClick={() => {
                const rc = parseRangeText(rng[sh.id] ?? '');
                if (!rc) return;
                put(sh.id, { ...r, ranges: [...(r.ranges ?? []), { r1: rc.r1, c1: rc.c1, r2: rc.r2, c2: rc.c2, editors: [] }] });
                setRng({ ...rng, [sh.id]: '' });
              }}>{s('Admin-only range', 'محدودهٔ فقط مدیر')}</button>
            </div>
          </div>
        );
      })}
      <div style={{ marginTop: 8 }}><b>{s('Data tables and other objects', 'جدول‌های داده و اشیای دیگر')}</b></div>
      {([['tables', getState().tables.map((t) => t.name)], ['collections', [...COLLECTIONS] as string[]]] as const).map(([kind, names]) => names.map((nm) => {
        const r: WholeRule = (perm[kind] ?? {})[nm] ?? {};
        const mode = r.lock ? 'lock' : r.ownRows ? 'own' : r.editors ? 'some' : 'all';
        const putW = (rule: WholeRule) => {
          const next: Perm = { ...perm, [kind]: { ...(perm[kind] ?? {}) } };
          if (rule.lock || rule.editors || rule.ownRows) (next[kind] as Record<string, WholeRule>)[nm] = rule; else delete (next[kind] as Record<string, WholeRule>)[nm];
          setPermissions(next);
        };
        return (
          <div key={kind + nm} className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
            <b>{kind === 'tables' ? '▦ ' : '◧ '}{nm}</b>
            <select data-testid={`perm-${kind}-mode`} value={mode} onChange={(e) => { const v = e.target.value; putW({ lock: v === 'lock' || undefined, ownRows: v === 'own' || undefined, editors: v === 'some' ? r.editors ?? [] : undefined }); }}>
              <option value="all">{s('Everyone who can edit', 'همهٔ ویرایشگران')}</option>
              <option value="lock">{s('Only the admin', 'فقط مدیر')}</option>
              <option value="some">{s('Chosen members', 'اعضای انتخابی')}</option>
              {kind === 'tables' && <option value="own">{s('Each member edits only their own rows', 'هر عضو فقط ردیف‌های خودش')}</option>}
            </select>
            {mode === 'some' && editors.map((m) => (
              <label key={m.id}><input type="checkbox" checked={r.editors?.includes(m.id) ?? false} onChange={(e) => putW({ editors: e.target.checked ? [...(r.editors ?? []), m.id] : (r.editors ?? []).filter((x) => x !== m.id) })} /> {m.name}</label>
            ))}
          </div>
        );
      }))}
      <p className="hint">{s('Enforced by every honest copy of the app. A member who modifies the app itself could still write such changes, but everyone else ignores them.', 'هر نسخهٔ درست برنامه این قواعد را اعمال می‌کند. عضوی که خود برنامه را دستکاری کند می‌تواند چنین تغییری بنویسد، اما بقیه آن را نادیده می‌گیرند.')}</p>
    </fieldset>
  );
}

const ROLES: Role[] = ['editor', 'viewer', 'admin', 'revoked'];

/** Sharing a workbook through a shared folder (LAN share, synced folder, USB): create / join / manage members / rejected edits. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const s = useSx();
  const cv = useCollab();
  const [me, setMe] = useState<Identity | null>(unlocked);
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState<{ name: string; dir: Dir; ref?: ShareRef } | null>(null);
  const [last, setLast] = useState<LastShare | null>(null);
  const [srvUrl, setSrvUrl] = useState('');
  const [srvTok, setSrvTok] = useState('');
  const [project, setProject] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [pend, setPend] = useState<{ id: string; name: string; fingerprint: string }[]>([]);
  const [, bump] = useState(0);
  const sess = collabSession();

  useEffect(() => {
    if (!cv.active || !sess || sess.role !== 'admin') { setPend([]); return; }
    let live = true;
    const go = () => pendingJoins(sess).then((p) => { if (live) setPend(p); }).catch(() => undefined);
    void go();
    const t = setInterval(go, 4000);
    return () => { live = false; clearInterval(t); };
  }, [cv.active, sess, cv.rev]);

  useEffect(() => { void loadLastShare().then((l) => setLast(l ?? null)); }, [cv.active]);

  const remember = (f: { name: string; ref?: ShareRef }) => {
    const st = getState();
    if (f.ref && st.autosaveOn && !st.protectedProject) void saveLastShare({ name: f.name, ref: f.ref });
  };

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr('');
    try { await f(); } catch (e) { setErr(String((e as Error).message || e)); } finally { setBusy(false); }
  };

  const hasId = !!load();
  const unlock = () => run(async () => {
    if (pw.length < 8) throw new Error(s('Password: at least 8 characters', 'گذرواژه حداقل ۸ نویسه'));
    if (hasId) unlocked = await openIdentity(load()!, pw);
    else {
      if (!name.trim()) throw new Error(s('Enter your name', 'نام خود را وارد کنید'));
      unlocked = await newIdentity(name.trim());
      try { localStorage.setItem(KEY, await sealIdentity(unlocked, pw)); } catch { /* private mode */ }
    }
    setMe(unlocked); setPw('');
  });

  const pick = () => run(async () => { const f = await pickFolder(); if (f) setFolder({ name: f.name, dir: f.dir, ...(f.handle ? { ref: { kind: 'folder', handle: f.handle } } : {}) }); });

  const connect = () => run(async () => {
    const url = srvUrl.trim();
    if (!/^https?:\/\//.test(url)) throw new Error(s('The address must start with http:// or https://', 'نشانی باید با http:// یا https:// شروع شود'));
    await pingServer(url, srvTok);
    setFolder({ name: url, dir: httpDir(url, srvTok), ref: { kind: 'server', url } });
  });

  const create = () => run(async () => {
    if (!folder || !me) return;
    const sn = await createProject(folder.dir, me, project.trim() || folder.name);
    savePin(sn.manifest.project, sn.adminFp);
    await startCollab(sn, true, sn.manifest.name);
    remember(folder);
  });

  const reconnect = () => run(async () => {
    if (!last) return;
    let dir: Dir;
    try { dir = await reopenShare(last); }
    catch {
      if (last.ref.kind === 'server') setSrvUrl(last.ref.url);
      throw new Error(s('Could not reach it again. Choose the folder (or enter the server address and token) below.', 'دسترسی دوباره ممکن نشد. پوشه را دوباره انتخاب کنید (یا نشانی و توکن سرور را بزنید).'));
    }
    const f = { name: last.name, dir, ref: last.ref };
    setFolder(f);
    await enter(f);
  });

  const join = () => run(async () => { if (folder) await enter(folder); });

  const enter = async (folder: { name: string; dir: Dir; ref?: ShareRef }) => {
    if (!me) return;
    let sn;
    try { sn = await openProject(folder.dir, me, ''); }
    catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code === 'not-member') { await requestJoin(folder.dir, me); setWaiting(true); return; }
      if (code === 'no-project') throw new Error(s('There is no shared project in this folder yet.', 'در این پوشه هنوز پروژهٔ مشترکی نیست.'));
      throw e;
    }
    const pin = readPin(sn.manifest.project);
    if (pin && pin !== sn.adminFp) throw new Error(s('The admin of this project is not the one you joined before. Someone may have changed the folder; ask the admin.', 'مدیر این پروژه همان کسی نیست که قبلاً به او پیوسته بودید. شاید کسی پوشه را دست‌کاری کرده باشد؛ از مدیر بپرسید.'));
    askConfirm({
      title: s('Join shared project', 'پیوستن به پروژهٔ مشترک'),
      message: s('Everything in your current project (sheets, data tables, queries, dashboards, reports, presentations and the rest) will be replaced by the shared project. Save your own work to a file first if you need it.', 'همهٔ چیزهای پروژهٔ فعلی شما (برگه‌ها، جدول‌ها، پرسمان‌ها، داشبوردها، گزارش‌ها، ارائه‌ها و بقیه) با پروژهٔ مشترک جایگزین می‌شود. اگر کار خودتان را لازم دارید، اول در یک فایل ذخیره کنید.'),
      confirmLabel: s('Join', 'پیوستن'),
      onConfirm: () => { savePin(sn.manifest.project, sn.adminFp); void startCollab(sn, false, sn.manifest.name).then(() => remember(folder)).catch((e) => toast('error', String(e.message || e))); },
    });
  };

  const members = sess?.manifest.members ?? [];
  const act = (id: string, role: Role) => run(async () => {
    const cur = collabSession();
    if (!cur) return;
    const since = role === 'revoked' ? lastLamportOf(id) : undefined;
    setCollabSession(await setMember(cur, id, role, since));
    bump((x) => x + 1);
  });

  return (
    <Modal title={s('Share project', 'اشتراک پروژه')} onClose={onClose} wide footer={<button className="btn" onClick={onClose}>{s('Close', 'بستن')}</button>}>
      <div data-testid="share-dialog">
        {!canShareFolder() && <p className="hint">{s('This browser cannot open folders. Use Chrome / Edge, or the desktop app.', 'این مرورگر نمی‌تواند پوشه باز کند. از Chrome / Edge یا برنامهٔ دسکتاپ استفاده کنید.')}</p>}
        {err && <p className="err" data-testid="share-err">{err}</p>}

        {!me && (
          <div className="stack">
            <p>{hasId ? s('Enter the password of your sharing identity.', 'گذرواژهٔ هویت اشتراک خود را وارد کنید.') : s('First, create your sharing identity. It stays on this device, protected by a password; nobody can recover it for you.', 'ابتدا هویت اشتراک خود را بسازید. روی همین دستگاه و با گذرواژه محافظت می‌شود و قابل بازیابی نیست.')}</p>
            {!hasId && <input data-testid="share-name" placeholder={s('Your name', 'نام شما')} value={name} onChange={(e) => setName(e.target.value)} />}
            <input data-testid="share-pw" type="password" placeholder={s('Password', 'گذرواژه')} value={pw} onChange={(e) => setPw(e.target.value)} />
            <button className="btn primary" disabled={busy} onClick={() => void unlock()} data-testid="share-unlock">{hasId ? s('Unlock', 'باز کردن') : s('Create identity', 'ساخت هویت')}</button>
          </div>
        )}

        {me && !cv.active && (
          <div className="stack">
            {last && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                <button className="btn primary" disabled={busy} onClick={() => void reconnect()} data-testid="share-reconnect">{s('Reconnect to', 'اتصال دوباره به')} «{last.name}»</button>
                <button className="btn" onClick={() => { void forgetLastShare().then(() => setLast(null)); }}>{s('Forget', 'فراموش کن')}</button>
              </div>
            )}
            <div className="row"><button className="btn" onClick={() => void pick()} disabled={busy || !canShareFolder()} data-testid="share-pick">{folder ? '📁 ' + folder.name : s('Choose shared folder…', 'انتخاب پوشهٔ مشترک…')}</button></div>
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              <input data-testid="share-srv-url" style={{ minWidth: 220 }} placeholder={s('or a server address, e.g. http://192.168.1.10:8787', 'یا نشانی سرور، مثلاً http://192.168.1.10:8787')} value={srvUrl} onChange={(e) => setSrvUrl(e.target.value)} />
              <input data-testid="share-srv-token" type="password" style={{ width: 130 }} placeholder={s('Server token', 'توکن سرور')} value={srvTok} onChange={(e) => setSrvTok(e.target.value)} />
              <button className="btn" data-testid="share-srv-connect" disabled={busy || !srvUrl.trim()} onClick={() => void connect()}>{s('Connect', 'اتصال')}</button>
            </div>
            {folder && (
              <>
                <fieldset><legend>{s('Create a new project here', 'ساخت پروژهٔ جدید در این پوشه')}</legend>
                  <input placeholder={s('Project name', 'نام پروژه')} value={project} onChange={(e) => setProject(e.target.value)} />
                  <button className="btn primary" disabled={busy} onClick={() => void create()} data-testid="share-create">{s('Create and share this project', 'ساخت و اشتراک این پروژه')}</button>
                </fieldset>
                <fieldset><legend>{s('Join an existing project', 'پیوستن به پروژهٔ موجود')}</legend>
                  <button className="btn" disabled={busy} onClick={() => void join()} data-testid="share-join">{waiting ? s('Check approval', 'بررسی تأیید') : s('Join', 'پیوستن')}</button>
                  {waiting && <p className="hint" data-testid="share-waiting">{s('Request sent. Ask the admin to approve you, then press the button again.', 'درخواست فرستاده شد. از مدیر بخواهید شما را تأیید کند و دوباره دکمه را بزنید.')}</p>}
                </fieldset>
              </>
            )}
          </div>
        )}

        {me && cv.active && (
          <div className="stack">
            <p><b>{cv.project}</b> · <span data-testid="share-role">{cv.role}</span> · <span data-testid="share-status">{cv.status}</span> {cv.error && <span className="err">{cv.error}</span>}</p>
            <div className="row"><button className="btn" onClick={() => void syncNow()}>{s('Sync now', 'همگام‌سازی اکنون')}</button><button className="btn" onClick={() => { stopCollab(); }} data-testid="share-stop">{s('Stop sharing on this device', 'توقف اشتراک روی این دستگاه')}</button></div>

            <p className="hint" data-testid="share-here">{cv.here.length ? s('Here now: ', 'اکنون حاضر: ') + cv.here.map((h) => `${h.name}${h.sheet ? ' — ' + h.sheet + (h.cell ? '!' + h.cell : '') : ''}`).join('، ') : s('Nobody else is here right now.', 'اکنون کس دیگری حاضر نیست.')}</p>

            {pend.length > 0 && (
              <fieldset data-testid="share-pending"><legend>{s('Join requests', 'درخواست‌های پیوستن')}</legend>
                {pend.map((p) => (
                  <div key={p.id} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <b>{p.name}</b>
                    <button className="btn" onClick={() => void act(p.id, 'editor')}>{s('Approve as editor', 'تأیید به‌عنوان ویرایشگر')}</button>
                    <button className="btn" onClick={() => void act(p.id, 'viewer')}>{s('Approve as viewer', 'تأیید به‌عنوان بیننده')}</button>
                  </div>
                ))}
                <p className="hint">{s('Approve only people you are expecting.', 'فقط کسانی را تأیید کنید که منتظرشان هستید.')}</p>
              </fieldset>
            )}

            {sess?.role === 'admin' && members.some((m) => m.role === 'revoked') && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} data-testid="share-rotate-box">
                <button className="btn" data-testid="share-rotate" disabled={busy} onClick={() => void run(async () => { const cur = collabSession(); if (cur) setCollabSession(await rotateKey(cur)); bump((x) => x + 1); })}>{s('Change the project key', 'تعویض کلید پروژه')}</button>
                <span className="hint">{s(`Key generation ${sess.epoch}. After revoking someone, change the key so they cannot read new changes (what they already have, they keep).`, `نسل کلید: ${sess.epoch}. پس از لغو دسترسی کسی، کلید را عوض کنید تا تغییرهای بعدی را نخواند (آنچه قبلاً دارد می‌ماند).`)}</span>
              </div>
            )}

            {sess?.role === 'admin' && <PermEditor members={members} />}

            <fieldset><legend>{s('Members', 'اعضا')}</legend>
              {members.map((m) => (
                <div key={m.id} className="row" style={{ gap: 6 }} data-testid="share-member">
                  <b>{m.name}</b>
                  {sess?.role === 'admin' && m.id !== sess.manifest.adminId
                    ? <select value={m.role} onChange={(e) => void act(m.id, e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{r}</option>)}</select>
                    : <span>{m.role}</span>}
                </div>
              ))}
            </fieldset>

            {cv.problems.length > 0 && (
              <fieldset data-testid="share-problems"><legend>{s('Problems found in the folder (ignored)', 'مشکلات پوشه (نادیده گرفته شد)')}</legend>
                {cv.problems.map((p, i) => <div key={i} className="hint"><code>{p.path}</code> — {p.reason}</div>)}
              </fieldset>
            )}

            {cv.rejected.length > 0 && (
              <fieldset data-testid="share-rejected"><legend>{s('Rejected edits (someone else changed the same cells first)', 'ویرایش‌های ردشده (کس دیگری زودتر همان سلول‌ها را تغییر داد)')}</legend>
                {cv.rejected.map((r) => (
                  <div key={r.txn.id} className="row" style={{ gap: 6 }}>
                    <span>{r.txn.writes.length} {s('changes', 'تغییر')}</span>
                    <button className="btn" onClick={() => reapplyRejected(r.txn.id)}>{s('Apply again on top', 'اعمال دوباره روی نسخهٔ فعلی')}</button>
                    <button className="btn" onClick={() => dismissRejected(r.txn.id)}>{s('Dismiss', 'رها کردن')}</button>
                  </div>
                ))}
              </fieldset>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
