import type { Lang, Relation, Table } from '../../src/core/types';

/** Small deterministic PRNG so the sample data is identical on every load. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEXT = {
  en: {
    names: [
      'Olivia Reed', 'Liam Carter', 'Emma Brooks', 'Noah Bennett', 'Ava Collins', 'Elijah Hayes',
      'Sophia Foster', 'Lucas Morgan', 'Mia Sullivan', 'Mason Rivera', 'Amelia Ward', 'Ethan Price',
      'Harper Cole', 'James Dunn', 'Ella Fisher', 'Logan Hart', 'Grace Bell', 'Owen Pierce',
      'Chloe Stone', 'Henry Grant', 'Zoe Lane', 'Jack Wells', 'Lily Shaw', 'Leo Marsh', 'Nora Hale',
    ],
    cities: ['London', 'Berlin', 'Toronto', 'Sydney', 'Amsterdam', 'Dubai'],
    segments: ['Retail', 'Business', 'Premium'],
    categories: ['Electronics', 'Home', 'Office', 'Sports'],
    products: [
      ['Wireless Headphones', 0], ['Smart Speaker', 0], ['Mechanical Keyboard', 0], ['Desk Lamp', 1],
      ['Coffee Maker', 1], ['Air Purifier', 1], ['Standing Desk', 2], ['Notebook Set', 2],
      ['Ergonomic Chair', 2], ['Yoga Mat', 3], ['Running Shoes', 3], ['Water Bottle', 3],
    ] as [string, number][],
    tables: { customers: 'customers', products: 'products', orders: 'orders' },
    cols: {
      id: 'id', name: 'name', city: 'city', segment: 'segment', signup: 'signup_date',
      category: 'category', price: 'price', customer_id: 'customer_id', product_id: 'product_id',
      quantity: 'quantity', order_date: 'order_date', status: 'status', paid: 'paid',
    },
    statuses: ['Delivered', 'Shipped', 'Processing', 'Cancelled'],
  },
  fa: {
    names: [
      'علی رضایی', 'سارا احمدی', 'محمد کریمی', 'مریم حسینی', 'رضا موسوی', 'نرگس صادقی',
      'امیر جعفری', 'الهام رحیمی', 'حسین نوری', 'فاطمه کاظمی', 'مهدی اکبری', 'زهرا محمدی',
      'پویا عباسی', 'یاسمن قاسمی', 'سینا برزگر', 'آزاده مرادی', 'کیان فرهادی', 'نیلوفر امیری',
      'بهزاد سلیمی', 'شیرین طاهری', 'آرش همتی', 'ملیکا رستمی', 'دانیال شریفی', 'هانیه یوسفی', 'سعید توکلی',
    ],
    cities: ['تهران', 'اصفهان', 'شیراز', 'مشهد', 'تبریز', 'یزد'],
    segments: ['خرد', 'سازمانی', 'ویژه'],
    categories: ['لوازم دیجیتال', 'خانه', 'اداری', 'ورزشی'],
    products: [
      ['هدفون بی‌سیم', 0], ['اسپیکر هوشمند', 0], ['کیبورد مکانیکی', 0], ['چراغ مطالعه', 1],
      ['قهوه‌ساز', 1], ['تصفیه هوا', 1], ['میز ایستاده', 2], ['دفترچه یادداشت', 2],
      ['صندلی ارگونومیک', 2], ['تشک یوگا', 3], ['کفش دویدن', 3], ['قمقمه', 3],
    ] as [string, number][],
    tables: { customers: 'مشتریان', products: 'محصولات', orders: 'سفارش‌ها' },
    cols: {
      id: 'شناسه', name: 'نام', city: 'شهر', segment: 'گروه', signup: 'تاریخ_عضویت',
      category: 'دسته', price: 'قیمت', customer_id: 'شناسه_مشتری', product_id: 'شناسه_محصول',
      quantity: 'تعداد', order_date: 'تاریخ_سفارش', status: 'وضعیت', paid: 'پرداخت_شده',
    },
    statuses: ['تحویل شد', 'ارسال شد', 'در حال پردازش', 'لغو شد'],
  },
};

const pad = (n: number) => String(n).padStart(2, '0');

/** Customers, products and orders with realistic foreign keys, in the UI language. */
export function buildSampleData(lang: Lang): { tables: Table[]; relations: Relation[] } {
  const L = TEXT[lang];
  const rnd = mulberry32(20261024);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const date = (y: number, m0: number, span: number) => {
    const d = new Date(Date.UTC(y, m0, 1 + Math.floor(rnd() * span)));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  };

  const customers: Table = {
    name: L.tables.customers,
    columns: [
      { name: L.cols.id, type: 'integer' },
      { name: L.cols.name, type: 'text' },
      { name: L.cols.city, type: 'text' },
      { name: L.cols.segment, type: 'text' },
      { name: L.cols.signup, type: 'date' },
    ],
    rows: L.names.map((n, i) => [i + 1, n, pick(L.cities), pick(L.segments), date(2024, 0, 700)]),
  };

  const products: Table = {
    name: L.tables.products,
    columns: [
      { name: L.cols.id, type: 'integer' },
      { name: L.cols.name, type: 'text' },
      { name: L.cols.category, type: 'text' },
      { name: L.cols.price, type: 'real' },
    ],
    rows: L.products.map(([n, c], i) => [
      i + 1,
      n,
      L.categories[c],
      Math.round((15 + rnd() * 285) * 100) / 100,
    ]),
  };

  const orders: Table = {
    name: L.tables.orders,
    columns: [
      { name: L.cols.id, type: 'integer' },
      { name: L.cols.customer_id, type: 'integer' },
      { name: L.cols.product_id, type: 'integer' },
      { name: L.cols.quantity, type: 'integer' },
      { name: L.cols.order_date, type: 'date' },
      { name: L.cols.status, type: 'text' },
      { name: L.cols.paid, type: 'boolean' },
    ],
    rows: Array.from({ length: 400 }, (_, i) => {
      const status = pick(L.statuses);
      return [
        i + 1,
        1 + Math.floor(rnd() * customers.rows.length),
        1 + Math.floor(rnd() * products.rows.length),
        1 + Math.floor(rnd() * 5),
        date(2025, 0, 600),
        status,
        status === L.statuses[3] ? 0 : rnd() < 0.9 ? 1 : 0,
      ];
    }),
  };

  const relations: Relation[] = [
    { id: 'rel_sample_1', fromTable: orders.name, fromColumn: L.cols.customer_id, toTable: customers.name, toColumn: L.cols.id },
    { id: 'rel_sample_2', fromTable: orders.name, fromColumn: L.cols.product_id, toTable: products.name, toColumn: L.cols.id },
  ];
  return { tables: [customers, products, orders], relations };
}
