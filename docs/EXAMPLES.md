# Examples by component / مثال‌ها به تفکیک بخش

Every file is in `samples/english/` (English) and `samples/farsi/` (Persian). Open a project with **Open**; load tables alone with **Data → Import**. All data is invented.
برای باز کردن پروژه از «باز کردن» و برای فقط جدول‌ها از «ورود داده» استفاده کنید. همهٔ داده‌ها ساختگی‌اند.

| Component / بخش | Example / مثال | What to try / چه کنید |
|---|---|---|
| **Data, Relations** | `sales.dadepira.json` | Open *Relations*: customers–orders–products are linked. In *Data* filter, sort, add a computed column. |
| **Queries (SQL)** | `sales.dadepira.json` | *Queries* → open "Revenue by category", change the SQL, press Run; switch between the designer and the SQL text. |
| **Sheets** | `budget.dadepira.json`, `macros-lab.dadepira.json` | Formulas (`SUM`, `IF`, `XLOOKUP`), conditional formatting, a pivot table; the `Summary` sheet in the macros lab is filled by a macro. |
| **Dashboards** | `sales.dadepira.json`, `risk.dadepira.json` | KPI, bar, pie, scatter, pivot, gauge, heat map; click a bar to filter the other widgets; the risk matrix. |
| **Presentations** | `sales.dadepira.json` | Slides with live charts; switch theme; "Offline HTML" gives one file. |
| **Reports** | `sales.dadepira.json`, `analysis-lab.dadepira.json` | Write text, "Insert from dashboard"; from *Analysis* use "Insert everything into report" or a single chart. |
| **Forms** | `sales.dadepira.json` | The customer card form (mail-merge) and print/PDF. |
| **Apps** | `sales.dadepira.json` | The customers app: search, filter, record cards; "Download HTML" for an offline app. |
| **Surveys** | `survey.dadepira.json`, `hr-engagement.dadepira.json` (+ `hr-*`) | Question types, reverse-worded items, attention / straight-lining checks, weighted results, eNPS. |
| **Templates** | `plan-vs-actual`, `okr`, `project`, `budget`, `income`, `risk` | Replace the made-up rows with yours; progress, forecast and status are formulas. |
| **Analysis: compare groups** | `analysis-lab.dadepira.json` → *A/B test* | *Analysis*: table "A/B test", outcome "minutes on page", explained by "group" → the advisor checks assumptions and picks the t-test or the rank test. |
| **Analysis: 3+ groups** | `analysis-lab.dadepira.json` → *Training method* | Outcome "exam score" by "method": ANOVA, post-hoc (Tukey / Games–Howell), effect size. |
| **Analysis: regression** | `analysis-lab.dadepira.json` → *Advertising and sales* | Outcome "sales", explained by "ad spend" and "price" (the data follow sales ≈ 50 + 3·spend − 8·price). |
| **Analysis: clusters** | `analysis-lab.dadepira.json` → *Customers (clusters)* | Choose the table, no outcome ("explore"): three hidden customer segments are found; save the cluster number as a column. |
| **Macros** | `macros-lab.dadepira.json` | Press **▶ Macros → Allow**, then run in order: *1) Clean orders* (tidy names, numbers, remove duplicates) → *2) Monthly summary* (table + sheet). Use **Preview** first to see what a macro would change. |
| **Macro trigger** | `macros-lab.dadepira.json` | *3) Log new lead* runs after a record is added to **Leads** (app form or survey entry) and writes to **Audit log**. Run by hand it uses a sample record. |
| **Shared library** | `macros-lab.dadepira.json` | ▶ Macros → Library: `tidyName`, `toNumber` are used by both macros. |
| **Custom function** | `macros-lab.dadepira.json` | `WITHVAT(x)` works in sheet formulas and SQL (*Custom functions* button `ƒ`). |
| **Combine files** | `combine/` folder | **Data → Combine**: select the four CSVs and the workbook (or drop the folder) → 7 sources, 175 rows. `sales-2026-04.csv` has the columns in another order plus a `note` column: Combine matches by header and lists the difference. The wildcard filter `sales-*.csv` picks only the CSVs. |
| **Decisions: AHP** | `decisions-lab.dadepira.json` → *Supplier choice (from table, AHP)* | Alternatives come from the table *Supplier offers*; pairwise comparisons give the weights (CR shown, must be < 0.1). Results tab: six methods side by side + consensus rank. |
| **Decisions: BWM + fuzzy** | `decisions-lab.dadepira.json` → *Contractor selection* | Weights from best/worst comparisons; Fuzzy tab ranks the same contractors from words (VL…VH). |
| **Decisions: entropy / CRITIC** | `decisions-lab.dadepira.json` → *Material selection*, *Maintenance priorities* | Weights computed from the numbers themselves; Robustness tab shows how stable the winner is. |
| **Decisions in SQL** | any project | `SELECT name, MCDM_RANK('topsis','Supplier offers','Supplier','Unit price ($),Defects (ppm)','cost,cost','equal',name) FROM …` or `DECISION_RANK('Supplier choice', name)`. |

## Try it in 2 minutes / آزمون دو‌دقیقه‌ای
1. Open `macros-lab.dadepira.json` → ▶ Macros → Allow → run macro 1, then 2 → look at *Data* and *Sheets*.
2. Open `analysis-lab.dadepira.json` → *Analysis* → "Customers (clusters)" → Plan and run.
3. *Data → Combine* → choose everything in `combine/`.

Regenerate all samples: `npx tsx scripts/make-samples.ts` (generators: `scripts/samples/`; the new labs are in `labSamples.ts`).
