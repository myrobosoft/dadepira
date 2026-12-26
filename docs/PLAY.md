# انتشار در Google Play (وضعیت در دی ۱۴۰۵ / دسامبر ۲۰۲۶)

قبل از هر انتشار، صفحه‌های رسمی گوگل را دوباره ببینید؛ این قواعد تغییر می‌کنند.

| شرط | وضعیت پروژه |
|---|---|
| هدف‌گیری Android 16 (API 36) یا بالاتر | قالب Tauri 2.12 مقدار 37 دارد |
| پشتیبانی از صفحهٔ 16KB (از ۱ فوریه ۲۰۲۷ برای به‌روزرسانی‌ها اجباری) | NDK r28 |
| بستهٔ AAB | با کلید امضای خودتان ساخته می‌شود (`ANDROID-SIGNING.md`) |
| نام بسته (`identifier`) | `app.dadepira` (`src-tauri/tauri.android.conf.json`)؛ بعد از اولین انتشار قابل تغییر نیست |
| سیاست حریم خصوصی (یک نشانی وب) | https://myrobosoft.github.io/dadepira/privacy.html (بعد از merge روی `main`) |
| فرم Data safety | باید پر شود؛ امکانات آنلاین (هوش مصنوعی و...) را دقیق اعلام کنید |
| حساب شخصی تازه | آزمایش بسته با حداقل ۱۲ آزمایشگر به مدت ۱۴ روز پیوسته |
| متن و تصویرهای فروشگاه | `play/LISTING.md` (عکس‌های صفحه مانده) |
| رده‌بندی سنی | پرسشنامه در Play Console |
| کشور و حساب توسعه‌دهنده | فهرست کشورهای پشتیبانی‌شده را ببینید؛ ایران در آن نیست |

منابع:
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://developer.android.com/guide/practices/page-sizes
- https://support.google.com/googleplay/android-developer/answer/14151465
- https://support.google.com/googleplay/android-developer/answer/10787469
- https://support.google.com/googleplay/android-developer/answer/9306917
