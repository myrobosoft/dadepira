import { useMemo } from 'react';
import { getState, useStore } from '../store/store';
import type { Lang } from '../core/types';
import { en } from './en';
import { fa } from './fa';

export type Key = keyof typeof en;
export type Vars = Record<string, string | number>;
export type T = (key: Key, vars?: Vars) => string;

const dicts: Record<Lang, Record<Key, string>> = { en, fa };

export function translate(lang: Lang, key: Key, vars?: Vars): string {
  let s = dicts[lang][key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** Translate using the current language outside React (toasts from actions, etc.). */
export function tr(key: Key, vars?: Vars): string {
  return translate(getState().lang, key, vars);
}

export function useT(): T {
  const lang = useStore((s) => s.lang);
  return useMemo(() => (key: Key, vars?: Vars) => translate(lang, key, vars), [lang]);
}

/** Locale-aware number formatting for UI chrome (counts). Data cells are never reformatted. */
export function useFmt(): (n: number) => string {
  const lang = useStore((s) => s.lang);
  return useMemo(() => {
    const f = new Intl.NumberFormat(lang === 'fa' ? 'fa-IR' : 'en-US');
    return (n: number) => f.format(n);
  }, [lang]);
}
