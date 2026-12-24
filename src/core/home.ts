// Project home ("switchboard" / navigation form like Access): one list of everything in the project, grouped by kind,
// each item with the page that opens it.
import type { View } from '../store/store';

export type HomeKind = 'table' | 'sheet' | 'query' | 'form' | 'app' | 'dashboard' | 'report' | 'present' | 'survey' | 'decision';
export interface HomeItem { id: string; name: string; /** a few words about it, e.g. "120 rows" */ note?: { n: number; en: string; fa: string } }
export interface HomeGroup { kind: HomeKind; view: View; en: string; fa: string; items: HomeItem[] }

interface Named { id: string; name: string }
export interface HomeInput {
  tables: { name: string; rows: unknown[] }[];
  sheets: Named[]; queries: Named[]; forms: Named[]; apps: Named[]; dashboards: Named[]; reports: Named[]; presentations: Named[]; surveys: Named[]; decisions: Named[];
}

/** The groups that have something in them, in the order people usually work: data first, results last. */
export function homeGroups(p: HomeInput): HomeGroup[] {
  const list = (xs: Named[]): HomeItem[] => xs.map((x) => ({ id: x.id, name: x.name }));
  const all: HomeGroup[] = [
    { kind: 'table', view: 'data', en: 'Tables', fa: 'جدول‌ها', items: p.tables.map((t) => ({ id: t.name, name: t.name, note: { n: t.rows.length, en: 'rows', fa: 'ردیف' } })) },
    { kind: 'sheet', view: 'sheets', en: 'Sheets', fa: 'برگه‌ها', items: list(p.sheets) },
    { kind: 'form', view: 'forms', en: 'Forms', fa: 'فرم‌ها', items: list(p.forms) },
    { kind: 'query', view: 'query', en: 'Queries', fa: 'پرسمان‌ها', items: list(p.queries) },
    { kind: 'dashboard', view: 'dashboard', en: 'Dashboards', fa: 'داشبوردها', items: list(p.dashboards) },
    { kind: 'report', view: 'report', en: 'Reports', fa: 'گزارش‌ها', items: list(p.reports) },
    { kind: 'present', view: 'present', en: 'Presentations', fa: 'ارائه‌ها', items: list(p.presentations) },
    { kind: 'app', view: 'apps', en: 'Apps', fa: 'برنامه‌ها', items: list(p.apps) },
    { kind: 'survey', view: 'surveys', en: 'Surveys', fa: 'نظرسنجی‌ها', items: list(p.surveys) },
    { kind: 'decision', view: 'decision', en: 'Decisions', fa: 'تصمیم‌ها', items: list(p.decisions) },
  ];
  return all.filter((g) => g.items.length > 0);
}
