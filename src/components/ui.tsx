import { useEffect, useRef, useState } from 'react';
import { jalaliMonthLength, jalaliToSerial, serialToJalali, toLatinDigits as toLatin } from '../core/numfmt';
import { normalizeJdate } from '../core/typeDetect';
import type { ReactNode } from 'react';
import { useT } from '../i18n';
import type { ColType } from '../core/types';
import { Icon } from './Icon';

export function useClickOutside<T extends HTMLElement>(onOutside: () => void, active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOutside();
    };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [active, onOutside]);
  return ref;
}

export function Modal({
  title,
  children,
  footer,
  onClose,
  narrow,
  wide,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
  narrow?: boolean;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!onClose) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className={`modal${narrow ? ' narrow' : ''}${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <span className="spacer" />
          {onClose && (
            <button className="btn ghost icon-only sm" onClick={onClose} aria-label="Close">
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function TypeChip({ type }: { type: ColType }) {
  const t = useT();
  return <span className={`chip t-${type}`}>{t(`type.${type}`)}</span>;
}

export function TypeSelect({
  value,
  onChange,
  chip = true,
}: {
  value: ColType;
  onChange: (t: ColType) => void;
  chip?: boolean;
}) {
  const t = useT();
  return (
    <select
      className={chip ? `chip t-${value}` : 'select sm'}
      value={value}
      onChange={(e) => onChange(e.target.value as ColType)}
      aria-label={t('col.type')}
    >
      {(['integer', 'real', 'text', 'date', 'jdate', 'boolean', 'image', 'file'] as ColType[]).map((x) => (
        <option key={x} value={x}>
          {t(`type.${x}`)}
        </option>
      ))}
    </select>
  );
}

const J_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const J_DAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

/** Text box + pop-up Jalali calendar. The value is canonical `YYYY/MM/DD` (or whatever is typed while editing). */
export function JalaliInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const cur = normalizeJdate(value);
  const today = serialToJalali(Math.floor(Date.now() / 86400000) + 25569);
  const init = cur ? { y: +cur.slice(0, 4), m: +cur.slice(5, 7) } : { y: today.y, m: today.m };
  const [view, setView] = useState(init);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const len = jalaliMonthLength(view.y, view.m);
  const first = (jalaliToSerial(view.y, view.m, 1) - 1) % 7; // 0 = Sunday
  const lead = (first + 1) % 7; // week starts on Saturday
  const move = (d: number) => {
    const n = view.m - 1 + d;
    setView({ y: view.y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 + 1 });
  };
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  return (
    <span className="jcal" ref={ref}>
      <input
        className="input sm"
        dir="ltr"
        value={value}
        placeholder="1405/01/31"
        aria-label={label}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const n = normalizeJdate(value);
          if (n && n !== value) onChange(n);
        }}
      />
      <button type="button" className="btn ghost icon-only sm" data-testid="jcal-open" aria-label="calendar" onClick={() => { if (cur) setView({ y: +cur.slice(0, 4), m: +cur.slice(5, 7) }); setOpen(!open); }}>
        📅
      </button>
      {open && (
        <div className="jcal-pop" dir="rtl" data-testid="jcal-pop">
          <div className="jcal-head">
            <button type="button" className="btn ghost sm" onClick={() => move(-1)}>‹</button>
            <b>{J_MONTHS[view.m - 1]} {view.y}</b>
            <button type="button" className="btn ghost sm" onClick={() => move(1)}>›</button>
          </div>
          <div className="jcal-grid">
            {J_DAYS.map((d) => <i key={d}>{d}</i>)}
            {cells.map((d, i) =>
              d === null ? (
                <span key={i} />
              ) : (
                <button
                  type="button"
                  key={i}
                  className={`jd${cur === `${view.y}/${String(view.m).padStart(2, '0')}/${String(d).padStart(2, '0')}` ? ' on' : ''}${today.y === view.y && today.m === view.m && today.d === d ? ' today' : ''}`}
                  onClick={() => {
                    onChange(`${view.y}/${String(view.m).padStart(2, '0')}/${String(d).padStart(2, '0')}`);
                    setOpen(false);
                  }}
                >
                  {d}
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </span>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const G_MONTHS: Record<'en' | 'fa', string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  fa: ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر'],
};
const G_DAYS: Record<'en' | 'fa', string[]> = { en: ['S', 'M', 'T', 'W', 'T', 'F', 'S'], fa: ['ی', 'د', 'س', 'چ', 'پ', 'ج', 'ش'] }; // Sunday first

/**
 * Text box + pop-up **Gregorian** calendar, same look as {@link JalaliInput}. The native `<input type="date">` follows the browser's
 * locale and shows the Persian calendar in Persian browsers, which is wrong for a Gregorian column. Value: `YYYY-MM-DD`.
 */
export function GregorianInput({ value, onChange, label, lang }: { value: string; onChange: (v: string) => void; label?: string; lang: 'en' | 'fa' }) {
  const parse = (v: string) => {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(toLatin(v).trim());
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${m[1]}-${pad2(mo)}-${pad2(d)}` : null;
  };
  const [open, setOpen] = useState(false);
  const cur = parse(value);
  const now = new Date();
  const today = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  const [view, setView] = useState(cur ? { y: +cur.slice(0, 4), m: +cur.slice(5, 7) } : { y: today.y, m: today.m });
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', off);
    return () => document.removeEventListener('mousedown', off);
  }, [open]);
  const len = new Date(Date.UTC(view.y, view.m, 0)).getUTCDate();
  const lead = new Date(Date.UTC(view.y, view.m - 1, 1)).getUTCDay(); // 0 = Sunday
  const move = (d: number) => {
    const n = view.m - 1 + d;
    setView({ y: view.y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 + 1 });
  };
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  return (
    <span className="jcal" ref={ref}>
      <input
        className="input sm"
        dir="ltr"
        value={value}
        placeholder="2026-12-31"
        aria-label={label}
        data-testid="gcal-input"
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const n = parse(value);
          if (n && n !== value) onChange(n);
        }}
      />
      <button type="button" className="btn ghost icon-only sm" data-testid="gcal-open" aria-label="calendar" onClick={() => { if (cur) setView({ y: +cur.slice(0, 4), m: +cur.slice(5, 7) }); setOpen(!open); }}>
        📅
      </button>
      {open && (
        <div className="jcal-pop" dir="ltr" data-testid="gcal-pop">
          <div className="jcal-head">
            <button type="button" className="btn ghost sm" onClick={() => move(-1)}>‹</button>
            <b>{G_MONTHS[lang][view.m - 1]} {view.y}</b>
            <button type="button" className="btn ghost sm" onClick={() => move(1)}>›</button>
          </div>
          <div className="jcal-grid">
            {G_DAYS[lang].map((d, i) => <i key={i}>{d}</i>)}
            {cells.map((d, i) =>
              d === null ? (
                <span key={i} />
              ) : (
                <button
                  type="button"
                  key={i}
                  className={`jd${cur === `${view.y}-${pad2(view.m)}-${pad2(d)}` ? ' on' : ''}${today.y === view.y && today.m === view.m && today.d === d ? ' today' : ''}`}
                  onClick={() => {
                    onChange(`${view.y}-${pad2(view.m)}-${pad2(d)}`);
                    setOpen(false);
                  }}
                >
                  {d}
                </button>
              ),
            )}
          </div>
        </div>
      )}
    </span>
  );
}
