// Ready templates offered on the empty start page. The content is the same projects as in /samples
// (written by scripts/make-samples.ts), built into the app so they also work offline and in the single-file build.
import budgetEn from '../../samples/english/budget.dadepira.json';
import budgetFa from '../../samples/farsi/budget.dadepira.json';
import planEn from '../../samples/english/plan-vs-actual.dadepira.json';
import planFa from '../../samples/farsi/plan-vs-actual.dadepira.json';
import projectEn from '../../samples/english/project.dadepira.json';
import projectFa from '../../samples/farsi/project.dadepira.json';
import okrEn from '../../samples/english/okr.dadepira.json';
import okrFa from '../../samples/farsi/okr.dadepira.json';
import riskEn from '../../samples/english/risk.dadepira.json';
import riskFa from '../../samples/farsi/risk.dadepira.json';
import salesEn from '../../samples/english/sales.dadepira.json';
import salesFa from '../../samples/farsi/sales.dadepira.json';

export interface Starter { id: string; en: [name: string, what: string]; fa: [name: string, what: string]; files: { en: unknown; fa: unknown } }

export const STARTERS: Starter[] = [
  { id: 'sales', files: { en: salesEn, fa: salesFa }, en: ['Sales example', 'Customers, products and orders with a dashboard — the best one to explore.'], fa: ['نمونهٔ فروش', 'مشتری، کالا و سفارش همراه داشبورد؛ بهترین گزینه برای گشت‌وگذار.'] },
  { id: 'budget', files: { en: budgetEn, fa: budgetFa }, en: ['Budget', 'Budget against actual spending, month by month.'], fa: ['بودجه', 'بودجه در برابر هزینهٔ واقعی، ماه به ماه.'] },
  { id: 'plan', files: { en: planEn, fa: planFa }, en: ['Plan vs actual', 'A yearly plan, monthly results and the progress of each item.'], fa: ['برنامه و عملکرد', 'برنامهٔ سالانه، عملکرد ماهانه و درصد پیشرفت هر قلم.'] },
  { id: 'project', files: { en: projectEn, fa: projectFa }, en: ['Project tasks', 'Tasks, owners, dates and what is running late.'], fa: ['وظایف پروژه', 'کارها، مسئول‌ها، تاریخ‌ها و کارهای عقب‌افتاده.'] },
  { id: 'risk', files: { en: riskEn, fa: riskFa }, en: ['Risk register', 'Risks, their likelihood and impact, and who follows them up.'], fa: ['مدیریت ریسک', 'ریسک‌ها، احتمال و اثر هرکدام و پیگیرشان.'] },
  { id: 'okr', files: { en: okrEn, fa: okrFa }, en: ['Goals (OKR)', 'Objectives, key results and weekly progress.'], fa: ['اهداف (OKR)', 'هدف‌ها، نتایج کلیدی و پیشرفت هفتگی.'] },
];

export function starterText(id: string, lang: 'en' | 'fa'): string {
  const s = STARTERS.find((x) => x.id === id);
  if (!s) throw new Error(`unknown template ${id}`);
  return JSON.stringify(s.files[lang]);
}
