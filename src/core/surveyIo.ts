// Survey I/O: checking a questionnaire design, importing answers typed elsewhere, and building the validated tables
// that dashboards, apps and reports use.
import {
  colTypeFor, invalidCells, numericValues, optionsOf, parseEntry, questionCells, summaryTable, toNum, toText,
  validateResponses, compositeScores, scoreOf, respondentWeights,
} from './survey';
import type { EntryError, Survey, SurveyQuestion } from './survey';
import type { Cell, Table } from './types';

// ----------------------------------------------------------------- design

export type DesignKey = 'noQuestions' | 'emptyLabel' | 'dupLabel' | 'fewOptions' | 'dupOption' | 'badScale' | 'sepInOption' | 'dupScore';
export interface DesignIssue {
  level: 'error' | 'warn';
  key: DesignKey;
  qId?: string;
}

/** Problems in the questionnaire itself, found before it is printed: unclear questions, missing options, impossible scales. */
export function validateDesign(sv: Survey): DesignIssue[] {
  const out: DesignIssue[] = [];
  const qs = sv.questions.filter((q) => q.type !== 'skip');
  if (!qs.length) out.push({ level: 'error', key: 'noQuestions' });
  const seen = new Map<string, string>();
  for (const q of qs) {
    const label = q.label.trim();
    if (!label) out.push({ level: 'error', key: 'emptyLabel', qId: q.id });
    else if (seen.has(label.toLowerCase())) out.push({ level: 'warn', key: 'dupLabel', qId: q.id });
    else seen.set(label.toLowerCase(), q.id);
    if (q.type === 'single' || q.type === 'multi' || q.type === 'ordinal') {
      const o = optionsOf(q);
      if (o.length < 2) out.push({ level: 'error', key: 'fewOptions', qId: q.id });
      if (new Set(o.map((x) => x.trim().toLowerCase())).size !== o.length) out.push({ level: 'error', key: 'dupOption', qId: q.id });
      if (q.type === 'multi' && o.some((x) => x.includes(q.sep ?? ';'))) out.push({ level: 'error', key: 'sepInOption', qId: q.id });
      if (q.type === 'ordinal' && new Set(Object.values(q.scores ?? {})).size !== o.length) out.push({ level: 'warn', key: 'dupScore', qId: q.id });
    }
    if (q.type === 'likert') {
      const [lo, hi] = [q.min ?? 1, q.max ?? 5]; // the raw ends: scaleRange() would silently repair an empty scale
      if (hi - lo < 1 || hi - lo > 10 || !Number.isInteger(lo) || !Number.isInteger(hi)) out.push({ level: 'error', key: 'badScale', qId: q.id });
    }
  }
  return out;
}

// ----------------------------------------------------------------- import

/** Guesses which source column answers each question: same name first, then the same position. */
export function autoMapping(src: Table, sv: Survey): Record<string, string> {
  const n = (x: string) => x.trim().toLowerCase().replace(/\s+/g, ' ');
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const q of sv.questions) {
    const hit = src.columns.find((c) => !used.has(c.name) && (n(c.name) === n(q.col) || n(c.name) === n(q.label)));
    if (hit) { map[q.id] = hit.name; used.add(hit.name); }
  }
  if (!Object.keys(map).length && src.columns.length === sv.questions.length) sv.questions.forEach((q, i) => { map[q.id] = src.columns[i].name; });
  return map;
}

export interface ImportPlan {
  /** rows in the layout of the target table, ready to append */
  rows: Cell[][];
  /** how many source rows were read */
  read: number;
  /** answers that could not be understood (first ones kept) */
  problems: { srcRow: number; q: SurveyQuestion; raw: string; error: EntryError }[];
  /** source rows left out because of a problem (only when `skipBad`) */
  skipped: number[];
}

/** Converts answers typed elsewhere (option numbers or labels, scale values) into the stored form and checks every one against the questionnaire. */
export function planImport(src: Table, sv: Survey, target: Table, mapping: Record<string, string>, skipBad: boolean): ImportPlan {
  const plan: ImportPlan = { rows: [], read: src.rows.length, problems: [], skipped: [] };
  const srcIdx = new Map(sv.questions.map((q) => [q.id, mapping[q.id] ? src.columns.findIndex((c) => c.name === mapping[q.id]) : -1]));
  const tgtIdx = new Map(sv.questions.map((q) => [q.id, target.columns.findIndex((c) => c.name === q.col)]));
  const opts = new Map(sv.questions.map((q) => [q.id, optionsOf(q, target)]));
  src.rows.forEach((r, ri) => {
    const row: Cell[] = target.columns.map(() => null);
    let bad = false;
    for (const q of sv.questions) {
      const si = srcIdx.get(q.id) ?? -1;
      const ti = tgtIdx.get(q.id) ?? -1;
      if (si < 0 || ti < 0) continue;
      const raw = toText(r[si]);
      if (raw === null) continue;
      const res = parseEntry(q, raw, opts.get(q.id) ?? []);
      if (res.ok) row[ti] = res.value;
      else { bad = true; if (plan.problems.length < 200) plan.problems.push({ srcRow: ri, q, raw, error: res.error }); }
    }
    if (bad && skipBad) plan.skipped.push(ri);
    else plan.rows.push(row);
  });
  return plan;
}

// ------------------------------------------------------------- validated tables

export interface ValidRows {
  all: number;
  valid: number[];
  failedRules: number[];
  badAnswers: number[];
}

/** Which respondents are clean: no verification rule broken and every stored answer fits the questionnaire. */
export function validRows(t: Table, sv: Survey): ValidRows {
  const failed = new Set(sv.checks?.length ? validateResponses(t, sv).failed : []);
  const bad = new Set(invalidCells(t, sv).map((c) => c.row));
  const wc = sv.weights?.col ? t.columns.findIndex((c) => c.name === sv.weights!.col) : -1;
  const noWeight = (i: number) => !!sv.weights?.col && (wc < 0 || !((toNum(t.rows[i][wc]) ?? 0) > 0));
  const valid = t.rows.map((_, i) => i).filter((i) => !failed.has(i) && !bad.has(i) && !noWeight(i));
  return { all: t.rows.length, valid, failedRules: [...failed].sort((a, b) => a - b), badAnswers: [...bad].sort((a, b) => a - b) };
}

export interface ResultTables {
  results: Table;
  summary: Table;
  counts: ValidRows;
}

const cleanName = (x: string) => x.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^_+|_+$/g, '') || 'survey';

export interface ResultLabels {
  score: string;
  scoreOf: (label: string) => string;
  head: { question: string; type: string; option: string; n: string; pct: string; mean: string; sd: string };
  /** Names of the NPS groups (default English). */
  groups?: { detractor: string; passive: string; promoter: string };
  /** Name of the weight column (default "Weight"). */
  weight?: string;
}

/** The clean, decoded results of a survey: one table of the valid respondents (with scores) and one of summary figures. */
export function buildResultTables(sv: Survey, t: Table, lab: ResultLabels): ResultTables {
  const counts = validRows(t, sv);
  const rows = counts.valid;
  const qs = sv.questions.filter((q) => q.type !== 'skip' || q.col === sv.idCol);
  const used = new Set<string>();
  const unique = (name: string) => { let n = name; let k = 2; while (used.has(n.toLowerCase())) n = `${name} (${k++})`; used.add(n.toLowerCase()); return n; };
  const columns: { name: string; type: 'integer' | 'real' | 'text' }[] = [];
  const data: Cell[][] = rows.map(() => []);
  const addCol = (name: string, type: 'integer' | 'real' | 'text', vals: Cell[]) => { columns.push({ name: unique(name), type }); vals.forEach((v, i) => data[i].push(v)); };
  for (const q of qs) {
    const cells = questionCells(t, rows, q);
    const typed = q.type === 'likert' || q.type === 'nps' || q.type === 'number' ? cells.map((c) => toNum(c)) : q.type === 'skip' ? cells.map((c) => toNum(c) ?? toText(c)) : cells.map((c) => toText(c));
    addCol(q.label || q.col, q.type === 'skip' ? (typed.every((v) => typeof v !== 'string') ? 'integer' : 'text') : colTypeFor(q.type), typed);
    if (q.type === 'multi') {
      const sep = q.sep ?? ';';
      const picked = cells.map((c) => (toText(c) === null ? null : new Set(String(c).split(sep).map((x) => x.trim()).filter(Boolean))));
      for (const o of optionsOf(q, t)) addCol(multiColumn(q, o), 'integer', picked.map((p) => (p === null ? null : p.has(o) ? 1 : 0)));
    }
    if (q.type === 'nps') addCol(npsGroupColumn(q), 'text', typed.map((v) => (typeof v === 'number' ? (v >= 9 ? npsGroups(lab).promoter : v <= 6 ? npsGroups(lab).detractor : npsGroups(lab).passive) : null)));
    if (q.type === 'nps') addCol(npsColumn(q), 'integer', typed.map((v) => (typeof v === 'number' ? (v >= 9 ? 100 : v <= 6 ? -100 : 0) : null)));
    if (q.type === 'ordinal' || (q.type === 'likert' && q.reverse)) addCol(lab.scoreOf(q.label || q.col), 'real', q.type === 'ordinal' ? cells.map((c) => { const v = scoreOf(q, c); return v === null ? null : numericValues(q, [c])[0]; }) : numericValues(q, cells));
  }
  const items = sv.questions.filter((q) => q.type === 'likert' || q.type === 'ordinal' || q.type === 'nps');
  if (items.length >= 2) {
    const sc = compositeScores(t, rows, items);
    addCol(lab.score, 'real', sc.map((x) => (x === null ? null : Math.round(x * 100) / 100)));
  }
  const wi = sv.weights ? respondentWeights(t, { ...sv, filter: undefined, excludeFailed: true }) : null;
  if (wi && wi.w.length === rows.length) addCol(weightColumn(lab), 'real', wi.w.map((x) => Math.round(x * 10000) / 10000));
  const base = cleanName(sv.name);
  const results: Table = { name: `${base}_results`, columns, rows: data };
  const st = summaryTable({ ...sv, filter: undefined, excludeFailed: true }, t, lab.head);
  const summary: Table = { name: `${base}_summary`, columns: st.columns, rows: st.rows };
  return { results, summary, counts };
}

/** Raw response tables of surveys that have published validated results — dashboards, apps and reports pick from the rest. */
export function rawSurveyTables(surveys: Survey[]): Set<string> {
  const out = new Set<string>();
  for (const sv of surveys) if (sv.published) { out.add(sv.table); if (sv.table2) out.add(sv.table2); }
  return out;
}

/** Tables a dashboard, app or report may be built on: everything except the raw responses of published surveys. */
export function pickableTables(tables: Table[], surveys: Survey[]): Table[] {
  const raw = rawSurveyTables(surveys);
  return raw.size ? tables.filter((t) => !raw.has(t.name)) : tables;
}

/** Column and heading texts of the published tables, in the interface language. */
export function resultLabels(lang: string): ResultLabels {
  const fa = lang === 'fa';
  const s = (en: string, f: string) => (fa ? f : en);
  return {
    score: s('Score (0–100)', 'نمره (۰ تا ۱۰۰)'),
    scoreOf: (l: string) => `${l} ${s('(score)', '(نمره)')}`,
    weight: s('Weight', 'وزن'),
    groups: { detractor: s('Detractors', 'منتقدان'), passive: s('Passives', 'خنثی‌ها'), promoter: s('Promoters', 'مروجان') },
    head: { question: s('Question', 'پرسش'), type: s('Type', 'نوع'), option: s('Option', 'گزینه'), n: s('Count', 'تعداد'), pct: s('Percent', 'درصد'), mean: s('Mean', 'میانگین'), sd: s('Std. dev.', 'انحراف معیار') },
  };
}

/** Same columns and rows? */
export function sameTable(a: Table | undefined, b: Table): boolean {
  return !!a && JSON.stringify(a.columns) === JSON.stringify(b.columns) && JSON.stringify(a.rows) === JSON.stringify(b.rows);
}

/** Helper column of a published NPS question: +100 promoter, 0 passive, −100 detractor. Its average is the NPS, so it follows dashboard filters. */
export const npsColumn = (q: SurveyQuestion): string => `${q.label || q.col} (NPS)`;

/** NPS group names in scale order (detractors → promoters). */
export const npsGroups = (lab: ResultLabels) => lab.groups ?? { detractor: 'Detractors', passive: 'Passives', promoter: 'Promoters' };
/** Text column with the NPS group of each respondent. */
export const npsGroupColumn = (q: SurveyQuestion): string => `${q.label || q.col} (group)`;
/** 0/1 column of one option of a multiple-choice question (blank when the question was not answered). */
export const multiColumn = (q: SurveyQuestion, option: string): string => `${q.label || q.col}: ${option}`;

/** Name of the respondent-weight column of the published results table. */
export const weightColumn = (lab: ResultLabels): string => lab.weight ?? 'Weight';
