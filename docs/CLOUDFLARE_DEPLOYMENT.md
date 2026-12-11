# راهنمای استقرار رایگان روی Cloudflare Pages

این پروژه کاملاً ایستا (Static SPA + PWA) است و بدون نیاز به سرور پولی روی پلن رایگان **Cloudflare Pages** اجرا می‌شود.

## مراحل استقرار
1. کد پروژه را در یک مخزن رایگان **GitHub** قرار دهید (مطمئن شوید هیچ فایل `.env` حاوی کلید واقعی در مخزن نیست).
2. وارد پنل رایگان [Cloudflare Dashboard](https://dash.cloudflare.com) شوید (بدون نیاز به ثبت کارت اعتباری).
3. از منوی **Workers & Pages** گزینه **Create → Pages → Connect to Git** را انتخاب کنید.
4. تنظیمات بیلد را به شکل زیر وارد کنید:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
5. در بخش **Environment variables** (فقط برای حالت عملیاتی/Production):
   - `VITE_SUPABASE_URL` = آدرس پروژه Supabase شما
   - `VITE_SUPABASE_ANON_KEY` = کلید عمومی `anon/publishable` پروژه Supabase (هرگز `service_role` را وارد نکنید)
6. دکمه **Save and Deploy** را بزنید. سایت شما روی زیردامنه رایگان `*.pages.dev` منتشر می‌شود.
