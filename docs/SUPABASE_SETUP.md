# راهنمای راه‌اندازی Supabase (پلن رایگان — بدون کارت اعتباری)

## ۱. ایجاد پروژه رایگان در Supabase
1. به [supabase.com](https://supabase.com) بروید و با GitHub وارد شوید (بدون نیاز به کارت بانکی).
2. گزینه **New Project** را انتخاب کنید.
3. نام پروژه: `hotel-araz-hse` | منطقه پیشنهادی: `eu-central-1` (فرانکفورت) یا نزدیک‌ترین دیتاسنتر به ایران.
4. پلن **Free ($0/month)** را انتخاب کنید.

## ۲. اجرای اسکیما و سیاست‌های امنیتی (RLS)
1. از منوی چپ وارد **SQL Editor** شوید.
2. محتوای فایل `supabase/schema.sql` را کپی و اجرا (Run) کنید.
3. سپس محتوای فایل `supabase/rls.sql` را کپی و اجرا کنید.
4. فایل `supabase/seed_demo.sql` را در پروژه عملیاتی اجرا نکنید؛ داده‌های دمو باید از سازمان عملیاتی جدا بمانند.
5. اگر قبلاً `rls.sql` را اجرا کرده‌اید، فایل `supabase/fix_super_admin_asset_permissions.sql` را نیز یک‌بار در SQL Editor اجرا کنید تا نقش `super_admin` مجوز مدیریت تجهیزات و بازرسی آن‌ها را داشته باشد.

## ۳. تنظیم احراز هویت (بدون ثبت‌نام عمومی)
1. در Supabase به بخش **Authentication → Providers → Email** بروید.
2. تیک **Enable Email provider** را فعال کنید.
3. برای جلوگیری از ثبت‌نام عمومی، در **Authentication → Settings** گزینه **Disable new user signups** را فعال کنید.
4. کاربران واقعی هتل (مدیر HSE، کارشناس، سرپرست واحد) را فقط از طریق بخش **Authentication → Users → Add User** ایجاد کرده و رکورد متناظر آن‌ها را در جدول `public.profiles` ثبت کنید.


## ۴. تنظیم اتصال برای همه دستگاه‌ها
- واردکردن URL و Publishable Key در صفحه تنظیمات برنامه، آن‌ها را فقط در حافظه همان مرورگر ذخیره می‌کند؛ این تنظیم به تلفن یا رایانه دیگر منتقل نمی‌شود.
- برای اتصال مشترک همه دستگاه‌ها، متغیرهای زیر را در تنظیمات **Build/Environment Variables** میزبان برنامه تعریف کنید و سپس برنامه را دوباره Build و Deploy کنید:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
- فقط کلید عمومی **Publishable/anon** مجاز است. کلید `service_role` را هرگز در کد سمت مرورگر یا متغیرهای `VITE_` قرار ندهید.

## ۵. محدودیت‌های پلن رایگان و نکات نگهداری
- **پروژه پس از ۷ روز عدم استفاده ممکن است Pause شود:** کافیست از داشبورد Supabase دکمه **Restore project** را بزنید.
- **عدم وجود بکاپ خودکار:** هر هفته از بخش «پشتیبان‌گیری و بازیابی» درون برنامه فایل JSON/CSV بکاپ گرفته و در Google Drive شخصی یا حافظه آفلاین نگهداری کنید.
- **محدودیت حجم فایل (1 GB):** تصاویر ضمیمه به صورت خودکار در مرورگر فشرده شده و حداکثر ۱ مگابایت ذخیره می‌شوند.


## Permit workflow migration

After applying `schema.sql` and `rls.sql`, apply the migration file `supabase/migrations/202612150001_permit_cloud_workflow.sql` in the Supabase SQL Editor before using the cloud-backed Permit to Work module. The migration removes direct client-side UPDATE access to permits, installs the server-side `transition_permit_status` RPC, and provides `import_legacy_permit` to transfer older browser-only permit records without silently losing them. Do not deploy the updated application before this migration has been reviewed and applied to the intended Supabase project.

## ۶. محدودسازی CORS تابع manage-user

برای تابع Edge با نام `manage-user`، مقدار `ALLOWED_ORIGIN` را در **Supabase Dashboard → Edge Functions → Secrets** تعریف کنید. مقدار باید فقط Origin دقیق برنامه باشد؛ یعنی شامل پروتکل و دامنه/پورت باشد و مسیر یا اسلش انتهایی نداشته باشد.

نمونه برای دامنه Cloudflare Pages:

```text
ALLOWED_ORIGIN=https://your-project.pages.dev
```

برای اجرای محلی، در صورت نیاز مقدار را به `http://localhost:3000` تغییر دهید. این متغیر را در بخش Secrets تابع تنظیم کنید، نه در فایل‌های `VITE_*` یا کد مرورگر. اگر متغیر تنظیم نشده باشد، تابع از مقدار رزروشده `https://invalid.invalid` استفاده می‌کند و هیچ Origin واقعی مجاز نخواهد شد؛ بنابراین پس از Deploy حتماً Origin واقعی را ثبت کنید.
