// A made-up customer survey (deterministic), so the Surveys page can be tried without real responses.
import type { Table } from '../../src/core/types';

export function sampleSurveyTable(lang: 'fa' | 'en', n = 140): Table {
  let seed = 20240607;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const pick = <T,>(a: T[], w?: number[]): T => {
    if (!w) return a[Math.floor(rnd() * a.length)];
    let r = rnd() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < a.length; i++) { r -= w[i]; if (r <= 0) return a[i]; }
    return a[a.length - 1];
  };
  const fa = lang === 'fa';
  const L = (e: string, f: string) => (fa ? f : e);
  const genders = [L('Female', 'زن'), L('Male', 'مرد')];
  const depts = [L('Retail', 'خرده‌فروشی'), L('Online', 'آنلاین'), L('Corporate', 'سازمانی')];
  const chans = [L('Website', 'وب‌سایت'), L('Mobile app', 'اپلیکیشن'), L('Store', 'فروشگاه'), L('Phone', 'تلفن')];
  const good = fa
    ? ['تحویل سریع و بسته‌بندی عالی بود', 'کیفیت محصول فراتر از انتظارم بود', 'پشتیبانی خیلی خوب و مودب بود', 'قیمت مناسب و خدمات خوب']
    : ['Fast delivery and great packaging', 'Product quality was better than expected', 'Support was friendly and very helpful', 'Fair price and good service'];
  const bad = fa
    ? ['پشتیبانی دیر پاسخ می‌دهد', 'تحویل سفارش خیلی طول کشید', 'قیمت نسبت به کیفیت زیاد است', 'بسته‌بندی آسیب دیده بود']
    : ['Support is slow to answer', 'Delivery took far too long', 'Price is too high for the quality', 'The packaging arrived damaged'];
  const mid = fa ? ['تجربهٔ معمولی بود', 'نه خوب نه بد، قابل قبول'] : ['An average experience', 'Neither good nor bad, acceptable'];
  const dlv = [L('Bad', 'بد'), L('Neutral', 'خنثی'), L('Good', 'خوب'), L('Excellent', 'عالی')];
  const agree = [L('Agree', 'موافقم'), L('Neutral', 'خنثی'), L('Disagree', 'مخالفم')];
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, Math.round(v)));
  const rows: Table['rows'] = [];
  for (let i = 1; i <= n; i++) {
    const g = pick(genders, [55, 45]);
    const d = pick(depts, [45, 35, 20]);
    const age = clamp(36 + gauss() * 11, 18, 74);
    const mood = gauss() * 0.9 + (d === depts[1] ? 0.35 : 0) + (g === genders[0] ? 0.15 : 0);
    const sat = clamp(3.5 + mood, 1, 5);
    const support = clamp(3.3 + mood * 0.8 + gauss() * 0.6, 1, 5);
    const quality = clamp(3.6 + mood * 0.9 + gauss() * 0.5, 1, 5);
    const value = clamp(3.2 + mood * 0.6 + gauss() * 0.8, 1, 5);
    const rec = clamp(6.5 + mood * 2.4 + gauss() * 1.2, 0, 10);
    const delivery = dlv[clamp(1.4 + mood * 0.9 + gauss() * 0.6, 0, 3)];
    const notAgain = clamp(6 - sat + gauss() * 0.6, 1, 5); // reverse-worded twin of satisfaction
    const trap = rnd() < 0.07 ? pick(agree.slice(1)) : agree[0]; // a few careless respondents fail the trap
    const k = 1 + Math.floor(rnd() * 3);
    // Fisher–Yates with our own generator: Array.sort with a random comparator gives different results in different engines
    const shuffled = [...chans];
    for (let a = shuffled.length - 1; a > 0; a--) { const b = Math.floor(rnd() * (a + 1)); [shuffled[a], shuffled[b]] = [shuffled[b], shuffled[a]]; }
    const cs = shuffled.slice(0, k).join(';');
    const comment = rnd() < 0.18 ? null : pick(sat >= 4 ? good : sat <= 2 ? bad : mid);
    rows.push([i, g, age, d, sat, support, quality, value, delivery, rec, notAgain, trap, cs, comment]);
  }
  return {
    name: L('customer_survey', 'نظرسنجی_مشتریان'),
    columns: [
      { name: L('Respondent', 'پاسخ‌دهنده'), type: 'integer' }, { name: L('Gender', 'جنسیت'), type: 'text' }, { name: L('Age', 'سن'), type: 'integer' },
      { name: L('Segment', 'بخش مشتری'), type: 'text' }, { name: L('Overall satisfaction', 'رضایت کلی'), type: 'integer' },
      { name: L('Support quality', 'کیفیت پشتیبانی'), type: 'integer' }, { name: L('Product quality', 'کیفیت محصول'), type: 'integer' },
      { name: L('Value for money', 'ارزش خرید'), type: 'integer' }, { name: L('Delivery', 'تحویل سفارش'), type: 'text' },
      { name: L('Likelihood to recommend', 'احتمال پیشنهاد به دیگران'), type: 'integer' }, { name: L('I would not buy again', 'دیگر از اینجا خرید نمی‌کنم'), type: 'integer' },
      { name: L('To show you read this, choose “Agree”', 'برای نشان‌دادن دقت، گزینهٔ «موافقم» را بزنید'), type: 'text' },
      { name: L('Channels used', 'کانال‌های استفاده'), type: 'text' }, { name: L('Comment', 'توضیح'), type: 'text' },
    ],
    rows,
  };
}
