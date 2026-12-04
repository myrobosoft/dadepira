# افزونه‌ها: پیکربندی ویرایشگر و ساخت «برگهٔ کاری» اختصاصی

افزونه‌ها (فایل `.js` با `WordPlugin({...})`) علاوه بر افزودن دکمه، می‌توانند پیکربندی ویرایشگر را تغییر دهند و چهارچوب کاری خودشان را بسازند. همهٔ تغییرهای یک افزونه «لایه‌ای» است: با غیرفعال‌کردن یا حذف افزونه خودکار برمی‌گردد و پیکربندی برنامهٔ میزبان دست‌نخورده می‌ماند.

## ۱. تغییر پیکربندی از داخل افزونه
```js
WordPlugin({ id: 'my.cfg', name: 'تنظیمات من', setup(api) {
  api.config.set({                       // همان ساختار WordConfig (docs/config-fa.md)
    ui: { statusBar: false, hideGroups: ['Mailings'] },
    theme: { vars: { '--ac': '#7a2e2e' } },
    strings: { 'خانه': 'شروع' },
    shortcuts: { 'Ctrl+Alt+K': app => app.editor.insertText('سلام') },
    hooks: { onSave: async app => { await fetch('/save', { method: 'POST', body: app.getHtml() }); return true; } },
  });
  api.addTab({ id: 'my', label: 'ابزار من', groups: [{ label: 'عملیات', buttons: [{ label: 'سلام', icon: '👋', big: true, run: app => app.editor.insertText('سلام') }] }] });
}});
```
- `api.config.get()` پیکربندی مؤثر فعلی، `api.config.set(patch)` ادغام در لایهٔ همین افزونه، `api.config.reset()` برگرداندن.
- قاعدهٔ ادغام: بخش‌ها ادغام می‌شوند؛ فهرست‌های `tabs`، `groups`، `hideTabs`، `hideGroups`، `hideButtons`، `hideFileItems` به هم الحاق می‌شوند؛ `onlyTabs` و رشته‌ها جایگزین می‌شوند. اولویت: پیکربندی میزبان ← لایهٔ افزونه‌ها ← برگهٔ کاریِ فعال.
- `api.app` (شیء WordApp: `getHtml setHtml setConfig inspect on …`) در `setup` هنوز آماده نیست؛ در `run` دکمه‌ها یا رویدادها استفاده کنید.

## ۲. برگهٔ کاری (چهارچوب کاری)
برگهٔ کاری = بستهٔ آمادهٔ «پیکربندی + قالب سند + پنل کناری + قلاب‌های ورود/خروج». کاربر از تب **نما ← محیط کار** انتخابش می‌کند؛ با برگشتن به «پیش‌فرض» همه‌چیز دقیقاً به حالت اول برمی‌گردد. انتخابگر فقط وقتی دیده می‌شود که دست‌کم یک برگه ثبت شده باشد.
```js
api.workspace.register({
  id: 'letter', label: 'نامهٔ اداری', labelEn: 'Official letter', icon: '✉',
  config: { /* هر چیزی از WordConfig: تب‌ها، تم، پنهان‌سازی، میان‌بُر … */ },
  template: { html: '<h2>موضوع: </h2><p></p>', page: { fontSize: 12 }, when: 'empty' },  // 'empty' | 'ask' | 'always'
  panel(box, app) { box.textContent = 'پنل اختصاصی'; return () => {/* پاک‌سازی */}; },
  onEnter(app) {}, onLeave(app) {},
});
api.workspace.use('letter');   // فعال‌سازی برنامه‌نویسی؛ use(null) = پیش‌فرض
```
نمونهٔ کامل: `tools/word/examples/workspace-plugin.js` (برای امتحان از تب «افزونه‌ها» نصبش کنید).

## ۳. برگهٔ کاری از سمت برنامهٔ میزبان
```js
const app = Wd.create(el, { config: { workspaces: [{ id: 'report', label: 'گزارش', config: {…}, template: {…} }], workspace: 'report' } });
app.workspaces();  app.useWorkspace('report');  app.registerWorkspace({...});  app.workspace();
app.on('workspace', id => {});
```
انتخاب کاربر در `localStorage` (کلید `‎<storagePrefix>wd_ws`) می‌ماند، مگر آنکه `config.workspace` داده شده باشد. `ui.workspacePicker:false` انتخابگر را پنهان می‌کند.

## ۴. مرور سریع API افزونه
`ed، lang، L، addGroup، addButton، addTab، modal، toast، on، storage، calc، mathHtml، config{get,set,reset}، workspace{register,use,current}، app`

امنیت: افزونه‌ها با دسترسی کامل به صفحه اجرا می‌شوند؛ فقط افزونهٔ مورد اعتماد نصب کنید.
