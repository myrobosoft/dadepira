// Ready-made engineering decision problems (bilingual). Numbers are illustrative: replace them with your own data.
import { blankDecision, normalizeDecision, type DecisionDef } from './decision';

export interface DecisionTemplate { id: string; area: 'select' | 'supplier' | 'site' | 'priority'; title: [string, string]; blurb: [string, string]; build: (lang: 'en' | 'fa') => DecisionDef }

type C = [en: string, fa: string, dir: 'benefit' | 'cost', unit?: string];
const make = (lang: 'en' | 'fa', name: [string, string], note: [string, string], alts: [string, string][], crit: C[], X: number[][], weights: number[], methods: DecisionDef['methods'] = ['saw', 'topsis', 'vikor', 'promethee']): DecisionDef => {
  const i = lang === 'fa' ? 1 : 0;
  const d = blankDecision(name[i]);
  d.note = note[i];
  d.alts = alts.map((a) => a[i]);
  d.crit = crit.map((c) => ({ name: c[i], dir: c[2], ...(c[3] ? { unit: c[3] } : {}) }));
  d.X = X;
  d.weighting = { ...d.weighting, method: 'manual', manual: weights };
  d.methods = methods;
  d.primary = 'topsis';
  return normalizeDecision(d);
};

export const DECISION_TEMPLATES: DecisionTemplate[] = [
  {
    id: 'material', area: 'select', title: ['Material selection (structural part)', 'انتخاب مواد (قطعهٔ سازه‌ای)'], blurb: ['Strength, density, cost, corrosion and machinability of candidate alloys.', 'استحکام، چگالی، قیمت، مقاومت به خوردگی و ماشین‌کاری آلیاژهای کاندید.'],
    build: (l) => make(l, ['Material selection', 'انتخاب مواد'], ['Illustrative values; replace with data sheets of your candidates.', 'اعداد نمونه‌اند؛ با دیتاشیت کاندیدهای خود جایگزین کنید.'],
      [['Steel S355', 'فولاد S355'], ['Aluminium 6061-T6', 'آلومینیوم ۶۰۶۱-T6'], ['Titanium Ti-6Al-4V', 'تیتانیوم Ti-6Al-4V'], ['Stainless 316L', 'استنلس ۳۱۶L'], ['GFRP composite', 'کامپوزیت GFRP']],
      [['Yield strength', 'تنش تسلیم', 'benefit', 'MPa'], ['Density', 'چگالی', 'cost', 'kg/m³'], ['Cost', 'قیمت', 'cost', '$/kg'], ['Corrosion resistance (1–9)', 'مقاومت به خوردگی (۱–۹)', 'benefit'], ['Machinability (1–9)', 'ماشین‌کاری (۱–۹)', 'benefit']],
      [[355, 7850, 1.1, 3, 7], [275, 2700, 3.2, 6, 9], [880, 4430, 38, 9, 3], [290, 8000, 6, 8, 5], [250, 1900, 7, 9, 4]], [0.3, 0.2, 0.2, 0.15, 0.15], ['saw', 'topsis', 'vikor', 'promethee', 'electre']),
  },
  {
    id: 'equipment', area: 'select', title: ['Equipment selection (pump / compressor / generator)', 'انتخاب تجهیز (پمپ / کمپرسور / ژنراتور)'], blurb: ['Capital cost, running cost, efficiency, reliability, delivery and service.', 'هزینهٔ خرید، هزینهٔ بهره‌برداری، بازده، قابلیت اطمینان، زمان تحویل و خدمات پس از فروش.'],
    build: (l) => make(l, ['Equipment selection', 'انتخاب تجهیز'], ['Illustrative offers; replace with the quotations you received.', 'پیشنهادهای نمونه؛ با پیشنهادهای واقعی خود جایگزین کنید.'],
      [['Model A', 'مدل A'], ['Model B', 'مدل B'], ['Model C', 'مدل C'], ['Model D', 'مدل D']],
      [['Purchase price', 'قیمت خرید', 'cost', 'k$'], ['Annual energy cost', 'هزینهٔ انرژی سالانه', 'cost', 'k$'], ['Efficiency', 'بازده', 'benefit', '%'], ['MTBF', 'میانگین زمان بین خرابی', 'benefit', 'h'], ['Delivery time', 'زمان تحویل', 'cost', 'weeks'], ['Service quality (1–9)', 'کیفیت خدمات (۱–۹)', 'benefit']],
      [[120, 18, 82, 18000, 12, 7], [95, 24, 76, 14000, 6, 5], [150, 15, 88, 22000, 20, 8], [110, 20, 80, 16000, 10, 6]], [0.2, 0.2, 0.2, 0.15, 0.1, 0.15]),
  },
  {
    id: 'part', area: 'select', title: ['Design / part option selection', 'انتخاب گزینهٔ طراحی / قطعه'], blurb: ['Mass, cost, safety factor, manufacturability and maintainability of design concepts.', 'جرم، هزینه، ضریب اطمینان، قابلیت ساخت و نگهداری مفاهیم طراحی.'],
    build: (l) => make(l, ['Design concept selection', 'انتخاب مفهوم طراحی'], ['Score concepts on a 1–9 scale where no measurement exists.', 'برای معیارهایی که اندازه‌گیری ندارند امتیاز ۱ تا ۹ بدهید.'],
      [['Concept 1 – welded', 'مفهوم ۱ – جوشی'], ['Concept 2 – bolted', 'مفهوم ۲ – پیچ‌ومهره‌ای'], ['Concept 3 – cast', 'مفهوم ۳ – ریخته‌گری'], ['Concept 4 – 3D printed', 'مفهوم ۴ – چاپ سه‌بعدی']],
      [['Mass', 'جرم', 'cost', 'kg'], ['Unit cost', 'هزینهٔ واحد', 'cost', '$'], ['Safety factor', 'ضریب اطمینان', 'benefit'], ['Manufacturability (1–9)', 'قابلیت ساخت (۱–۹)', 'benefit'], ['Maintainability (1–9)', 'قابلیت نگهداری (۱–۹)', 'benefit']],
      [[14, 210, 2.1, 7, 4], [16, 240, 1.9, 8, 9], [13, 150, 1.8, 6, 5], [9, 480, 2.4, 5, 3]], [0.2, 0.25, 0.25, 0.15, 0.15]),
  },
  {
    id: 'contractor', area: 'supplier', title: ['Contractor selection', 'انتخاب پیمانکار'], blurb: ['Bid price, duration, experience, financial strength, safety record.', 'قیمت پیشنهادی، مدت، تجربه، توان مالی و سوابق ایمنی.'],
    build: (l) => make(l, ['Contractor selection', 'انتخاب پیمانکار'], ['Illustrative bids; use the weights of your tender rules.', 'پیشنهادهای نمونه؛ وزن‌ها را مطابق قوانین مناقصهٔ خود بگذارید.'],
      [['Contractor 1', 'پیمانکار ۱'], ['Contractor 2', 'پیمانکار ۲'], ['Contractor 3', 'پیمانکار ۳'], ['Contractor 4', 'پیمانکار ۴'], ['Contractor 5', 'پیمانکار ۵']],
      [['Bid price', 'قیمت پیشنهادی', 'cost', 'M$'], ['Duration', 'مدت اجرا', 'cost', 'months'], ['Similar projects', 'پروژه‌های مشابه', 'benefit', 'count'], ['Financial strength (1–9)', 'توان مالی (۱–۹)', 'benefit'], ['Safety record (1–9)', 'سوابق ایمنی (۱–۹)', 'benefit']],
      [[4.8, 14, 6, 7, 8], [4.2, 16, 3, 5, 6], [5.3, 12, 9, 8, 9], [4.5, 15, 5, 6, 5], [4.9, 13, 7, 7, 7]], [0.3, 0.15, 0.2, 0.15, 0.2], ['saw', 'topsis', 'vikor', 'promethee', 'electre']),
  },
  {
    id: 'supplier', area: 'supplier', title: ['Supplier selection', 'انتخاب تأمین‌کننده'], blurb: ['Price, quality (defect rate), delivery, flexibility and risk.', 'قیمت، کیفیت (نرخ نقص)، تحویل، انعطاف و ریسک.'],
    build: (l) => make(l, ['Supplier selection', 'انتخاب تأمین‌کننده'], ['Illustrative data.', 'داده‌های نمونه.'],
      [['Supplier A', 'تأمین‌کننده A'], ['Supplier B', 'تأمین‌کننده B'], ['Supplier C', 'تأمین‌کننده C'], ['Supplier D', 'تأمین‌کننده D']],
      [['Unit price', 'قیمت واحد', 'cost', '$'], ['Defect rate', 'نرخ نقص', 'cost', 'ppm'], ['On-time delivery', 'تحویل به‌موقع', 'benefit', '%'], ['Lead time', 'زمان تأمین', 'cost', 'days'], ['Supply risk (1–9)', 'ریسک تأمین (۱–۹)', 'cost']],
      [[12.5, 800, 94, 21, 4], [11.2, 1500, 88, 30, 6], [13.8, 300, 98, 14, 3], [12, 1000, 91, 25, 5]], [0.25, 0.25, 0.2, 0.15, 0.15]),
  },
  {
    id: 'site', area: 'site', title: ['Site selection (plant / facility)', 'مکان‌یابی (کارخانه / تأسیسات)'], blurb: ['Land cost, distance to market and raw material, utilities, hazard exposure.', 'قیمت زمین، فاصله تا بازار و مواد اولیه، تأسیسات زیربنایی و خطرپذیری.'],
    build: (l) => make(l, ['Site selection', 'مکان‌یابی'], ['Illustrative values.', 'مقادیر نمونه.'],
      [['Site 1', 'مکان ۱'], ['Site 2', 'مکان ۲'], ['Site 3', 'مکان ۳'], ['Site 4', 'مکان ۴'], ['Site 5', 'مکان ۵']],
      [['Land cost', 'قیمت زمین', 'cost', '$/m²'], ['Distance to market', 'فاصله تا بازار', 'cost', 'km'], ['Distance to raw material', 'فاصله تا مواد اولیه', 'cost', 'km'], ['Utilities (1–9)', 'تأسیسات زیربنایی (۱–۹)', 'benefit'], ['Natural hazard (1–9)', 'خطر طبیعی (۱–۹)', 'cost'], ['Skilled labour (1–9)', 'نیروی ماهر (۱–۹)', 'benefit']],
      [[120, 80, 40, 7, 4, 6], [80, 150, 20, 5, 3, 4], [200, 30, 90, 9, 6, 8], [95, 110, 60, 6, 2, 5], [150, 60, 50, 8, 5, 7]], [0.2, 0.15, 0.15, 0.2, 0.15, 0.15]),
  },
  {
    id: 'route', area: 'site', title: ['Route / alignment selection', 'انتخاب مسیر'], blurb: ['Length, construction cost, environmental impact, travel time, safety.', 'طول، هزینهٔ ساخت، اثر زیست‌محیطی، زمان سفر و ایمنی.'],
    build: (l) => make(l, ['Route selection', 'انتخاب مسیر'], ['Illustrative values.', 'مقادیر نمونه.'],
      [['Route A', 'مسیر A'], ['Route B', 'مسیر B'], ['Route C', 'مسیر C'], ['Route D', 'مسیر D']],
      [['Length', 'طول', 'cost', 'km'], ['Construction cost', 'هزینهٔ ساخت', 'cost', 'M$'], ['Environmental impact (1–9)', 'اثر زیست‌محیطی (۱–۹)', 'cost'], ['Travel time', 'زمان سفر', 'cost', 'min'], ['Safety (1–9)', 'ایمنی (۱–۹)', 'benefit']],
      [[42, 180, 6, 38, 7], [38, 240, 8, 31, 8], [51, 130, 4, 47, 6], [45, 160, 5, 41, 7]], [0.15, 0.3, 0.2, 0.15, 0.2]),
  },
  {
    id: 'project', area: 'priority', title: ['Project prioritisation', 'اولویت‌بندی پروژه‌ها'], blurb: ['Cost, benefit, strategic fit, risk and time to results.', 'هزینه، منفعت، همخوانی راهبردی، ریسک و زمان دستیابی به نتیجه.'],
    build: (l) => make(l, ['Project prioritisation', 'اولویت‌بندی پروژه‌ها'], ['Rank candidate projects under a limited budget.', 'رتبه‌بندی پروژه‌های کاندید با بودجهٔ محدود.'],
      [['Project 1', 'پروژه ۱'], ['Project 2', 'پروژه ۲'], ['Project 3', 'پروژه ۳'], ['Project 4', 'پروژه ۴'], ['Project 5', 'پروژه ۵'], ['Project 6', 'پروژه ۶']],
      [['Cost', 'هزینه', 'cost', 'k$'], ['Expected benefit (NPV)', 'منفعت مورد انتظار (NPV)', 'benefit', 'k$'], ['Strategic fit (1–9)', 'همخوانی راهبردی (۱–۹)', 'benefit'], ['Risk (1–9)', 'ریسک (۱–۹)', 'cost'], ['Time to result', 'زمان تا نتیجه', 'cost', 'months']],
      [[300, 900, 8, 5, 12], [150, 400, 6, 3, 6], [500, 1500, 9, 7, 18], [80, 150, 4, 2, 4], [220, 700, 7, 4, 10], [400, 800, 5, 6, 14]], [0.2, 0.3, 0.2, 0.15, 0.15]),
  },
  {
    id: 'risk', area: 'priority', title: ['Risk prioritisation (severity · occurrence · detection)', 'اولویت‌بندی ریسک (شدت · وقوع · کشف)'], blurb: ['An FMEA alternative: weights and ranks failure modes without multiplying ordinal scores.', 'جایگزینی برای FMEA: بدون ضرب کردن امتیازهای ترتیبی، حالت‌های خرابی را وزن‌دهی و رتبه‌بندی می‌کند.'],
    build: (l) => {
      const d = make(l, ['Risk prioritisation', 'اولویت‌بندی ریسک'], ['All criteria are “higher = worse”; the highest score is the most urgent risk. Detection: 9 = hard to detect.', 'همهٔ معیارها «بیشتر = بدتر» هستند؛ بالاترین امتیاز فوری‌ترین ریسک است. کشف: ۹ = کشف دشوار.'],
        [['Seal leakage', 'نشتی آب‌بند'], ['Bearing seizure', 'قفل‌شدن یاتاقان'], ['Sensor drift', 'رانش حسگر'], ['Cable fire', 'آتش‌سوزی کابل'], ['Software fault', 'خطای نرم‌افزار']],
        [['Severity', 'شدت', 'benefit'], ['Occurrence', 'وقوع', 'benefit'], ['Detection difficulty', 'دشواری کشف', 'benefit'], ['Repair cost', 'هزینهٔ تعمیر', 'benefit', 'k$']],
        [[6, 7, 3, 4], [8, 4, 5, 25], [4, 6, 8, 2], [10, 2, 6, 60], [5, 5, 7, 8]], [0.4, 0.25, 0.2, 0.15], ['saw', 'topsis', 'promethee']);
      return d;
    },
  },
  {
    id: 'maintenance', area: 'priority', title: ['Maintenance prioritisation (assets)', 'اولویت‌بندی نگهداری (دارایی‌ها)'], blurb: ['Criticality, condition, failure rate, downtime cost and safety impact.', 'بحرانی بودن، وضعیت، نرخ خرابی، هزینهٔ توقف و اثر ایمنی.'],
    build: (l) => make(l, ['Maintenance prioritisation', 'اولویت‌بندی نگهداری'], ['Higher score = needs attention first.', 'امتیاز بالاتر = زودتر نیاز به توجه دارد.'],
      [['Pump P-101', 'پمپ P-101'], ['Compressor K-201', 'کمپرسور K-201'], ['Boiler B-301', 'دیگ بخار B-301'], ['Conveyor C-401', 'نقاله C-401'], ['Transformer T-501', 'ترانسفورماتور T-501']],
      [['Criticality (1–9)', 'بحرانی بودن (۱–۹)', 'benefit'], ['Condition (1 good – 9 poor)', 'وضعیت (۱ خوب – ۹ بد)', 'benefit'], ['Failures per year', 'خرابی در سال', 'benefit'], ['Downtime cost', 'هزینهٔ توقف', 'benefit', 'k$/day'], ['Safety impact (1–9)', 'اثر ایمنی (۱–۹)', 'benefit']],
      [[8, 6, 3, 12, 6], [9, 4, 1, 30, 7], [9, 7, 2, 40, 9], [5, 8, 6, 5, 3], [10, 3, 0.5, 80, 8]], [0.25, 0.2, 0.15, 0.2, 0.2], ['saw', 'topsis', 'promethee']),
  },
];

export const templateById = (id: string) => DECISION_TEMPLATES.find((t) => t.id === id);
