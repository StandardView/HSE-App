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

## ترتیب کامل اجرای Migrationها

پس از اجرای `schema.sql` و `rls.sql`، Migrationها را دقیقاً به ترتیب زمانی زیر در SQL Editor اجرا کنید. فایل‌ها را جابه‌جا یا موازی اجرا نکنید:

1. `202612150001_permit_cloud_workflow.sql`
2. `202612150002_permit_edit_workflow.sql`
3. `202612160001_hse_cloud_persistence.sql`
4. `202612160002_finding_photo_path.sql`
5. `202612160003_production_security_integrity.sql`
6. `202612160004_split_permissive_write_policies.sql`
7. `202612160005_emergency_drills.sql`
8. `202612160006_emergency_drills_lifecycle.sql`
9. `202612160007_emergency_drill_recurrence_aar_approval.sql`
10. `202612160008_emergency_drills_advanced_workflows.sql`
11. `202612160009_emergency_drills_storage_security.sql`
12. `202612170000_emergency_drill_aar_review_history.sql`
13. `202612170001_tenant_and_incident_privacy_hardening.sql`
14. `202612170002_atomic_drill_workflows_and_permit_expiry.sql`
15. `202612170003_atomic_user_management.sql`

**ملاحظات پیش از اجرا**
- Migration شماره 12 تاریخچه تغییر وضعیت AAR را در فایل‌های مخزن ثبت می‌کند. در پروژه‌ای که این Trigger قبلاً ایجاد شده باشد، اجرای مجدد آن جایگزین امن و idempotent است.
- ابتدا از دیتابیس و فایل‌های Storage نسخه پشتیبان مستقل تهیه کنید.
- Migration شماره 13 در صورت وجود ارجاع بین‌سازمانی ناسازگار، عمداً متوقف می‌شود. قبل از اجرای مجدد باید رکوردهای ناسازگار بررسی و اصلاح شوند؛ خطا را با حذف constraint یا غیرفعال‌کردن موقت RLS دور نزنید.
- پس از اجرای Migration شماره 15، نسخه جدید Edge Function با مسیر RPCهای مدیریت کاربر نیز باید Deploy شود.
- عملیات Auth مانند دعوت، Ban و Unban در سرویس Supabase Auth خارج از تراکنش PostgreSQL انجام می‌شوند. تغییر پروفایل و ثبت Audit در دیتابیس اتمیک است؛ اگر جبران وضعیت Auth بعد از خطای RPC نیز شکست بخورد، پاسخ تابع صریحاً نیاز به تطبیق دستی را اعلام می‌کند.
- اجرای موفق SQL به‌تنهایی اثبات‌کننده امنیت Production نیست. ابتدا روی پروژه Staging، RLS، سیاست‌های Storage، سناریوهای هم‌زمانی و مسیرهای بازیابی را با حساب‌های هر نقش آزمایش کنید.
- CI علاوه بر TypeScript و تست‌های برنامه، زنجیره کامل اسکیما، RLS و Migrationها را روی PostgreSQL 17 تمیز اجرا می‌کند؛ این تست جایگزین آزمون RLS و Storage در پروژه Supabase واقعی نیست.

## ۶. محدودسازی CORS تابع manage-user

برای تابع Edge با نام `manage-user`، مقدار `ALLOWED_ORIGIN` را در **Supabase Dashboard → Edge Functions → Secrets** تعریف کنید. مقدار باید فقط Origin دقیق برنامه باشد؛ یعنی شامل پروتکل و دامنه/پورت باشد و مسیر یا اسلش انتهایی نداشته باشد.

نمونه برای دامنه Cloudflare Pages:

```text
ALLOWED_ORIGIN=https://your-project.pages.dev
```

برای اجرای محلی، در صورت نیاز مقدار را به `http://localhost:3000` تغییر دهید. این متغیر را در بخش Secrets تابع تنظیم کنید، نه در فایل‌های `VITE_*` یا کد مرورگر. اگر متغیر تنظیم نشده باشد، تابع از مقدار رزروشده `https://invalid.invalid` استفاده می‌کند و هیچ Origin واقعی مجاز نخواهد شد؛ بنابراین پس از Deploy حتماً Origin واقعی را ثبت کنید.
