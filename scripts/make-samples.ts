// Writes the sample files into /samples (CSV tables and complete projects, English and Persian).
//   npx tsx scripts/make-samples.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { toCsv } from '../src/core/exporters';
import { serializeProject } from '../src/core/storage';
import { newProject } from '../src/store/actions';
import { getState, setState } from '../src/store/store';
import { loadSample, loadSurveySample } from './samples/sampleProject';
import { loadPlanSample } from './samples/planSample';
import { loadOkrSample } from './samples/okrSample';
import { loadProjectSample } from './samples/projectSample';
import { loadBudgetSample, loadIncomeSample } from './samples/budgetSample';
import { loadRiskSample } from './samples/riskSample';
import { loadEngagementSample, loadExitSample, loadFeedback360Sample, loadOnboardingSample, loadTrainingSample } from './samples/hrSurveys';
import { setSampleLang } from './samples/sampleText';
import { loadAnalysisLab, loadMacrosLab, writeCombineFiles } from './samples/labSamples';
import { loadDecisionLab } from './samples/decisionSamples';

const OUT = new URL('../samples/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
setState({ hydrated: true });

const project = (name: string) => {
  const s = getState();
  return serializeProject({
    name, tables: s.tables, relations: s.relations, queries: s.queries, layout: s.layout, dashboards: s.dashboards,
    presentations: s.presentations, reports: s.reports, forms: s.forms, apps: s.apps, surveys: s.surveys, decisions: s.decisions, sheets: s.sheets,
    themes: s.themes, functions: s.functions,
  } as Parameters<typeof serializeProject>[0]);
};
const slug = (n: string) => n.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');

for (const lang of ['en', 'fa'] as const) {
  setSampleLang(lang);
  const dir = `${OUT}${lang === 'en' ? 'english' : 'farsi'}/`;
  mkdirSync(dir, { recursive: true });
  const jobs: [string, () => void, string][] = [
    ['sales', loadSample, lang === 'en' ? 'Sales sample' : 'نمونهٔ فروش'],
    ['survey', loadSurveySample, lang === 'en' ? 'Survey sample' : 'نمونهٔ نظرسنجی'],
    ['plan-vs-actual', loadPlanSample, lang === 'en' ? 'Plan vs actual template' : 'قالب برنامه و عملکرد'],
    ['income', loadIncomeSample, lang === 'en' ? 'Income vs target template' : 'قالب درآمد و هدف'],
    ['budget', loadBudgetSample, lang === 'en' ? 'Budget vs actual template' : 'قالب بودجه و عملکرد'],
    ['project', loadProjectSample, lang === 'en' ? 'Project tasks template' : 'قالب وظایف پروژه'],
    ['hr-engagement', loadEngagementSample, lang === 'en' ? 'HR survey: employee engagement' : 'نظرسنجی منابع انسانی: مشارکت کارکنان'],
    ['hr-onboarding', loadOnboardingSample, lang === 'en' ? 'HR survey: new-hire onboarding' : 'نظرسنجی منابع انسانی: شروع به کار'],
    ['hr-exit', loadExitSample, lang === 'en' ? 'HR survey: exit interview' : 'نظرسنجی منابع انسانی: مصاحبهٔ خروج'],
    ['hr-360', loadFeedback360Sample, lang === 'en' ? 'HR survey: 360° manager feedback' : 'نظرسنجی منابع انسانی: بازخورد ۳۶۰ درجه'],
    ['hr-training', loadTrainingSample, lang === 'en' ? 'HR survey: training evaluation' : 'نظرسنجی منابع انسانی: ارزیابی آموزش'],
    ['risk', loadRiskSample, lang === 'en' ? 'Risk register template' : 'قالب مدیریت ریسک'],
    ['analysis-lab', loadAnalysisLab, lang === 'en' ? 'Analysis lab: groups, regression, clusters' : 'آزمایشگاه تحلیل: گروه‌ها، رگرسیون، خوشه‌ها'],
    ['macros-lab', loadMacrosLab, lang === 'en' ? 'Macros lab: clean, summarise, trigger' : 'آزمایشگاه ماکرو: پاک‌سازی، خلاصه، رویداد'],
    ['decisions-lab', loadDecisionLab, lang === 'en' ? 'Decisions lab: AHP, BWM, fuzzy, entropy, CRITIC' : 'آزمایشگاه تصمیم‌گیری: AHP، BWM، فازی، آنتروپی، CRITIC'],
    ['okr', loadOkrSample, lang === 'en' ? 'OKR template' : 'قالب OKR'],
  ];
  for (const [id, load, title] of jobs) {
    newProject();
    setState({ lang });
    load();
    const names = id === 'sales' ? ['customers', 'products', 'orders'] : id === 'survey' ? ['responses'] : id === 'budget' ? ['budget-lines'] : id === 'income' ? ['income-lines'] : id === 'project' ? ['tasks', 'project-info'] : id === 'risk' ? ['risks'] : id.startsWith('hr-') ? ['responses'] : id === 'okr' ? ['objectives', 'key-results', 'check-ins', 'settings'] : id === 'plan-vs-actual' ? ['items', 'plan', 'settings'] : [];
    getState().tables.forEach((t, i) => writeFileSync(`${dir}${id}-${names[i] ?? slug(t.name)}.csv`, toCsv(t.columns.map((c) => c.name), t.rows)));
    writeFileSync(`${dir}${id}.dadepira.json`, project(title));
  }
}
for (const lang of ['en', 'fa'] as const) writeCombineFiles(`${OUT}${lang === 'en' ? 'english' : 'farsi'}/`, lang);
console.log('samples written to', OUT);
