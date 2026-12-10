import { isDeckLink } from '../core/slideLink';
import { useSx } from './sheet/sxText';

/** Link / button action of a slide element: a web address, or a jump to another slide while presenting. */
export function SlideLinkField({ value, count, onChange, id }: { value: string | undefined; count: number; onChange: (v: string | undefined) => void; id: string }) {
  const sx = useSx();
  const v = value ?? '';
  const deck = isDeckLink(v);
  const kind = !v ? '' : deck ? (/^#slide:/i.test(v) ? 'slide' : v.toLowerCase()) : 'web';
  const num = /^#slide:(\d+)$/i.exec(v)?.[1] ?? '1';
  return (
    <div className="field" data-testid={`${id}-wrap`}>
      <label className="label" htmlFor={`${id}-kind`}>{sx('When clicked while presenting', 'با کلیک در حالت ارائه')}</label>
      <select id={`${id}-kind`} className="select sm" data-testid={`${id}-kind`} value={kind} onChange={(e) => {
        const k = e.target.value;
        onChange(k === '' ? undefined : k === 'web' ? 'https://' : k === 'slide' ? `#slide:${Math.min(Number(num) || 1, count)}` : k);
      }}>
        <option value="">{sx('Nothing', 'هیچ‌کاری')}</option>
        <option value="#next">{sx('Go to next slide', 'رفتن به اسلاید بعدی')}</option>
        <option value="#prev">{sx('Go to previous slide', 'رفتن به اسلاید قبلی')}</option>
        <option value="#first">{sx('Go to first slide', 'رفتن به اسلاید اول')}</option>
        <option value="#last">{sx('Go to last slide', 'رفتن به اسلاید آخر')}</option>
        <option value="slide">{sx('Go to slide number…', 'رفتن به اسلاید شمارهٔ…')}</option>
        <option value="web">{sx('Open a web address', 'باز کردن آدرس وب')}</option>
      </select>
      {kind === 'slide' && <input type="number" className="input sm" min={1} max={count} value={num} data-testid={`${id}-num`} onChange={(e) => onChange(`#slide:${Math.max(1, Math.min(count, Number(e.target.value) || 1))}`)} />}
      {kind === 'web' && <input className="input" dir="ltr" data-testid={id} placeholder="https://…" value={v} onChange={(e) => onChange(e.target.value || undefined)} />}
    </div>
  );
}
