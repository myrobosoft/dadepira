// Editor configuration for DadePira's own use of the rich-text editor (see docs/word/config-fa.md).

type Lang = 'fa' | 'en';
const L = (lang: Lang, fa: string, en: string) => (lang === 'fa' ? fa : en);

/**
 * A report written for a busy decision maker: the answer first (a short executive summary that says what to know, why it matters and what to do),
 * then findings whose headings state the point, a short method note and an appendix. Grey lines are hints to replace.
 */
export function decisionReportHtml(lang: Lang): string {
  const hint = (fa: string, en: string) => `<p style="color:#6b7280;font-size:0.9em"><em>${L(lang, fa, en)}</em></p>`;
  return [
    `<h1>${L(lang, 'عنوان گزارش', 'Report title')}</h1>`,
    `<p>${L(lang, 'تهیه‌کننده: ', 'Prepared by: ')} · ${L(lang, 'تاریخ: ', 'Date: ')}</p>`,
    `<h2>${L(lang, 'خلاصهٔ مدیریتی', 'Executive summary')}</h2>`,
    hint('حداکثر یک صفحه (حدود ۵ تا ۱۰٪ طول گزارش). مدیر ممکن است فقط همین بخش را بخواند.', 'One page at most (about 5–10% of the report). A manager may read only this part.'),
    `<p><strong>${L(lang, 'چه چیزی را باید بدانید؟', 'What you need to know')}</strong></p><ul><li></li></ul>`,
    `<p><strong>${L(lang, 'چرا مهم است؟', 'Why it matters')}</strong></p><ul><li></li></ul>`,
    `<p><strong>${L(lang, 'چه کاری باید انجام شود؟ (توصیه)', 'What should be done (recommendation)')}</strong></p><ul><li></li></ul>`,
    `<h2>${L(lang, 'یافته‌ها', 'Findings')}</h2>`,
    hint('عنوان هر یافته را به‌صورت نتیجه بنویسید، مثلاً «فروش در فصل چهارم ۱۲٪ رشد کرد». از «درج از داشبورد» برای نمودار و جدول استفاده کنید.', 'Write each finding’s heading as the point, e.g. “Sales grew 12% in Q4”. Use “From dashboard” to add charts and tables.'),
    `<h3>${L(lang, 'نتیجهٔ اول', 'First finding')}</h3><p></p>`,
    `<h3>${L(lang, 'نتیجهٔ دوم', 'Second finding')}</h3><p></p>`,
    `<h2>${L(lang, 'توصیه‌ها و گام‌های بعدی', 'Recommendations and next steps')}</h2><ol><li></li></ol>`,
    `<h2>${L(lang, 'روش کار (کوتاه)', 'Method (brief)')}</h2><p></p>`,
    `<h2>${L(lang, 'پیوست', 'Appendix')}</h2><p></p>`,
  ].join('');
}

/** Work environments offered in View ▸ Workspace of the report editor; each starts an empty document from a template. */
export function reportWorkspaces(lang: Lang) {
  return [
    { id: 'report', label: 'گزارش', labelEn: 'Report', icon: '📊' },
    {
      id: 'decision', label: 'گزارش تصمیم‌محور', labelEn: 'Decision report', icon: '🎯',
      template: { html: decisionReportHtml(lang) },
    },
    {
      id: 'letter', label: 'نامهٔ اداری', labelEn: 'Official letter', icon: '✉',
      template: { html: `<p style="text-align:${lang === 'fa' ? 'left' : 'right'}">${L(lang, 'تاریخ: ', 'Date: ')}</p><p>${L(lang, 'شمارهٔ نامه: ', 'Ref. no.: ')}</p><h3>${L(lang, 'موضوع: ', 'Subject: ')}</h3><p>${L(lang, 'با سلام و احترام،', 'Dear Sir or Madam,')}</p><p></p><p>${L(lang, 'با تشکر', 'Kind regards,')}</p><p></p>`, when: 'empty' },
    },
    {
      id: 'minutes', label: 'صورت‌جلسه', labelEn: 'Meeting minutes', icon: '📝',
      template: { html: `<h2>${L(lang, 'صورت‌جلسه', 'Meeting minutes')}</h2><p>${L(lang, 'تاریخ و مکان: ', 'Date and place: ')}</p><p>${L(lang, 'حاضران: ', 'Attendees: ')}</p><h3>${L(lang, 'دستور جلسه', 'Agenda')}</h3><ol><li></li></ol><h3>${L(lang, 'مصوبات', 'Decisions')}</h3><ol><li></li></ol><h3>${L(lang, 'اقدامات و مسئولان', 'Actions and owners')}</h3><ol><li></li></ol>`, when: 'empty' },
    },
  ];
}

/** The editor options shared by reports and forms: DadePira saves documents itself, and mailings are not used. */
export function baseConfig(): Record<string, unknown> {
  // The undo/redo buttons live in DadePira's own bar (like every other section), so the editor's ribbon copies are hidden;
  // Ctrl+Z / Ctrl+Y inside the page keep working (physical keys, so they also work on the Persian layout).
  return { storagePrefix: 'dd_', features: { autosave: false }, history: { limit: 100, mergeMs: 700, ui: { ribbonButtons: false, quickAccess: false } } };
}

/** What the report page lets the editor ribbon trigger (the dialogs live in React). */
export interface ReportActions {
  insertFromDashboard(): void;
  analyze(): void;
}

/** A "DadePira" tab inside the editor's own ribbon, so the app's tools sit next to the editor's. */
export function reportConfig(lang: Lang, actions: ReportActions): Record<string, unknown> {
  const tab = {
    id: 'dadepira',
    label: 'DadePira',
    groups: [
      {
        label: L(lang, 'داده', 'Data'),
        buttons: [
          { id: 'dd-insert', label: L(lang, 'درج از داشبورد', 'From dashboard'), icon: '📊', big: true, run: () => actions.insertFromDashboard() },
          { id: 'dd-analyze', label: L(lang, 'تحلیل داده', 'Analyze data'), icon: '📈', big: true, run: () => actions.analyze() },
        ],
      },
    ],
  };
  // hostRibbon: the editor does not draw its tab strip and panel inside the page; the app puts them into its own ribbon (app.ribbon)
  return { ...baseConfig(), ui: { hostRibbon: true }, workspaces: reportWorkspaces(lang), tabs: [tab] };
}

export function formConfig(): Record<string, unknown> {
  return { ...baseConfig(), ui: { hideTabs: ['mail'], hostRibbon: true } };
}
