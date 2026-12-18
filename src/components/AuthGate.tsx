import React, { useState } from 'react';
import { Lock, LogIn, Moon, ShieldCheck, Sun, UserCheck } from 'lucide-react';
import { useHse } from '../context/HseContext';
import { ROLE_LABELS } from '../services/permissions';
import { UI_BTN_PRIMARY, UI_INPUT_CLASS, UI_LABEL_CLASS } from './ui/styles';
import { Tooltip } from './ui/Tooltip';

export const AuthGate: React.FC = () => {
  const {
    environment,
    snapshot,
    loginDemoUser,
    loginProductionUser,
    switchEnvironment,
    supabaseConfigured,
    theme,
    toggleTheme,
  } = useHse();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleProdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await loginProductionUser(email, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ورود');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hse-app-viewport min-h-screen bg-[#F4F7FB] dark:bg-slate-950 flex flex-col justify-between p-3 sm:p-8">
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#14243A] dark:bg-slate-800 flex items-center justify-center text-white border border-slate-800 shadow-xs">
            <ShieldCheck className="w-5 h-5 text-blue-400" />
          </div>
          <div className="min-w-0">
            <span className="text-sm sm:text-base font-bold text-[#14243A] dark:text-slate-100 whitespace-normal leading-snug block">
              سامانه مدیریت HSE هتل آراز
            </span>
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              هتل آراز نوشهر
            </span>
          </div>
        </div>
        <Tooltip label={theme === 'dark' ? 'حالت روز' : 'حالت شب'} position="bottom">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2.5 rounded-lg border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
            aria-label="تغییر پوسته"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </Tooltip>
      </header>

      <main className="max-w-4xl w-full mx-auto my-8 hse-modal-enter">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-[0_4px_20px_rgba(20,36,58,0.06)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#EDF1F5] dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                {environment === 'demo' ? (
                  <span className="inline-flex items-center rounded-md bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300/80 dark:border-amber-800 px-2 py-0.5 text-[11px] font-bold text-[#B45309] dark:text-amber-300">
                    DEMO
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-300/80 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-bold text-[#15803D] dark:text-emerald-300">
                    PRODUCTION
                  </span>
                )}
                <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                  {environment === 'demo'
                    ? 'داده‌های آزمایشی و غیرعملیاتی'
                    : 'محیط عملیاتی هتل آراز نوشهر'}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-semibold text-[#172033] dark:text-slate-100 mt-2">
                ورود به سامانه یکپارچه ایمنی، بهداشت و محیط زیست
              </h1>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[#F4F7FB] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-lg">
              <button
                type="button"
                onClick={() => switchEnvironment('demo')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  environment === 'demo'
                    ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                    : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
                }`}
              >
                DEMO MODE
              </button>
              <button
                type="button"
                onClick={() => switchEnvironment('production')}
                disabled={!supabaseConfigured}
                title={supabaseConfigured ? 'ورود به محیط عملیاتی از طریق Supabase' : 'تنظیمات اتصال Supabase در این نسخه در دسترس نیست'}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  environment === 'production'
                    ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                    : 'text-[#64748B] disabled:opacity-45 disabled:cursor-not-allowed'
                }`}
              >
                PRODUCTION MODE
              </button>
            </div>
          </div>

          {environment === 'demo' ? (
            <div className="mt-6">
              <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed">
                برای بررسی سطوح دسترسی، گردش کار تایید یافته‌ها و مجوزهای کار در محیط آزمایشی، یکی از ۱۰ حساب کاربری دمو را انتخاب کنید. ثبت‌نام عمومی غیرفعال است و داده‌های این محیط کاملاً فرضی هستند.
              </p>
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {snapshot.users.map((u) => {
                  const dept = snapshot.departments.find((d) => d.id === u.department_id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => loginDemoUser(u.id)}
                      className="group text-right p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#2563EB] dark:hover:border-blue-500 hover:bg-[#EFF6FF]/40 dark:hover:bg-slate-800/60 transition-all duration-150 flex items-center justify-between gap-3 min-h-[60px] cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-[#F4F7FB] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-[#14243A] dark:text-slate-200 flex items-center justify-center shrink-0 group-hover:border-blue-200 group-hover:bg-blue-50 group-hover:text-[#2563EB] transition-colors">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#172033] dark:text-slate-100 truncate">
                            {u.full_name}
                          </div>
                          <div className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">
                            {ROLE_LABELS[u.role]} · <span className="font-mono">{dept?.code || '—'}</span>
                          </div>
                        </div>
                      </div>
                      <LogIn className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <form onSubmit={handleProdSubmit} className="mt-6 space-y-4 max-w-md">
              <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-slate-400 bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 rounded-lg px-3 py-2.5">
                <Lock className="w-4 h-4 shrink-0 text-[#2563EB]" />
                <span>احراز هویت با ایمیل و رمز عبور سازمانی (ایجاد کاربر فقط توسط ادمین)</span>
              </div>
              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-[#B91C1C] dark:text-red-300">
                  {error}
                </div>
              )}
              <div>
                <label className={UI_LABEL_CLASS}>ایمیل سازمانی</label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={UI_INPUT_CLASS}
                  placeholder="name@hotel-araz.ir"
                />
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>رمز عبور</label>
                <input
                  type="password"
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={UI_INPUT_CLASS}
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className={`w-full ${UI_BTN_PRIMARY}`}
              >
                {busy ? 'در حال ورود...' : 'ورود به محیط عملیاتی'}
              </button>
              <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
                در صورت فراموشی رمز عبور، در استقرار رایگان اولیه بدون سرویس ایمیل، از مدیر ارشد سامانه (Super Admin) درخواست بازنشانی رمز نمایید.
              </p>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-4xl w-full mx-auto text-center text-xs text-[#64748B] dark:text-slate-400">
        هتل آراز نوشهر · سامانه مدیریت HSE · پشتیبانی آفلاین IndexedDB
      </footer>
    </div>
  );
};
