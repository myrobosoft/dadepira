// Expert opinions for group AHP through the Surveys module: one question per pair of criteria, one row per expert.
// The pure part: build the survey definition + empty response table, and read the answered table back into AHP matrices.
import { normalizeDigits } from '../typeDetect';
import type { Cell, Table } from '../types';
import type { SurveyQuestion } from '../survey';
import type { DecisionDef } from './decision';

type Lang = 'en' | 'fa';

/** Saaty's scale as answer options: "how much more important is the FIRST criterion than the SECOND" (1/x = the second is more important). */
export const SAATY_OPTIONS: string[] = ['9', '8', '7', '6', '5', '4', '3', '2', '1', '1/2', '1/3', '1/4', '1/5', '1/6', '1/7', '1/8', '1/9'];

/** "5", "۵", "1/3", "۱/۳", "0.5" → number inside [1/9, 9]; anything else → null. */
export function parseSaaty(c: Cell | undefined): number | null {
  if (c === null || c === undefined) return null;
  if (typeof c === 'number') return c >= 1 / 9 - 1e-9 && c <= 9 + 1e-9 ? c : null;
  const s = normalizeDigits(String(c)).trim().replace(/\s+/g, '').replace('٫', '.').replace('⁄', '/');
  if (!s) return null;
  const m = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(s);
  const v = m ? Number(m[1]) / Number(m[2]) : Number(s);
  return Number.isFinite(v) && v >= 1 / 9 - 1e-9 && v <= 9 + 1e-9 ? v : null;
}

export const EXPERT_COL = (lang: Lang) => (lang === 'fa' ? 'خبره' : 'Expert');
export const EXPERT_WEIGHT_COL = (lang: Lang) => (lang === 'fa' ? 'وزن خبره' : 'Expert weight');
export const pairColumn = (a: string, b: string) => `${a} ⇄ ${b}`;

export interface ExpertSurveyDef { tableName: string; table: Table; name: string; intro: string; questions: Omit<SurveyQuestion, 'id'>[]; idCol: string }

/** The survey (questions + empty response table) that asks experts to compare the criteria of a decision two at a time. */
export function expertSurveyFor(d: DecisionDef, lang: Lang): ExpertSurveyDef {
  const fa = lang === 'fa';
  const names = d.crit.map((c) => c.name);
  const idCol = EXPERT_COL(lang), wCol = EXPERT_WEIGHT_COL(lang);
  const pairs: [number, number][] = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs.push([i, j]);
  const questions: Omit<SurveyQuestion, 'id'>[] = [
    { col: idCol, label: idCol, type: 'skip' },
    { col: wCol, label: wCol, type: 'skip' },
    ...pairs.map(([i, j]) => ({
      col: pairColumn(names[i], names[j]),
      label: fa ? `«${names[i]}» نسبت به «${names[j]}» چقدر مهم‌تر است؟` : `How much more important is “${names[i]}” than “${names[j]}”?`,
      type: 'single' as const,
      options: SAATY_OPTIONS,
    })),
  ];
  const base = d.name || (fa ? 'تصمیم' : 'Decision');
  const tableName = fa ? `${base} – پاسخ خبرگان` : `${base} – expert answers`;
  const intro = fa
    ? 'برای هر جفت معیار، بنویسید معیار اول چند برابر مهم‌تر از معیار دوم است: ۱ = برابر، ۳ = کمی مهم‌تر، ۵ = مهم‌تر، ۷ = خیلی مهم‌تر، ۹ = بی‌نهایت مهم‌تر (۲، ۴، ۶، ۸ حد وسط). اگر معیار دوم مهم‌تر است کسر بنویسید، مثلاً ۱/۳.'
    : 'For each pair of criteria write how many times more important the first is than the second: 1 = equal, 3 = slightly, 5 = more, 7 = much, 9 = extremely (2, 4, 6, 8 in between). If the second is more important write a fraction, e.g. 1/3.';
  return {
    tableName, name: fa ? `نظر خبرگان: ${base}` : `Expert opinions: ${base}`, intro, idCol, questions,
    table: { name: tableName, columns: [{ name: idCol, type: 'text' }, { name: wCol, type: 'real' }, ...pairs.map(([i, j]) => ({ name: pairColumn(names[i], names[j]), type: 'text' as const }))], rows: [] },
  };
}

export interface ExpertImport { experts: { name: string; weight: number; ahp: number[][] }[]; issues: string[] }

/** Reads the answered table: each row with at least one valid answer is an expert; a missing pair counts as "equal" (1) and is reported. */
export function expertsFromTable(d: DecisionDef, t: { columns: { name: string }[]; rows: Cell[][] }, lang: Lang): ExpertImport {
  const names = d.crit.map((c) => c.name), n = names.length;
  const col = (name: string) => t.columns.findIndex((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const idC = col(EXPERT_COL(lang)) >= 0 ? col(EXPERT_COL(lang)) : col(EXPERT_COL(lang === 'fa' ? 'en' : 'fa'));
  const wC = col(EXPERT_WEIGHT_COL(lang)) >= 0 ? col(EXPERT_WEIGHT_COL(lang)) : col(EXPERT_WEIGHT_COL(lang === 'fa' ? 'en' : 'fa'));
  const issues: string[] = [];
  const pc: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  let found = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { pc[i][j] = col(pairColumn(names[i], names[j])); if (pc[i][j] >= 0) found++; }
  if (found === 0) return { experts: [], issues: [lang === 'fa' ? 'ستونی برای مقایسهٔ معیارها پیدا نشد؛ نام معیارها یا جدول را بررسی کنید.' : 'No pairwise-comparison columns found; check the criteria names or the table.'] };
  const experts: ExpertImport['experts'] = [];
  t.rows.forEach((row, r) => {
    const A = Array.from({ length: n }, () => new Array<number>(n).fill(1));
    let answered = 0, missing = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const c = pc[i][j];
      const raw = c >= 0 ? row[c] : null;
      const v = parseSaaty(raw);
      if (v === null) {
        missing++;
        if (raw !== null && raw !== undefined && String(raw).trim() !== '') issues.push(lang === 'fa' ? `ردیف ${r + 1}: پاسخ «${raw}» برای ${names[i]} / ${names[j]} نامعتبر است (باید بین 1/9 و 9 باشد).` : `Row ${r + 1}: “${raw}” for ${names[i]} / ${names[j]} is not a valid answer (must be between 1/9 and 9).`);
      } else { A[i][j] = v; A[j][i] = 1 / v; answered++; }
    }
    if (!answered) return;
    const nm = idC >= 0 && row[idC] !== null && row[idC] !== undefined && String(row[idC]).trim() ? String(row[idC]).trim() : `${lang === 'fa' ? 'خبره' : 'Expert'} ${experts.length + 1}`;
    const wRaw = wC >= 0 ? Number(normalizeDigits(String(row[wC] ?? ''))) : NaN;
    if (missing) issues.push(lang === 'fa' ? `${nm}: ${missing} مقایسه بی‌پاسخ ماند و «برابر» (۱) حساب شد.` : `${nm}: ${missing} comparison(s) were left empty and count as “equal” (1).`);
    experts.push({ name: nm, weight: Number.isFinite(wRaw) && wRaw > 0 ? wRaw : 1, ahp: A });
  });
  if (experts.length < 2) issues.push(lang === 'fa' ? 'AHP گروهی دست‌کم دو خبره لازم دارد.' : 'Group AHP needs at least two experts.');
  return { experts, issues };
}
