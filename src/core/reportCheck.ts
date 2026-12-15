import { looksLikeFileName, titleAdvice } from './slideCheck';

export type ReportIssueKind = 'noHeadings' | 'noSummary' | 'longSummary' | 'topicHeading' | 'longHeading' | 'longParagraph' | 'veryLongParagraph' | 'noAlt' | 'badAlt';

export interface ReportIssue {
  kind: ReportIssueKind;
  level: 'warn' | 'tip';
  /** the start of the text the problem is about (to find it in the editor); '' for the report as a whole */
  snippet: string;
  /** numbers the message shows (words, ratio) */
  n?: number;
}

/** Limits, in words. Kept in one place so the messages and the checks agree. */
export const REPORT_LIMITS = { minForSummary: 400, minForHeadings: 500, maxSummary: 250, maxParagraph: 150, maxParagraphWarn: 280, maxHeading: 14 } as const;

/** Headings that name a summary: "Executive summary", "Abstract", "خلاصه", "چکیده", "یافته‌های کلیدی"… */
const SUMMARY = /(summary|abstract|overview|key\s+(findings|points|takeaways)|tl;?dr|خلاصه|چکیده|یافته‌?های\s*(کلیدی|اصلی)|نکات\s*کلیدی)/i;

/** Standard parts of a report: a bare topic is the right title for them. */
const STANDARD = /^(introduction|background|methods?|methodology|results?|findings|discussion|conclusions?|recommendations?|references|sources|appendix|appendices|contents|table\s+of\s+contents|مقدمه|پیشینه|روش(\s*(کار|شناسی|‌شناسی|ها))?|نتایج|یافته‌?ها|بحث|نتیجه‌?گیری|پیشنهاد(ها| ها)?|توصیه‌?ها|منابع|مراجع|پیوست(ها)?|فهرست(\s*مطالب)?)(?![\p{L}\p{N}])/iu;

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function plain(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : ' ';
      }
      return ENT[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const wordCount = (s: string) => (s ? s.split(/\s+/).filter(Boolean).length : 0);
const snip = (s: string) => (s.length > 60 ? s.slice(0, 60) : s);

interface Block { tag: string; text: string; words: number }

/** Headings, paragraphs and list items in order. Tables and source notes (class dd-src) are left out: they are not prose. */
function blocks(html: string): Block[] {
  const out: Block[] = [];
  const re = /<(table|h[1-6]|p|li)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase();
    if (tag === 'table' || /\bdd-src\b/.test(m[2])) continue;
    const text = plain(m[3]);
    if (text) out.push({ tag, text, words: wordCount(text) });
  }
  return out;
}

/** Problems a reader of the report would notice. Nothing is blocked: these are warnings and tips. */
export function checkReport(html: string): ReportIssue[] {
  const out: ReportIssue[] = [];
  const bs = blocks(html);
  const total = bs.filter((b) => !b.tag.startsWith('h')).reduce((a, b) => a + b.words, 0);
  const heads = bs.filter((b) => b.tag.startsWith('h'));
  const add = (kind: ReportIssueKind, level: ReportIssue['level'], snippet = '', n?: number) => out.push({ kind, level, snippet, n });

  if (total >= REPORT_LIMITS.minForHeadings && heads.length < 2) add('noHeadings', 'warn', '', total);

  // summary: present? short enough?
  const si = bs.findIndex((b) => b.tag.startsWith('h') && SUMMARY.test(b.text));
  if (si < 0) {
    if (total >= REPORT_LIMITS.minForSummary) add('noSummary', 'tip', '', total);
  } else {
    let w = 0;
    for (let i = si + 1; i < bs.length && !bs[i].tag.startsWith('h'); i++) w += bs[i].words;
    if (w > REPORT_LIMITS.maxSummary) add('longSummary', 'tip', snip(bs[si].text), w);
  }

  // headings: a topic ("Sales") instead of a finding ("Sales grew 12%")
  for (const h of heads) {
    if (h.tag === 'h1') continue; // the report's own title
    if (SUMMARY.test(h.text) || STANDARD.test(h.text)) continue;
    const a = titleAdvice(h.text);
    if (a === 'label') add('topicHeading', 'tip', snip(h.text), h.words);
    else if (a === 'long') add('longHeading', 'tip', snip(h.text), h.words);
  }

  // very long paragraphs (list items are short by nature and not counted)
  for (const b of bs) {
    if (b.tag !== 'p') continue;
    if (b.words > REPORT_LIMITS.maxParagraphWarn) add('veryLongParagraph', 'warn', snip(b.text), b.words);
    else if (b.words > REPORT_LIMITS.maxParagraph) add('longParagraph', 'tip', snip(b.text), b.words);
  }

  // pictures and charts without a description
  const imgRe = /<img\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRe.exec(html))) {
    const alt = /\balt\s*=\s*"([^"]*)"/i.exec(m[1]) ?? /\balt\s*=\s*'([^']*)'/i.exec(m[1]);
    const a = alt ? plain(alt[1]) : '';
    if (!a) add('noAlt', 'tip');
    else if (looksLikeFileName(a)) add('badAlt', 'tip', snip(a));
  }
  return out;
}
