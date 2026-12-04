# DadePira — backlog (به ترتیب اولویت)

1. ~~داشبورد نظرسنجی با یک کلیک~~ — انجام شد
2. ~~بیلد کامل~~ — `tsc` و `vite build` روی دستگاه کاربر موفق (۱۲ نوامبر)؛ فقط شش خطای قدیمی `e2e.cjs` (شمارش جدول‌ها) هنوز بررسی نشده
3. ~~وزن نمونه‌گیری پاسخ‌دهندگان~~ — انجام شد (raking، ستون وزن، سقف، اثر طرح)
4. ~~ورود سریع‌تر داده کاغذی~~ — انجام شد (اسکن کنار فرم، واردشده/جمع‌شده، Ctrl+Enter)
5. ~~گزارش آمادهٔ نظرسنجی~~ — انجام شد (دکمهٔ «ساخت گزارش»)
6. ~~کارهای قدیمی‌تر~~ — انجام شد: انتخاب چند محدوده در شیت (Ctrl+کلیک)، نمودار/شکل شیت در خروجی اکسل (`core/xlsxDrawing.ts`)، ویجت «شکل» در داشبورد
6b. ~~فرم قابل‌خواندن توسط اسکن (OMR)~~ — انجام شد (فاز ۱ و ۲؛ فاز ۳ بعداً: خانه‌های رقم و برش پاسخ‌های باز)
7. بررسی شش خطای قدیمی `e2e.cjs` و تست `e2e-sheets.cjs` (دکمهٔ Custom sort در ریبون)

قواعد کار: پاسخ‌ها فارسی؛ بعد از هر دور zip و گزارش؛ `tsc`/`vite build` کامل را کاربر اجرا می‌کند.

- Item 7 done 2026-11-15: old e2e failures were test-selector issues (fixed); e2e.cjs 61/61, e2e-sheets.cjs 22/22.

- 2026-11-16: Web Worker برای تحلیل سنگین انجام شد (`advisor.worker.ts` با `?worker&inline`، لغو، بازگشت به نخ اصلی)؛ پیشخوان تحلیل (advisor)، PWA، Tauri، عددِ متنی در فرمول/ماکرو انجام شد.

## نقشهٔ راه باقی‌مانده
8. اجرای `npm install && npm run verify` (و `verify:desktop` برای Tauri) توسط کاربر و ارسال `verify-report.txt`؛ تست نصب PWA روی گوشی
9. نسخهٔ بعدی افزونهٔ data-analyst.js → `node scripts/import-analyst.mjs` (هستهٔ تحلیل + افزونهٔ گزارش؛ v1.8 انجام شد، پل «تحلیل ← گزارش» انجام شد). نواقص: Wilcoxon/Mann-Kendall دقیق برای n کوچک، اعتبارسنجی ورودی fisher/friedman. ماژول‌های جا‌مانده: درخت تصمیم، جنگل تصادفی/KNN/بیز ساده، isolation forest، ماهالانوبیس، ridge/lasso، Theil–Sen/LOWESS، پواسون/NB/چندجمله‌ای/ترتیبی، مدل مختلط، ANCOVA/MANOVA/Hotelling، Mauchly، Šidák/Bonferroni، Holt-Winters/تجزیهٔ فصلی، جایگزینی داده گمشده، MDS/t-SNE، ماشین‌حساب توزیع
10. آزمودن پیشخوان تحلیل با دادهٔ واقعی کاربر و اصلاح قواعد
11. چیدمان موبایلِ شیت و ویرایشگر ارائه؛ تست لمسی روی دستگاه واقعی
12. انتشار در GitHub (مخزن جدید، تگ v0.1.0، اسکرین‌شات، راهنمای انگلیسی)
13. صفحهٔ «شروع سریع» ✔ (2026-11-17: در صفحهٔ خالی داده)
14. اختیاری: تشخیص دست‌خط OMR، اندروید با Capacitor، مقایسهٔ ستون‌با‌ستونِ عدد-متن در ماکرو، `$5`/`1e3` در سلول شیت
- 2026-11-17: «نمونه‌ها کنار هم» (فرمت اوریجین) در تحلیل انجام شد. ایده‌های بعدی: جفت‌های X/Y (ستون X مشترک و چند Y)، ورود مستقیم .opju/.prism ندارد؛ فقط CSV/Excel.
- 2026-11-17: کاربر نمونه می‌فرستد؛ برخی فایل‌های اوریجین دو ردیف سرستون دارند (نام نمونه + واحد/توضیح) → هنگام ورود CSV/اکسل تشخیص سرستون دوردیفی و ادغام نام‌ها (یا حذف ردیف واحد) اضافه شود
- 2026-11-17: تبدیل بلوک‌های کنار هم با ۱ تا ۳ ردیف سرستون (بلوک جدا با ستون خالی یا تکرار نام ستون اول) انجام شد؛ بعدی: ورود اولیهٔ CSV/اکسل با سرستون چندردیفی در صفحهٔ داده، X/Y برای رگرسیون هر بلوک
- 2026-11-17: ورودی‌ها اغلب اکسل و CSV، گاهی txt و json (خروجی دستگاه‌های آنالیز/سنسور). اولویت بعدی: ورود با پیش‌نمایش (حدس چیدمان: بلوک، ردیف‌های سرستون، واحد) + «قالب ورود ذخیره‌شده» برای هر دستگاه؛ داده خام دست‌نخورده، جدول استاندارد جدا

## ورود داده‌های دستگاه (مرحله‌ای)
- مرحلهٔ ۱ ✔ (2026-11-17): تشخیص شروع جدول، خط‌های متادیتا و ۰ تا ۳ ردیف سرستون در CSV/txt + اصلاح دستی در پنجرهٔ ورود (`analyzeLayout`)
- مرحلهٔ ۲ ✔ (2026-11-17): اعشار ویرگولی، جداکنندهٔ فاصله (هم‌ترازشده)، ذخیرهٔ متادیتا به‌صورت جدول <نام>_meta
- مرحلهٔ ۳ ✔ (2026-11-17): ورود .xlsx در صفحهٔ داده (هر برگه یک جدول) با همان تحلیل چیدمان؛ هنوز: فرمول‌ها فقط متن‌اند، برگهٔ Details چندبرگی خاص TA جدا پردازش نمی‌شود
- مرحلهٔ ۴ ✔ (2026-11-17): قالب ورود ذخیره‌شده (localStorage مرورگر؛ پیشنهاد خودکار بر اساس نام ستون‌ها). هنوز: همگام‌سازی قالب‌ها داخل فایل پروژه، اشتراک قالب بین کاربران
- مرحلهٔ ۵ ✔ (2026-11-17): ویرایش نام ستون و نادیده‌گرفتن ستون هنگام ورود (ذخیره در قالب) + «طراحی جدول» (جدول خالی با ستون و نوع دلخواه). هنوز: نگاشت ورود به جدولِ از پیش‌طراحی‌شده (افزودن به جدول موجود)
- JSON فعلاً کنار گذاشته شد

## تجاری‌سازی — چک‌لیست (2026-11-17)
- [ ] اجرای `npm run verify` و `verify:desktop` روی سیستم کاربر؛ نصب PWA روی گوشی
- [x] اعتبارسنجی آماری در برابر SciPy: `scripts/validation/gen_refs.py` + `compare.ts` + `tests/statsValidation.test.ts` (352 مقایسه، ۰ مغایرت (+ ANOVA دوراهه، اندازه‌گیری مکرر با GG، Kaplan-Meier، log-rank، Cox با numpy مستقل): t، Welch، جفتی، ANOVA، Kruskal، Mann-Whitney، Wilcoxon، Pearson/Spearman، Levene، رگرسیون ساده/چندگانه، لجستیک، KS، Shapiro، D'Agostino، Tukey، Friedman، کای‌دو، Fisher، McNemar)
- [x] اعتبارسنجی بقا/Cox، ANOVA دوراهه، اندازه‌گیری مکرر انجام شد؛ مانده: خوشه‌بندی و ماژول‌های جاافتاده با R
- [ ] انتخاب مجوز (MIT فعلی؛ برای فروش تصمیم لازم است) و بررسی مجوز وابستگی‌ها
- [ ] جستجوی علامت تجاری/دامنهٔ «DadePira»
- [ ] امضای کد (Windows/macOS) و به‌روزرسانی خودکار Tauri
- [ ] لایسنس‌گذاری و پرداخت (کلید آفلاین یا اشتراک)
- [ ] شرایط استفاده، حریم خصوصی، پشتیبانی
- [ ] تست با کاربران واقعی؛ چیدمان موبایل شیت/ارائه؛ دسترس‌پذیری (ناوبری صفحه‌کلید، صفحه‌خوان)
- [x] 2026-11-17: هدف‌های لمسی بزرگ‌تر روی صفحهٔ لمسی (`pointer: coarse`)؛ شیت و ارائه روی ۳۹۰px بررسی شد (قابل‌استفاده)؛ مانده: ویرایش پیشرفتهٔ ارائه و ریبون شیت روی گوشی، تست لمسی روی دستگاه واقعی
- [x] 2026-11-17: استحکام ورود: فایل باینری، xlsx خراب و فایل بدون ردیف پیام روشن می‌دهند؛ ۲۰۰هزار ردیف: ورود ۱٫۶ ثانیه، تحلیل ۱ تا ۷ ثانیه با صفحهٔ روان. مانده: تحلیل ANOVA روی دادهٔ خیلی بزرگ کند (۷ ثانیه)، فایل‌های بسیار بزرگ (>۵۰۰ هزار ردیف) آزموده نشده

## ابزارهای داده (2026-11-18) — به ترتیب اجرا
- [x] A. مقادیر گم‌شده (impute: میانگین/میانه/مد/مقدار ثابت/قبلی/بعدی/درون‌یابی) + شناسایی و کنترل دادهٔ پرت (IQR/z-score: علامت‌گذاری، جایگزینی، حذف)
- [x] B. تقسیم ستون (با جداکننده/الگو) و ادغام ستون‌ها
- [x] C. unpivot (عریض به بلند) و transpose یک‌کلیکی روی صفحهٔ داده
- [x] D. تبدیل‌ها: نرمال‌سازی (z-score، min-max)، لگاریتم، ریشه، Box-Cox، گسسته‌سازی (binning)
- [x] E. ثبت مراحل پاک‌سازی و بازاجرا روی داده جدید (جفت قالب‌های ورود)
- [x] F. بعداً: اعتبارسنجی با قاعده، تطبیق فازی، ابزار تاریخ، نسخه‌گذاری، ورود به جدول موجود

## Work management (2026-11-20)
- [x] Plan vs actual template (`samples/*/plan-vs-actual.dadepira.json`): yearly plan, monthly actuals, progress per item and totals (average of % and weighted).
- [x] One-click “Plan item…” (12 months from a yearly target) and a status per item (🟢 ≥95%, 🟡 ≥80%, 🔴, ⚪).
- [x] “Monthly results…” entry window (all items of a month at once) and a setting for whether a result of 0 counts as reported.
- [x] Five HR survey templates (`samples/*/hr-*.dadepira.json`): engagement + eNPS (raked to headcount), onboarding, exit interview, 360° feedback (rater weights), training evaluation; each with reverse items, trap / consistency / straight-lining / logic checks. Not yet: QR code on the plain printed form.
- [x] Record weights in plan vs actual: optional 6th column “Record weight” (empty = 1, 0 = leave the record out, 0.5 = half) scales a month's plan and result in cumulative / year / on-track / unit figures; weight box in “Monthly results…”. Not yet: the same for OKR check-ins, budget lines and project tasks.
- [x] Risk register template (`samples/*/risk.dadepira.json`): probability × impact score, level (🔴🟡🟢, closed ⚪ excluded), target after mitigation, risk matrix, top-risks bar coloured by score, per category/owner. “Risks…” window on the Data page (edit probability / impact / status, add a new risk with automatic ID).
- [x] OKR template (`samples/*/okr.dadepira.json`): key results with start → target (also lower-is-better), check-ins with history, objective progress (average and weighted), 0–100% cap setting, “Check-in…” window.
- [x] Project tasks template (`samples/*/project.dadepira.json`): planned vs actual %, effort-weighted, flags, workload per owner.
- [x] Project tasks: “Update progress…” quick window (progress, blocked, as-of date).
- [x] Budget vs actual template (`samples/*/budget.dadepira.json`): variance to date, year forecast, status, cumulative chart.
- [x] Gantt chart widget (new dashboard widget type `gantt`: label, start day, end day, progress, today) used in the project template.
- [x] Budget “Monthly actuals…” quick-entry window.
- [x] Real conditional formatting for dashboard table cells, number cards and gauges (colour rules editor); ready-made rules in the four templates. Data page grid rules + colour scales done (saved inside the table, so they travel with the project file). Rules follow a column rename. Gantt bars (by progress %) and single-series bar/column charts (by value) use the rules too.
- [x] Income vs target template (`samples/*/income.dadepira.json`): budget template with the sign turned around.
- [ ] Later: colored cells (real conditional formatting) and a “behind plan” alert; a planning grid sheet (months as columns) with data entry.

## Multi-criteria decisions / تصمیم‌گیری چندمعیاره (0.3.0) — به ترتیب اجرا
- [x] هستهٔ محاسبه (وزن‌دهی، رتبه‌بندی، فازی، حساسیت)، توابع برگه، خروجی‌ها (جدول، اکسل زنده، نمودار، گزارش)، ۱۰ قالب مهندسی
- [x] ۱. اتصال `decisions` به استور/ذخیره‌سازی/فایل پروژه، ناوبری، مسیر صفحه، i18n
- [x] ۲. صفحهٔ «تصمیم‌گیری»: ماتریس + درون‌ریزی از جدول، وزن‌ها، روش‌ها، نتیجه و نمودار، پایداری، فازی، خروجی‌ها
- [x] ۳. نمونه‌فایل‌های قالب‌ها در samples/
- [x] ۴. توابع SQL
- [x] ۵. راهنما، README، EXAMPLES، CHANGELOG؛ (اجرا نشده روی دستگاه واقعی؛ UI فقط بررسی نحوی/نوع شده) انجام‌شده: AHP گروهی، نظرسنجی خبرگان، به‌روزرسانی از جدول منبع. بعداً: ورود/خروج تصمیم به‌تنهایی، حساسیت روی وزن‌های گروهی

## چیزهایی که کاربران از اکسل می‌خواهند و اکسل ندارد / Excel gaps — roadmap
وضعیت: ✅ انجام‌شده، 🟡 بخشی، ⬜ بعداً. ترتیب اجرا از بالا.
- [x] ۴. قالب‌بندی شرطی ساده‌تر با فرمول: شرط‌های تو در تو (و / یا / نه)، سوئیچ‌کیس با «اولین حالت منطبق» و پیش‌فرض، سوئیچ روی فرمول؛ خروجی اکسل به‌صورت قاعدهٔ فرمولی. (UI رندر نشده؛ هسته و خروجی تست‌شده)
- [x] ۱. تاریخچهٔ تغییرات سلول و بازگردانی عمیق: زمان، مقدار قبل/بعد، بازگردانی یک تغییر یا یک محدوده به پیش از یک لحظه (نام کاربر ثبت نمی‌شود چون برنامه تک‌کاربره است؛ UI رندر نشده)
- [x] ۲ (بخش بررسی خطا). فرمول ناسازگار با همسایه‌ها و عدد تایپی وسط فرمول‌ها با اصلاح یک‌کلیکی؛ نقشهٔ وابستگی و جدا کردن داده/محاسبه/نمایش هنوز مانده
- [x] ۲ (نقشهٔ وابستگی). سطح‌به‌سطح پیشینه/وابسته میان برگه‌ها و نام‌ها + جدول ورودی/محاسبه/خروجی هر برگه (۲۶ نوامبر)
- [x] ۲ (باقی‌مانده). نمای «نقش سلول‌ها» (ورودی/محاسبه/خروجی روی شبکه) و بررسی ارجاع شکسته (۲۷ نوامبر)
- [x] ۶. توضیح خطاها به زبان ساده (#REF!, #VALUE! … با علت و پیشنهاد اصلاح)، فارسی و انگلیسی
- 🟡 ۳. قفل: رمز اختیاری + محدودهٔ «یک‌بار‌نوشتن» انجام شد (آزموده‌شده در Chromium). مانده: مجوز به‌ازای نقش/کاربر (نیازمند هویت کاربر؛ با مورد ۱۰ می‌آید)، محدوده‌های ویرایش‌پذیر نام‌دار
- 🟡 ۵. ماکرو بدون VBA: ضبط‌کنندهٔ شیت (مقدار/فرمول سلول) و واگرد نوشتن‌های ماکرو انجام شد. مانده: ضبط قالب/ردیف/ستون، آدرس نسبی، اجرا با رویداد (تغییر سلول/فرم چاپی)، دیدن کتابخانهٔ مشترک در ماکروی اپ‌ها | ۲۷ نوامبر: راه‌انداز «وقتی سلول‌ها تغییر کنند» انجام شد ؛ ضبط قالب‌بندی + DD.setFormat انجام شد ؛ کتابخانهٔ مشترک در ماکروی اپ هم انجام شد ؛ ضبط درج/حذف ردیف و ستون هم انجام شد ؛ آدرس نسبی (ضبط نسبی + DD.at) هم انجام شد (مانده: ضبط مرتب‌سازی، جابه‌جایی فرمول‌ها در ضبط نسبی)
- 🟡 ۷. ترکیب دادهٔ چند فایل (اتصال و روابط موجود؛ ادغام پوشه‌ای/خودکار بعداً)
- ✅ ۸. تاریخ جلالی و راست‌به‌چپ
- ✅ ۹. آمار، تصمیم‌گیری چندمعیاره و حساسیت داخلی
- 🟡 ۱۰. همکاری هم‌زمان آفلاین (تصمیم کاربر: شبکهٔ محلی/پوشهٔ مشترک، امنیت مهم، ادغام شبیه پایگاه داده، استاندارد مشابه، آسیب نرسیدن به داده). انجام‌شده (۲۷ نوامبر): هستهٔ ادغام (تراکنش، اولین‌کامیت‌کننده برنده، تغییر ردشده نگه داشته می‌شود) + لاگ امن پوشهٔ مشترک (رمزنگاری، امضا، نقش‌ها، فهرست اعضای امضاشده، تشخیص دستکاری، نوشتن اتمیک) با ۱۶ تست؛ سند docs/COLLAB.md. مانده: آداپتر فایل (File System Access / Tauri)، پنجرهٔ «اشتراک پروژه»، نگاشت Sheets و جدول‌ها به کلیدها، اسنپ‌شات، حضور، حالت سرور شبکه‌ی محلی در برنامهٔ دسکتاپ

- [x] اندروید: workflow `.github/workflows/android.yml` (APK امضاشده؛ کلید اختصاصی با secrets یا کلید موقت). آزمایش‌نشده؛ اولین اجرا روی GitHub لاگ می‌خواهد. PWA همچنان راه ساده‌تر است.
