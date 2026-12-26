# کلید امضای ثابت برای APK اندروید

اندروید فقط وقتی نسخهٔ جدید را روی نسخهٔ قبلی نصب می‌کند که هر دو با **یک کلید** امضا شده باشند.
اگر کلیدی تنظیم نشده باشد، هر بار کلید تازه ساخته می‌شود و کاربر باید برنامهٔ قبلی را حذف کند (داده‌هایش هم پاک می‌شود).
این کار را **فقط یک بار** انجام دهید.

## ۱. ساخت کلید (روی کامپیوتر خودتان)

```bash
sudo apt install default-jdk-headless     # اگر دستور keytool را ندارید
mkdir -p ~/dadepira-key && cd ~/dadepira-key      # بیرون از پوشهٔ مخزن
keytool -genkeypair -v -keystore dadepira.jks -storetype PKCS12 -alias dadepira \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=DadePira"
```

`keytool` یک گذرواژه می‌پرسد. گذرواژه‌ای بلند بگذارید و جایی امن یادداشت کنید.

## ۲. دادن کلید به گیت‌هاب

```bash
base64 -w0 dadepira.jks > dadepira.jks.b64
```

در مخزن: **Settings ▸ Secrets and variables ▸ Actions ▸ New repository secret**، سه مورد:

| نام | مقدار |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | همهٔ متن فایل `dadepira.jks.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | همان گذرواژه |
| `ANDROID_KEY_ALIAS` | `dadepira` |

سپس `rm dadepira.jks.b64`.

## ۳. نگهداری

- از `dadepira.jks` و گذرواژه‌اش **نسخهٔ پشتیبان** در دو جای امن نگه دارید. اگر گم شوند، دیگر نمی‌توان برنامهٔ نصب‌شده را به‌روز کرد.
- کلید و گذرواژه را هرگز در مخزن، پیام یا گفت‌وگو با دستیار هوش مصنوعی نگذارید.

## ۴. اولین بار

کسانی که APK قبلی (با کلید موقت) را نصب کرده‌اند باید یک بار آن را حذف کنند. **پیش از حذف، در برنامه پروژه را در فایل ذخیره کنند** (پروژه ◂ ذخیره) و بعد از نصب دوباره باز کنند.
