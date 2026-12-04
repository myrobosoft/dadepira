# ماکرو با jslight (جاوااسکریپت سبک و امن)

از تب **نما ← ماکرو ← ماکروها…** ماکرو بنویسید، ذخیره کنید، میان‌بُر بدهید و اجرا کنید. ماکرو با **jslight** اجرا می‌شود: مفسر جاوااسکریپتِ داخلی ما؛ کد هرگز با `eval`/`Function` اجرا نمی‌شود و هیچ دسترسی به صفحه، شبکه، فایل و حافظهٔ مرورگر (جز `store` خودش) ندارد.

## زبان
`var/let/const`، تابع و arrow، `if/for/for-of/for-in/while/do/switch/try-catch-finally/throw`، قالب‌های `` `${x}` ``، آرایه/شیء/spread/destructuring، `?.` `??` `**`، regex (با بررسی ReDoS)، `Math JSON Object Array Number String Date Map Set Error`، `console.log`.
**نیست:** `class`، `async/await`، `import`، `eval`، `with`، getter/setter، `new` برای تابع‌های خودتان، دسترسی به `constructor/__proto__/prototype`.

## جعبهٔ ابزار ماکرو
| شیء | توابع |
|---|---|
| `doc` | `getText getHtml setHtml selectedText insertText insertHtml find replaceAll wordCount stats pageCount currentPage gotoPage paragraphs replaceParagraphs(fn) cmd bold italic underline heading(n) style(name) align color highlight fontSize list insertTable(r,c) pageBreak setPage getPage undo redo selectAll today` |
| `ui` | `toast alert confirm ask(سؤال, پیش‌فرض)` |
| `store` | `get set remove keys` — حافظهٔ دائمی اختصاصی هر ماکرو (≤ ۱۰۰ کیلوبایت) |
| `args` | ورودی هنگام فراخوانی برنامه‌ای |

`doc.cmd` فقط دستورهای فهرست‌سفید (bold، italic، تراز، فهرست، رنگ …) را می‌پذیرد؛ `insertHTML` عمداً بسته است. HTML ورودی `insertHtml/setHtml` از پاک‌ساز ویرایشگر می‌گذرد (اسکریپت و `on…` حذف می‌شود).

## نمونه
```js
const n = doc.replaceParagraphs(t => t.replace(/\s{2,}/g, ' ').trim());
ui.toast(n + ' بند اصلاح شد');
```
```js
const name = store.get('name') ?? ui.ask('نام شما؟', '');
if (name) { store.set('name', name); doc.insertHtml(`<p>با احترام<br><b>${name}</b><br>${doc.today()}</p>`); }
```

## محدودیت‌های ایمنی
سقف گام (۳ میلیون)، زمان (۳ ثانیه)، عمق فراخوانی، اندازهٔ رشته/آرایه، و ۲۰ پنجرهٔ گفتگو در هر اجرا. خطاهای ایمنی/سقف را `try/catch` ماکرو نمی‌گیرد. در بدترین حالت (حلقهٔ بی‌پایان) ماکرو تا سقف زمان صفحه را مشغول می‌کند و بعد متوقف می‌شود.

## برای برنامه‌های میزبان
```js
Wd.create(el, { config: { macros: [{ id:'fix', name:'پاک‌سازی', code:'…', shortcut:'Ctrl+Alt+1' }], macroLimits: { timeoutMs: 1500 }, features: { macros: false /* خاموش */ } } });
app.macros();  app.runMacro('fix' | 'کد…', args);  app.saveMacro({...});  app.removeMacro(id);  app.checkMacro(code);  app.on('macro', run => {});
```
ماکروهای میزبان فقط‌خواندنی (🔒) هستند. ماکروهای کاربر در `localStorage` (کلید `<storagePrefix>wd_macros`) می‌مانند؛ «خروجی/ورودی JSON» برای جابه‌جایی. موتور بدون وابستگی در `src/word/jslight.ts` است و در Node هم اجرا می‌شود (`runJsLight(code, { globals })`).

## محدودیت‌های صادقانه
ضبط خودکار کارهای کاربر (Record) نیست؛ ماکرو یک تراکنش واگرد واحد نیست (هر دستور جدا ثبت می‌شود)؛ `replaceParagraphs` قالب درون‌بندی همان بند را از بین می‌برد؛ حلقهٔ بی‌پایان تا سقف زمان رابط را مسدود می‌کند (jslight در thread جدا اجرا نمی‌شود).
