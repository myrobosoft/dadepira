import { createContext, useContext } from 'react';
import { useSx } from './sxText';

/** Lets a dialog's range box be filled by selecting on the sheet (the dialog folds away meanwhile), like Excel's collapse button. */
export const PickCtx = createContext<((current: string, set: (v: string) => void) => void) | null>(null);

export function RangeInput({ value, onChange, testId }: { value: string; onChange: (v: string) => void; testId: string }) {
  const s = useSx();
  const pick = useContext(PickCtx);
  return (
    <span style={{ display: 'flex', gap: 6 }}>
      <input className="input" dir="ltr" data-testid={testId} value={value} onChange={(e) => onChange(e.target.value)} style={{ flex: 1 }} />
      {pick && (
        <button type="button" className="btn sm" data-testid={`${testId}-pick`} title={s('Select on the sheet', 'انتخاب روی شیت')} aria-label={s('Select on the sheet', 'انتخاب روی شیت')} onClick={() => pick(value, onChange)}>⌖</button>
      )}
    </span>
  );
}
