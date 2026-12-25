# Sample data · نمونه داده

Two small made-up data sets, each in English (`english/`) and Persian (`farsi/`). A few of them are built into DadePira as ready templates on the empty start page (see `src/core/starters.ts`); the rest are only here.

| File | What it is | How to use |
|---|---|---|
| `sales.dadepira.json` | A complete project: customers, products and orders tables with relations, a sales dashboard (KPI, bar, pie, scatter, pivot, gauge, funnel, treemap, heat map…), a presentation, a report, a form and an app | **File → Open project** |
| `sales-customers.csv`, `sales-products.csv`, `sales-orders.csv` | The three tables alone | **Data → Import** (or drop on the window) |
| `survey.dadepira.json` | 140 made-up respondents, question types detected, a reverse-worded item and verification rules set up | **File → Open project**, then open *Surveys* |
| `survey-responses.csv` | Only the survey responses table | **Data → Import**, then *Surveys → New survey from a table* |
| `plan-vs-actual.dadepira.json` | **Template**: yearly plan per item (count, amount, hours, person-hours…), monthly actuals, progress per item (month, cumulative, year) and a total in two styles (average of percentages, weighted), with a dashboard | **File → Open project**, then replace the items and numbers with yours |
| `plan-vs-actual-items.csv`, `plan-vs-actual-plan.csv` | The two tables alone | **Data → Import** |
| `analysis-lab.dadepira.json` | **Lab**: four tables for the Analysis advisor — customers (3 hidden segments → clusters), A/B test (2 groups), training methods (3 groups, ANOVA + post-hoc), advertising vs sales (regression) | **File → Open project**, then *Analysis* |
| `macros-lab.dadepira.json` | **Lab**: messy orders, a shared library, 3 macros (clean, monthly summary → table + sheet, trigger on a new record) and a custom function | **File → Open project**, then **▶ Macros → Allow** |
| `combine/` | Four monthly CSVs (one with columns reordered + an extra column) and an Excel workbook with one sheet per branch | **Data → Combine** |
| `decisions-lab.dadepira.json` | **Lab**: four multi-criteria decisions — suppliers from a table with AHP weights (six methods), contractors with BWM + fuzzy ratings, materials with entropy weights, maintenance priorities with CRITIC weights; a report built from the first | **File → Open project**, then *Decisions* |
| `decisions-lab-*.csv` | The supplier table alone | **Data → Import** |
| `okr.dadepira.json` | **Template**: objectives, key results (start → target, also “lower is better”), weekly check-ins, progress per result/objective (average and weighted) and a dashboard | **File → Open project**, then replace the objectives and results with yours |
| `project.dadepira.json` | **Template**: tasks with phase, owner, dates, progress and effort; planned vs actual % (effort-weighted), status flags, workload per owner, dashboard | **File → Open project**, then replace the tasks and set the as-of date |
| `project-tasks.csv`, `project-project-info.csv` | The two tables alone | **Data → Import** |
| `budget.dadepira.json` | **Template**: expense budget vs actual per line and month, to-date variance, year forecast, status, cumulative chart, dashboard | **File → Open project**, then replace the lines and amounts with yours |
| `budget-budget-lines.csv` | The table alone | **Data → Import** |
| `income.dadepira.json` | **Template**: income vs monthly target per line (variance = actual − target, achieved %, year forecast, status, cumulative chart, dashboard) | **File → Open project**, then replace the lines and amounts with yours |
| `income-income-lines.csv` | The table alone | **Data → Import** |
| `risk.dadepira.json` | **Template**: risk register (probability × impact, target after mitigation, level, owner, status), risk matrix, top risks, dashboard | **File → Open project**, then replace the risks with yours |
| `risk-risks.csv` | The table alone | **Data → Import** |
| `hr-engagement.dadepira.json`, `hr-onboarding…`, `hr-exit…`, `hr-360…`, `hr-training…` | **Survey templates for HR** (engagement + eNPS weighted to headcount, new-hire onboarding, exit interview, 360° manager feedback with rater weights, training evaluation) with made-up answers, reverse-worded items, skip patterns and verification rules | **File → Open project**, then *Surveys*; replace the answers with yours |
| `hr-*-responses.csv` | The response tables alone | **Data → Import** |
| `okr-objectives.csv`, `okr-key-results.csv`, `okr-check-ins.csv`, `okr-settings.csv` | The four tables alone | **Data → Import** |

One example per component: see [docs/EXAMPLES.md](../docs/EXAMPLES.md).

All people, numbers and answers are invented (deterministic, same every time).

برای باز کردن پروژهٔ کامل از «باز کردن پروژه» و برای فقط جدول‌ها از «ورود داده» استفاده کنید. همهٔ نام‌ها و عددها ساختگی‌اند.

Regenerate: `npx tsx scripts/make-samples.ts` (the generators live in `scripts/samples/`).
