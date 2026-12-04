# پیکربندی ویرایشگر برای برنامه‌های میزبان

بدون `config` همه‌چیز همان پیش‌فرض است. هر بخش اختیاری است و فقط همان را عوض می‌کند.

```html
<script src="wd.js"></script>
<script>
const app = Wd.create(document.getElementById('app'), {
  html: '<p>سلام</p>',
  config: {
    theme: { name: 'brand', lock: true, vars: { '--ac': '#0a7d5a' },
             custom: { brand: { label: 'برند ما', vars: { '--ac2': '#06553d' } } },
             radius: '8px', fontFamily: 'Vazirmatn', css: '.wd-app .wd-title{letter-spacing:1px}' },
    ui: { onlyTabs: ['home','insert','layout'], hideGroups: ['Clipboard','کلیپ‌بورد'], hideButtons: ['Underline','زیرخط'],
          statusBar: false, modeSwitch: false, langSwitch: false, titleText: 'سامانهٔ من', hideFileItems: ['versions'] },
    strings: { 'خانه': 'شروع' },
    fonts: ['Vazirmatn','Tahoma'], sizes: [10,12,14,18],
    page: { fontSize: 11 },
    tabs: [{ id:'my', label:'ابزار من', groups:[{ label:'عملیات', buttons:[{ id:'hi', label:'سلام', icon:'👋', big:true, run: a => a.editor.insertText('سلام') }] }] }],
    shortcuts: { 'Ctrl+Alt+K': a => { /* ... */ } },
    hooks: { onReady: a => {}, onSave: async a => { await fetch('/save',{method:'POST',body:a.getHtml()}); return true; },
             uploadImage: async f => (await upload(f)).url, onBeforeOpen: f => f.size < 5e6 }
  }
});
app.on('change', () => {});   // رویدادها: change selection pages lang theme ready
</script>
```

## بخش‌ها
- **theme**: `name` (blue green purple orange teal gray dark یا نام تم اختصاصی)، `vars` (متغیرهای `--ac --ac2 --ac3 --act --acl --acl2 --acb --rb --pn --cv --hv --tx --tx2 --bg --bd --bd2`)، `custom`، `css`، `fontFamily`، `fontSize`، `radius`، `lock` (انتخاب کاربر ذخیره نشود).
- **ui**: `topBar quickAccess modeSwitch langSwitch tabs ribbon('full'|'collapsed'|'hidden') fileTab statusBar ruler themePicker miniToolbar contextMenu`، `onlyTabs`، `hideTabs`، `hideGroups`، `hideButtons`، `hideFileItems`، `startTab`، `titleText`، `height`.
  نام تب‌ها: home insert layout references mail view review plugins. برای پنهان‌کردن گروه/دکمه، متن همان‌طور که در رابط دیده می‌شود (بدون `(Ctrl+X)`) را بدهید؛ برای اطمینان هر دو زبان را بنویسید؛ «tab:متن» فقط برای همان تب. فهرست دقیق را `app.inspect()` می‌دهد.
- **features**: `plugins builder autosave` (false = غیرفعال).
- **strings**: جایگزینی هر متن رابط با متن اصلی‌اش (فارسی یا انگلیسی).
- **fonts / sizes / page**: فهرست فونت و اندازه در ریبون و پیش‌فرض‌های صفحه (`o.page` اولویت دارد).
- **tabs / groups**: تب و گروه دکمهٔ سفارشی؛ `run(app)` شیء app را می‌گیرد.
- **shortcuts**، **hooks** (`onReady onSelection onPages onSave onBeforeOpen uploadImage onTheme`)، **readOnly**، **storagePrefix**.

## API نمونه‌ی app
`getHtml setHtml getText setReadOnly isReadOnly getConfig setConfig(جزئی) setTheme theme addTab addGroup addButton remove(id) on off inspect toDocx editor openFile setTitle setLang destroy`

نکته: با `uploadImage` تصویر به‌جای base64 با نشانی در سند می‌آید؛ برای خروجی Word باید نشانی از همان مبدأ قابل‌خواندن باشد (CORS).
