import { useStore } from '../../store/store';

/** Inline bilingual text for the spreadsheet UI: s('Bold', 'پررنگ'). */
export function useSx(): (en: string, fa: string) => string {
  const lang = useStore((s) => s.lang);
  return (en, fa) => (lang === 'fa' ? fa : en);
}
