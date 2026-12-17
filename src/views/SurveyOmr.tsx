// "Read scans automatically": photos / scans of the scan-readable paper forms are read (QR + corner marks + tick boxes),
// the answers are listed for review, clean forms can be saved in one go and doubtful ones opened in the entry form.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSx } from '../components/sheet/sxText';
import { omrLayout } from '../core/omrLayout';
import { buildForm, readOmrPage } from '../core/omrRead';
import { pdfImages } from '../core/pdfImages';
import type { FlagKind, OmrCrop, OmrError, OmrForm, OmrPageRead, Raster } from '../core/omrRead';
import { parseEntry, scaleRange } from '../core/survey';
import type { Survey, SurveyQuestion } from '../core/survey';
import type { Cell, Table } from '../core/types';
import { useFmt } from '../i18n';
import { checkSurveyRow, saveSurveyRow, toast, updateSurvey } from '../store/actions';

export interface OmrFile { name: string; url: string }
export interface OmrRow { serial: number; form: OmrForm; files: OmrFile[]; saved: boolean }
interface Failed { name: string; error: OmrError | 'decode' | 'pdf' }

/** Decodes an image file into RGBA pixels (honours the photo's orientation tag). */
export async function fileRaster(f: Blob): Promise<Raster> {
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, 3000 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('canvas');
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return g.getImageData(0, 0, w, h);
}

const colIndex = (t: Table, q: SurveyQuestion) => t.columns.findIndex((c) => c.name === q.col);

export function useFlagText() {
  const s = useSx();
  return (k: FlagKind): string => ({
    multiple: s('more than one box ticked', 'بیش از یک خانه علامت خورده'),
    unsure: s('faint mark — please check', 'علامت کم‌رنگ — بررسی کنید'),
    none: s('left empty', 'بی‌پاسخ'),
    manual: s('type by hand', 'دستی وارد شود'),
    page: s('a page of this form is missing', 'یکی از صفحه‌های این فرم نیست'),
    changed: s('the questionnaire was edited after printing', 'پرسشنامه پس از چاپ ویرایش شده'),
    lowres: s('low-resolution picture — check the answers (scan at 150 dpi or more)', 'تصویر کم‌کیفیت است — پاسخ‌ها را بررسی کنید (با ۱۵۰ dpi یا بیشتر اسکن کنید)'),
  }[k]);
}

const cropUrls = new WeakMap<object, string>();
/** The cut-out of a handwritten answer as a picture (made once per cut-out). */
function cropUrl(c: OmrCrop): string {
  const hit = cropUrls.get(c);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = c.w; cv.height = c.h;
  const ctx = cv.getContext('2d');
  if (!ctx) return '';
  const im = ctx.createImageData(c.w, c.h);
  for (let k = 0; k < c.gray.length; k++) { im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = c.gray[k]; im.data[k * 4 + 3] = 255; }
  ctx.putImageData(im, 0, 0);
  const url = cv.toDataURL('image/png');
  cropUrls.set(c, url);
  return url;
}

export function OmrReader({ sv, tt, opts, entered, onOpen, onClose }: {
  sv: Survey; tt: Table; opts: Record<string, string[]>; entered: Set<number> | null;
  onOpen: (row: OmrRow) => void; onClose: () => void;
}) {
  const s = useSx();
  const fmt = useFmt();
  const flagText = useFlagText();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<OmrRow[]>([]);
  const [failed, setFailed] = useState<Failed[]>([]);
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [edits, setEdits] = useState<Record<number, Record<string, string>>>({});
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<number | null>(null);
  const urls = useRef<string[]>([]);
  /** Every page read so far, per form number — pages of one form may come in different batches, in any order. */
  const pageStore = useRef(new Map<number, { page: number; read: OmrPageRead; file: OmrFile }[]>());
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const lays = useMemo(() => ({ fa: omrLayout(sv, 'fa'), en: omrLayout(sv, 'en') }), [sv]);
  const qs = sv.questions.filter((q) => q.type !== 'skip' && q.col !== sv.idCol);
  const idCi = sv.idCol ? tt.columns.findIndex((c) => c.name === sv.idCol) : -1;

  const run = async (files: FileList | null) => {
    if (!files?.length) return;
    const list: { name: string; blob: Blob }[] = [];
    const bad: Failed[] = [];
    for (const f of [...files]) {
      if (f.type.startsWith('image/')) list.push({ name: f.name, blob: f });
      else if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        try {
          const pages = await pdfImages(new Uint8Array(await f.arrayBuffer()));
          if (!pages.length) bad.push({ name: f.name, error: 'pdf' });
          pages.forEach((pg, i) => {
            const name = `${f.name} #${i + 1}`;
            if (pg.kind === 'jpeg') list.push({ name, blob: new Blob([pg.bytes as unknown as BlobPart], { type: 'image/jpeg' }) });
            else {
              const c = document.createElement('canvas'); c.width = pg.width; c.height = pg.height;
              c.getContext('2d')?.putImageData(new ImageData(pg.rgba as Uint8ClampedArray<ArrayBuffer>, pg.width, pg.height), 0, 0);
              list.push({ name, blob: c as unknown as Blob }); // converted below
            }
          });
        } catch { bad.push({ name: f.name, error: 'pdf' }); }
      }
    }
    // pictures rebuilt from raw pixels were drawn on a canvas: turn them into image blobs
    for (const it of list) if ((it.blob as unknown as HTMLCanvasElement).toBlob) {
      const c = it.blob as unknown as HTMLCanvasElement;
      it.blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? new Blob()), 'image/png'));
    }
    if (!list.length) { setFailed((o) => [...o, ...bad]); if (!bad.length) toast('error', s('Choose image files (JPG, PNG…) or a scanned PDF.', 'فایل تصویر (JPG، PNG…) یا PDF اسکن‌شده انتخاب کنید.')); return; }
    setBusy({ done: 0, total: list.length });
    const reads: { serial: number; read: OmrPageRead; file: OmrFile }[] = [];
    for (let i = 0; i < list.length; i++) {
      await new Promise((r) => setTimeout(r, 0));
      try {
        const r = readOmrPage(await fileRaster(list[i].blob), sv, (l) => lays[l]);
        if (r.ok && r.payload) { const url = URL.createObjectURL(list[i].blob); urls.current.push(url); reads.push({ serial: r.payload.serial, read: r, file: { name: list[i].name, url } }); }
        else bad.push({ name: list[i].name, error: r.error ?? 'no-markers' });
      } catch { bad.push({ name: list[i].name, error: 'decode' }); }
      setBusy({ done: i + 1, total: list.length });
    }
    const touched = new Set<number>();
    for (const x of reads) {
      const cur = (pageStore.current.get(x.serial) ?? []).filter((e) => e.page !== x.read.payload!.page);
      pageStore.current.set(x.serial, [...cur, { page: x.read.payload!.page, read: x.read, file: x.file }].sort((a, b) => a.page - b.page));
      touched.add(x.serial);
    }
    const out: OmrRow[] = [...touched].map((serial) => {
      const g = pageStore.current.get(serial)!;
      const lay = lays.fa.hash === g[0].read.payload?.layout ? lays.fa : lays.en;
      return { serial, form: buildForm(sv, lay, serial, g.map((x) => x.read)), files: g.map((x) => x.file), saved: false };
    });
    setRows((old) => [...old.filter((o) => !out.some((n) => n.serial === o.serial)), ...out.map((n) => ({ ...n, saved: old.find((o) => o.serial === n.serial)?.saved ?? false }))].sort((a, b) => a.serial - b.serial));
    setFailed((old) => [...old, ...bad]);
    setBusy(null);
    if (input.current) input.current.value = '';
  };

  /** What the reader found plus what the person corrected by hand. */
  const valsOf = (row: OmrRow) => ({ ...row.form.vals, ...(edits[row.serial] ?? {}) });
  const parsedOf = (row: OmrRow) => { const v = valsOf(row); return qs.map((q) => parseEntry(q, v[q.id] ?? '', opts[q.id] ?? [])); };
  /** Doubts that are still open: answers the person has corrected, or a form they marked as checked, no longer count. */
  const openFlags = (row: OmrRow) => (checked.has(row.serial) ? [] : row.form.flags.filter((f) => f.review && !(f.q && edits[row.serial]?.[f.q] !== undefined)));
  const isDup = (row: OmrRow) => row.saved || (entered?.has(row.serial) ?? false);
  const canSave = (row: OmrRow) => !isDup(row) && openFlags(row).length === 0 && parsedOf(row).every((p) => p.ok) && !ruleProblem(row);
  const ready = rows.filter(canSave);
  const setVal = (row: OmrRow, q: SurveyQuestion, v: string) => setEdits((o) => ({ ...o, [row.serial]: { ...(o[row.serial] ?? {}), [q.id]: v } }));

  const baseOf = (row: OmrRow): Cell[] => {
    const parsed = parsedOf(row);
    const base: Cell[] = tt.columns.map(() => null);
    qs.forEach((q, i) => { const ci = colIndex(tt, q); const p = parsed[i]; if (ci >= 0 && p.ok) base[ci] = p.value; });
    if (idCi >= 0) base[idCi] = row.serial;
    return base;
  };
  /** Why the table's own rules refuse this form (null when they do not). */
  const ruleProblem = (row: OmrRow) => (parsedOf(row).every((p) => p.ok) ? checkSurveyRow(tt.name, null, baseOf(row)) : null);
  const saveRow = (row: OmrRow): boolean => saveSurveyRow(tt.name, null, baseOf(row)) >= 0;
  const saveAll = () => {
    const done = new Set<number>();
    for (const r of ready) if (saveRow(r)) done.add(r.serial);
    setRows((old) => old.map((r) => (done.has(r.serial) ? { ...r, saved: true } : r)));
    toast('success', s(`${done.size} forms saved.`, `${fmt(done.size)} فرم ثبت شد.`));
    if (done.size < ready.length) toast('error', s(`${ready.length - done.size} forms were not saved because the table's rules refuse them (for example a repeated unique value).`, `${fmt(ready.length - done.size)} فرم ثبت نشد چون قوانین جدول آن‌ها را نمی‌پذیرد (مثلاً مقدار تکراری در ستون یکتا).`));
  };

  const errText = (e: Failed['error']) => ({
    'no-markers': s('the four corner marks were not found (is the whole page in the picture?)', 'چهار نشانهٔ گوشه پیدا نشد (آیا کل صفحه در عکس هست؟)'),
    'no-qr': s('the QR code could not be read', 'کد QR خوانده نشد'),
    'wrong-survey': s('this form belongs to another questionnaire', 'این فرم مال پرسشنامهٔ دیگری است'),
    'not-a-form': s('not a DadePira form', 'فرم دیتادک نیست'),
    pdf: s('no scanned pages found in this PDF (only PDFs made by a scanner — JPEG or plain pictures — can be read; otherwise set the scanner to JPG)', 'در این PDF صفحهٔ اسکن‌شده پیدا نشد (فقط PDFهای ساخته‌شده با اسکنر — با تصویر JPEG یا ساده — خوانده می‌شود؛ وگرنه اسکنر را روی JPG بگذارید)'),
    decode: s('the image could not be opened (iPhone HEIC photos: save or share as JPG)', 'تصویر باز نشد (عکس HEIC آیفون را به‌صورت JPG ذخیره کنید)'),
  }[e]);
  const label = (id?: string) => qs.find((q) => q.id === id)?.label ?? '';

  return (
    <section className="card sv-card" data-testid="omr">
      <header><h3>{s('Read scans automatically', 'خواندن خودکار اسکن‌ها')}</h3><button className="btn sm" data-testid="omr-close" onClick={onClose}>{s('Close', 'بستن')}</button></header>
      <p className="sv-note">{s('Choose photos or scans of forms printed from this questionnaire with “Print scan-readable forms”. Each page is straightened using its corner marks, the QR code says which form it is, and the ticked boxes become answers. Forms where every answer is clear can be saved at once; the others open in the entry form for a quick check.', 'عکس یا اسکن فرم‌هایی را که با «چاپ فرم قابل‌خواندن» از همین پرسشنامه چاپ شده‌اند انتخاب کنید. هر صفحه با نشانه‌های گوشه صاف می‌شود، کد QR مشخص می‌کند کدام فرم است و خانه‌های علامت‌خورده به پاسخ تبدیل می‌شوند. فرم‌هایی که همهٔ پاسخ‌هایشان روشن است یک‌جا ثبت می‌شوند؛ بقیه برای بررسی سریع در فرم ورود باز می‌شوند.')}</p>
      <div className="sv-controls">
        <input ref={input} type="file" accept="image/*,application/pdf,.pdf" multiple hidden data-testid="omr-file" onChange={(e) => void run(e.target.files)} />
        <button className="btn primary" data-testid="omr-pick" disabled={!!busy} onClick={() => input.current?.click()}>{s('Choose scanned forms…', 'انتخاب فرم‌های اسکن‌شده…')}</button>
        {busy && <span data-testid="omr-busy">{s(`Reading ${busy.done} of ${busy.total}…`, `در حال خواندن ${fmt(busy.done)} از ${fmt(busy.total)}…`)}</span>}
        {rows.length > 0 && <button className="btn primary" data-testid="omr-save-all" disabled={!ready.length} onClick={saveAll}>{s(`Save ${ready.length} clear forms`, `ثبت ${fmt(ready.length)} فرم بدون ابهام`)}</button>}
      </div>
      {!sv.idCol && (
        <div className="sv-note warn" data-testid="omr-noid">
          <span>{s('Which column holds the form number? The number printed on each form will be stored there (and used to spot forms entered twice).', 'شمارهٔ فرم در کدام ستون ذخیره شود؟ شمارهٔ چاپ‌شده روی هر فرم آنجا ثبت می‌شود (و برای تشخیص فرم تکراری به کار می‌رود).')} </span>
          <select className="select" data-testid="omr-idcol" value="" onChange={(e) => updateSurvey(sv.id, { idCol: e.target.value || undefined })}>
            <option value="">{s('— choose —', '— انتخاب —')}</option>
            {tt.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </div>
      )}
      {failed.length > 0 && (
        <ul className="sv-issues" data-testid="omr-failed">{failed.map((f, i) => <li key={i} className="error">✕ {f.name} — {errText(f.error)}</li>)}</ul>
      )}
      {rows.length > 0 && (
        <table className="sv-table" data-testid="omr-rows">
          <thead><tr><th>{s('Form', 'فرم')}</th><th>{s('Answers read', 'پاسخ‌های خوانده‌شده')}</th><th>{s('Status', 'وضعیت')}</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const parsed = parsedOf(r);
              const review = openFlags(r);
              const dup = isDup(r);
              const v = valsOf(r);
              return [
                <tr key={r.serial} data-testid="omr-row">
                  <th>{r.serial}</th>
                  <td dir="auto">
                    <div className="omr-ans">
                      {qs.map((q, i) => {
                        const p = parsed[i];
                        const fl = review.find((f) => f.q === q.id);
                        const val = p.ok ? String((p as { value: Cell }).value ?? '') : '?';
                        return <span key={q.id} className={`omr-a${fl || !p.ok ? ' bad' : ''}`} title={`${q.label}${fl ? ' — ' + flagText(fl.kind) : ''}`}>{val || '·'}</span>;
                      })}
                    </div>
                  </td>
                  <td>
                    {r.saved ? <span data-testid="omr-saved">✓ {s('saved', 'ثبت شد')}</span>
                      : dup ? <span className="warn">{s('already entered', 'قبلاً وارد شده')}</span>
                        : review.length === 0 ? <span>✓ {checked.has(r.serial) || edits[r.serial] ? s('checked', 'بررسی شد') : s('clear', 'روشن')}</span>
                          : <span className="warn" data-testid="omr-review">! {review.map((f) => `${f.q ? label(f.q) + ': ' : ''}${flagText(f.kind)}`).join('؛ ')}</span>}
                  </td>
                  <td className="omr-btns">
                    <button className="btn ghost sm" data-testid="omr-edit" disabled={r.saved} onClick={() => setEditing(editing === r.serial ? null : r.serial)}>{editing === r.serial ? s('Close', 'بستن') : s('Edit answers', 'ویرایش پاسخ‌ها')}</button>
                    <button className="btn ghost sm" data-testid="omr-open" disabled={r.saved} onClick={() => onOpen({ ...r, form: { ...r.form, vals: v } })}>{s('Check in form', 'بررسی در فرم')}</button>
                  </td>
                </tr>,
                editing === r.serial && !r.saved && (
                  <tr key={r.serial + 'e'} data-testid="omr-editor">
                    <td colSpan={4}>
                      <div className="omr-edit">
                        <div className="omr-thumbs">{r.files.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" title={f.name}><img src={f.url} alt={f.name} /></a>)}</div>
                        <div className="omr-fields">
                          {qs.map((q) => {
                            const fl = review.find((f) => f.q === q.id);
                            const cur = v[q.id] ?? '';
                            const o = opts[q.id] ?? [];
                            const bad = !parseEntry(q, cur, o).ok;
                            let ctl;
                            if ((q.type === 'single' || q.type === 'ordinal') && o.length) {
                              ctl = <select className="select" data-testid={`omr-ed-${q.id}`} value={cur} onChange={(e) => setVal(r, q, e.target.value)}><option value="">—</option>{o.map((x, i) => <option key={i} value={String(i + 1)}>{`${i + 1} = ${x}`}</option>)}</select>;
                            } else if (q.type === 'likert' || q.type === 'nps') {
                              const [lo, hi] = q.type === 'nps' ? [0, 10] : scaleRange(q);
                              ctl = <select className="select" data-testid={`omr-ed-${q.id}`} value={cur} onChange={(e) => setVal(r, q, e.target.value)}><option value="">—</option>{Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((n) => <option key={n} value={String(n)}>{n}</option>)}</select>;
                            } else if (q.type === 'multi' && o.length) {
                              const set = new Set(cur.split(/\s+/).filter(Boolean));
                              ctl = <div className="omr-multi" data-testid={`omr-ed-${q.id}`}>{o.map((x, i) => <label key={i}><input type="checkbox" checked={set.has(String(i + 1))} onChange={(e) => { const n = new Set(set); if (e.target.checked) n.add(String(i + 1)); else n.delete(String(i + 1)); setVal(r, q, [...n].sort((a, b) => Number(a) - Number(b)).join(' ')); }} /> {x}</label>)}</div>;
                            } else {
                              const crop = r.form.crops?.[q.id];
                              ctl = (
                                <>
                                  {crop && <img className="omr-crop" data-testid={`omr-crop-${q.id}`} src={cropUrl(crop)} alt={s('handwritten answer', 'پاسخ دست‌نویس')} />}
                                  <input className="input" data-testid={`omr-ed-${q.id}`} type={q.type === 'number' ? 'number' : 'text'} value={cur} onChange={(e) => setVal(r, q, e.target.value)} />
                                </>
                              );
                            }
                            return (
                              <label key={q.id} className={`omr-f${fl || bad ? ' bad' : ''}`}>
                                <span>{q.label}{fl ? ` — ${flagText(fl.kind)}` : ''}</span>
                                {ctl}
                              </label>
                            );
                          })}
                        </div>
                        <div className="omr-ed-btns">
                          <button className="btn" data-testid="omr-checked" onClick={() => setChecked((c) => new Set(c).add(r.serial))}>{s('Looks right — mark as checked', 'درست است — بررسی‌شده')}</button>
                          <button className="btn primary" data-testid="omr-save-one" disabled={isDup(r) || parsed.some((p) => !p.ok)} title={ruleProblem(r) ?? undefined} onClick={() => { const why = ruleProblem(r); if (why) { toast('error', s(`The table's rules do not allow this form: ${why}`, `قوانین جدول اجازهٔ ثبت این فرم را نمی‌دهد: ${why}`)); return; } if (!saveRow(r)) return; setRows((old) => old.map((x) => (x.serial === r.serial ? { ...x, saved: true } : x))); setEditing(null); toast('success', s(`Form ${r.serial} saved.`, `فرم ${r.serial} ثبت شد.`)); }}>{s('Save this form', 'ثبت این فرم')}</button>
                        </div>
                      </div>
                    </td>
                  </tr>
                ),
              ];
            })}
          </tbody>
        </table>
      )}
      {rows.length > 0 && qs.length > 0 && <p className="sv-note">{s('Columns of the answers follow the question order: ', 'ترتیب پاسخ‌ها مطابق ترتیب پرسش‌هاست: ')}{qs.map((q, i) => `${fmt(i + 1)}) ${q.label}`).join(' · ')}</p>}
    </section>
  );
}
