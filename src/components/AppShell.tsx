import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronLeft,
  ChevronDown,
  ClipboardCheck,
  FileCheck,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PackageCheck,
  QrCode,
  PanelRightClose,
  PanelRightOpen,
  PieChart,
  RefreshCw,
  Settings,
  ShieldCheck,
  Siren,
  Sun,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { type ModuleRoute, useHse } from '../context/HseContext';
import { ROLE_LABELS } from '../services/permissions';
import { formatJalaliDate, formatJalaliLong, toPersianDigits } from '../utils/jalali';
import { PWAInstallButton } from './PWAInstallButton';
import { Drawer } from './ui/Drawer';
import { Tooltip } from './ui/Tooltip';

interface NavItem {
  id: ModuleRoute;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'داشبورد مدیریت', shortLabel: 'داشبورد', icon: LayoutDashboard },
  { id: 'analytics', label: 'تحلیل و آمار HSE', shortLabel: 'آمار HSE', icon: PieChart },
  { id: 'inspections', label: 'بازرسی‌ها (Inspections)', shortLabel: 'بازرسی', icon: ClipboardCheck },
  { id: 'findings', label: 'یافته‌ها و اقدامات اصلاحی', shortLabel: 'یافته‌ها', icon: AlertTriangle },
  { id: 'assets', label: 'تجهیزات و QR Code', shortLabel: 'تجهیزات', icon: Package },
  { id: 'equipment-lending', label: 'تحویل امانی تجهیزات HSE', shortLabel: 'تحویل امانی', icon: PackageCheck },
  { id: 'risks', label: 'ارزیابی ریسک (۵×۵)', shortLabel: 'ریسک', icon: ShieldCheck },
  { id: 'permits', label: 'مجوزهای کار (PTW)', shortLabel: 'مجوز کار', icon: FileCheck },
  { id: 'emergency-drills', label: 'تمرین‌ها و مانورهای اضطراری', shortLabel: 'مانورها', icon: Siren },
  { id: 'incidents', label: 'حوادث و شبه‌حوادث', shortLabel: 'حوادث', icon: Activity },
  { id: 'reports', label: 'گزارش‌ها و بکاپ', shortLabel: 'گزارش', icon: ChartNoAxesCombined },
  { id: 'admin', label: 'تنظیمات و مدیریت', shortLabel: 'مدیریت', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    environment,
    productionVerified,
    snapshot,
    currentUser,
    activeRoute,
    setActiveRoute,
    theme,
    toggleTheme,
    effectiveOnline,
    simulatedOffline,
    setSimulatedOffline,
    syncQueue,
    runSyncNow,
    switchEnvironment,
    logout,
    loginDemoUser,
    markNotificationRead,
    toast,
    quotaStats,
  } = useHse();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [assetsSubmenuOpen, setAssetsSubmenuOpen] = useState(activeRoute === 'assets' || activeRoute === 'extinguisher-instructions');

  const pendingSyncCount = syncQueue.filter((q) => q.status === 'pending_sync').length;
  const failedSyncCount = syncQueue.filter((q) => q.status === 'sync_failed').length;
  const unreadNotifs = snapshot.notifications.filter((n) => !n.is_read).length;

  const activeNav = NAV_ITEMS.find((n) => n.id === activeRoute) || (activeRoute === 'extinguisher-instructions' ? { label: 'QR دستورالعمل کپسول‌ها' } : NAV_ITEMS[0]);

  const handleRoute = (id: ModuleRoute) => {
    setActiveRoute(id);
    setMobileMenuOpen(false);
  };

  const canSwitchEnvironment = currentUser?.role === 'super_admin' && activeRoute === 'admin';
  const handleEnvironmentSwitch = (target: 'demo' | 'production') => {
    if (target === environment) return;
    const warning = target === 'production'
      ? 'با تغییر به محیط عملیاتی، نشست فعلی بسته می‌شود و باید با حساب سازمانی مجاز وارد شوید. داده‌های دمو و عملیاتی جدا هستند. ادامه می‌دهید؟'
      : 'با تغییر به محیط آزمایشی، نشست فعلی تغییر می‌کند و داده‌های دمو نمایش داده می‌شوند. داده‌های عملیاتی حذف یا جابه‌جا نمی‌شوند. ادامه می‌دهید؟';
    if (window.confirm(warning)) void switchEnvironment(target);
  };

  const userInitials = currentUser?.full_name
    ? currentUser.full_name
        .split(' ')
        .slice(0, 2)
        .map((part) => part[0])
        .join('')
    : 'آ';

  return (
    <div className="hse-app-viewport hse-mobile-touch min-h-screen bg-[#F4F7FB] dark:bg-slate-950 text-[#172033] dark:text-slate-100 flex">
      {/* Desktop Sidebar (RTL Right) */}
      <aside
        className={`no-print hidden lg:flex lg:flex-col lg:shrink-0 border-l border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 transition-[width] duration-200 ease-out sticky top-0 h-screen ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-14 border-b border-[#EDF1F5] dark:border-slate-800 flex items-center shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src="/assets/aistudio/Araz-logo_45eab22f.png"
                  alt="لوگوی هتل آراز"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[#14243A] dark:text-slate-100 truncate">
                  هتل آراز نوشهر
                </div>
                <div className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                  سامانه مدیریت HSE
                </div>
              </div>
            </div>
          )}

          <Tooltip
            label={sidebarCollapsed ? 'باز کردن منو' : 'جمع کردن منو'}
            position="left"
          >
            <button
              type="button"
              onClick={() => setSidebarCollapsed((v) => !v)}
              aria-label={sidebarCollapsed ? 'باز کردن منوی کناری' : 'جمع کردن منوی کناری'}
              className="p-2 rounded-lg text-[#64748B] hover:text-[#14243A] hover:bg-[#F8FAFC] dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center"
            >
              {sidebarCollapsed ? (
                <PanelRightOpen className="w-[18px] h-[18px]" />
              ) : (
                <PanelRightClose className="w-[18px] h-[18px]" />
              )}
            </button>
          </Tooltip>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto overflow-x-hidden" aria-label="منوی اصلی">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id || (item.id === 'assets' && activeRoute === 'extinguisher-instructions');
            if (item.id === 'assets') {
              return (
                <React.Fragment key={item.id}>
                  <div className="space-y-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (sidebarCollapsed) {
                            setSidebarCollapsed(false);
                            setAssetsSubmenuOpen(true);
                            setActiveRoute('assets');
                          } else {
                            setActiveRoute('assets');
                            setAssetsSubmenuOpen((open) => !open);
                          }
                        }}
                        aria-expanded={assetsSubmenuOpen}
                        className={`relative flex-1 min-w-0 flex items-center ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'} py-2.5 rounded-lg text-[13px] transition-colors duration-150 text-right min-h-[42px] cursor-pointer ${active ? "bg-[#EFF6FF] dark:bg-blue-950/50 text-[#14243A] dark:text-blue-100 font-semibold before:content-[''] before:absolute before:inset-y-2 before:right-0 before:w-[3px] before:rounded-l-full before:bg-[#2563EB]" : 'text-[#475569] dark:text-slate-400 font-medium hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70 hover:text-[#172033] dark:hover:text-slate-100'}`}
                      >
                        <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#2563EB] dark:text-blue-400' : 'text-[#64748B] dark:text-slate-400'}`} />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </button>
                      {!sidebarCollapsed && (
                        <button type="button" onClick={() => setAssetsSubmenuOpen((open) => !open)} aria-label="باز و بسته کردن زیرمنوی تجهیزات" aria-expanded={assetsSubmenuOpen}
                          className="p-2 rounded-md text-[#64748B] dark:text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800">
                          <ChevronDown className={`w-4 h-4 transition-transform ${assetsSubmenuOpen ? 'rotate-180' : ''}`} />
                        </button>
                      )}
                    </div>
                    {!sidebarCollapsed && assetsSubmenuOpen && (
                      <div className="mr-5 pr-3 border-r border-[#D8E2EF] dark:border-slate-700 space-y-1">
                        <button type="button" onClick={() => handleRoute('extinguisher-instructions')} aria-current={activeRoute === 'extinguisher-instructions' ? 'page' : undefined}
                          className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-right min-h-[38px] transition-colors ${activeRoute === 'extinguisher-instructions' ? 'bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300 font-semibold' : 'text-[#475569] dark:text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70'}`}>
                          <QrCode className="w-4 h-4 shrink-0" />
                          <span>QR دستورالعمل کپسول‌ها</span>
                        </button>
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            }
            const buttonEl = (
              <button
                key={item.id}
                type="button"
                onClick={() => handleRoute(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3.5'} py-2.5 rounded-lg text-[13px] transition-colors duration-150 text-right min-h-[42px] cursor-pointer ${active ? "bg-[#EFF6FF] dark:bg-blue-950/50 text-[#14243A] dark:text-blue-100 font-semibold before:content-[''] before:absolute before:inset-y-2 before:right-0 before:w-[3px] before:rounded-l-full before:bg-[#2563EB]" : 'text-[#475569] dark:text-slate-400 font-medium hover:bg-[#F8FAFC] dark:hover:bg-slate-800/70 hover:text-[#172033] dark:hover:text-slate-100'}`}
              >
                <Icon className={`w-5 h-5 shrink-0 transition-colors ${active ? 'text-[#2563EB] dark:text-blue-400' : 'text-[#64748B] dark:text-slate-400'}`} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
            if (sidebarCollapsed) {
              return <Tooltip key={item.id} label={item.label} position="left"><div className="w-full">{buttonEl}</div></Tooltip>;
            }
            return buttonEl;
          })}
        </nav>

        {/* Bottom Storage Quota & Active User */}
        <div className="p-3 border-t border-[#EDF1F5] dark:border-slate-800 space-y-3 shrink-0 bg-[#F8FAFC]/60 dark:bg-slate-900/60">
          {!sidebarCollapsed && (
            <div className="space-y-1.5 px-1">
              <div className="flex items-center justify-between text-[11px] text-[#64748B] dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5" />
                  سهمیه ذخیره‌سازی رایگان
                </span>
                <span className="font-mono tabular-nums font-medium text-[#172033] dark:text-slate-200">
                  {toPersianDigits(quotaStats.dbPct)}٪
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    quotaStats.isWarning ? 'bg-[#D97706]' : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${Math.max(4, quotaStats.dbPct)}%` }}
                />
              </div>
            </div>
          )}

          {currentUser && (
            <div
              className={`pt-2 border-t border-[#E2E8F0] dark:border-slate-800 flex items-center ${
                sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
              }`}
            >
              {!sidebarCollapsed && (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#14243A] dark:bg-blue-950 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                    {userInitials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#172033] dark:text-slate-100 truncate">
                      {currentUser.full_name}
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                      {ROLE_LABELS[currentUser.role]}
                    </div>
                  </div>
                </div>
              )}

              <Tooltip label="خروج از حساب کاربری" position="left">
                <button
                  type="button"
                  onClick={logout}
                  className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/40 transition-colors min-w-[36px] min-h-[36px] flex items-center justify-center shrink-0"
                  aria-label="خروج از حساب"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </Tooltip>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
        {/* Global Application Header */}
        <header className="hse-mobile-header no-print sticky top-0 z-30 min-h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-[#E2E8F0] dark:border-slate-800 px-4 lg:px-6 py-1 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -mr-2 rounded-lg text-[#475569] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden sm:inline text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                سامانه HSE هتل آراز
              </span>
              <ChevronLeft className="hidden sm:inline w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <h1 className="hse-module-title text-sm sm:text-[15px] font-semibold text-[#172033] dark:text-slate-100 truncate">
                {activeNav.label}
              </h1>
              <span className="hidden md:inline text-xs text-[#64748B] dark:text-slate-400 whitespace-nowrap">
                · {formatJalaliLong(new Date())}
              </span>
            </div>
          </div>

          <div className="hse-mobile-header-actions flex items-center gap-2 shrink-0">
            <div className="hse-mobile-hide-install"><PWAInstallButton /></div>

            {/* Offline / Sync Control */}
            <Tooltip
              label={
                !effectiveOnline
                  ? 'حالت آفلاین — کلیک برای بازگشت به آنلاین'
                  : pendingSyncCount > 0
                  ? 'اجرای همگام‌سازی صف آفلاین'
                  : 'وضعیت آنلاین — کلیک برای تست آفلاین'
              }
              position="bottom"
            >
              <button
                type="button"
                onClick={() => {
                  if (pendingSyncCount > 0 && effectiveOnline) runSyncNow();
                  else setSimulatedOffline(!simulatedOffline);
                }}
                className={`hse-mobile-status inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors whitespace-nowrap shrink-0 min-h-[44px] cursor-pointer ${
                  !effectiveOnline
                    ? 'border-amber-300 bg-amber-50 text-[#B45309] dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : failedSyncCount > 0
                    ? 'border-red-300 bg-red-50 text-[#B91C1C] dark:border-red-800 dark:bg-red-950/60 dark:text-red-300'
                    : pendingSyncCount > 0
                    ? 'border-blue-300 bg-blue-50 text-[#1D4ED8] dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                }`}
              >
                {!effectiveOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 shrink-0" />
                    <span>آفلاین</span>
                  </>
                ) : pendingSyncCount > 0 ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>همگام‌سازی ({toPersianDigits(pendingSyncCount)})</span>
                  </>
                ) : failedSyncCount > 0 ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>خطای همگام‌سازی ({toPersianDigits(failedSyncCount)})</span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-[#16A34A] dark:text-emerald-400 shrink-0" />
                    <span className="hidden sm:inline">همگام‌سازی‌شده</span>
                  </>
                )}
              </button>
            </Tooltip>

            {/* Notifications Button */}
            <Tooltip label="مرکز اعلان‌ها و هشدارها" position="bottom">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="relative p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                aria-label="اعلان‌ها"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#DC2626] text-[10px] font-mono font-semibold text-white flex items-center justify-center shadow-xs">
                    {toPersianDigits(unreadNotifs)}
                  </span>
                )}
              </button>
            </Tooltip>

            {/* Theme Switch */}
            <Tooltip label={theme === 'dark' ? 'حالت روز (روشن)' : 'حالت شب (تاریک)'} position="bottom">
              <button
                type="button"
                onClick={toggleTheme}
                className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center cursor-pointer"
                aria-label="تغییر تم روشن و تاریک"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </Tooltip>
          </div>
        </header>

        {/* Compact Environment & Demo Role Strip */}
        <div className="no-print bg-[#F8FAFC] dark:bg-slate-900/80 border-b border-[#E2E8F0] dark:border-slate-800 px-4 lg:px-6 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {environment === 'demo' ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-100/90 dark:bg-amber-950/70 border border-amber-300/80 dark:border-amber-800 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#B45309] dark:text-amber-300">
                  DEMO
                </span>
                <span className="text-[#475569] dark:text-slate-300 font-medium">
                  محیط آزمایشی هتل آراز · <span className="text-[#64748B] dark:text-slate-400">رکوردهای فرضی و غیرعملیاتی</span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-100/90 dark:bg-emerald-950/70 border border-emerald-300/80 dark:border-emerald-800 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#15803D] dark:text-emerald-300">
                  PRODUCTION
                </span>
                <span className="text-[#172033] dark:text-slate-200 font-medium">
                  {snapshot.organization.name}
                </span>
              </>
            )}

            {simulatedOffline && (
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2 py-0.5 text-[11px] text-[#B45309] dark:text-amber-300">
                <WifiOff className="w-3 h-3" />
                آفلاین آزمایشی (تایید نهایی مجوز/یافته غیرفعال)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {environment === 'demo' && currentUser && (
              <label className="inline-flex items-center gap-1.5 text-[#475569] dark:text-slate-300">
                <span className="hidden sm:inline text-[11px] font-medium">نقش دمو:</span>
                <select
                  value={currentUser.id}
                  onChange={(e) => loginDemoUser(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-[#172033] dark:text-slate-100 focus:border-[#2563EB] focus:outline-none min-h-[32px]"
                  aria-label="انتخاب نقش کاربری دمو"
                >
                  {snapshot.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({ROLE_LABELS[u.role]})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {canSwitchEnvironment && (
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg border border-[#E2E8F0] dark:border-slate-700">
              <button
                type="button"
                onClick={() => handleEnvironmentSwitch('demo')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  environment === 'demo'
                    ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                    : 'text-[#64748B] hover:text-[#172033] dark:hover:text-slate-200'
                }`}
              >
                DEMO
              </button>
              <button
                type="button"
                onClick={() => handleEnvironmentSwitch('production')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  environment === 'production'
                    ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                    : 'text-[#64748B] hover:text-[#172033] dark:hover:text-slate-200'
                }`}
              >
                {productionVerified ? 'PRODUCTION' : 'راه‌اندازی عملیاتی'}
              </button>
            </div>
            )}
          </div>
        </div>

        {/* Quota Warning Banner */}
        {quotaStats.isWarning && (
          <div className="no-print bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 lg:px-6 py-2 text-xs text-[#B45309] dark:text-amber-300 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              هشدار سهمیه رایگان Supabase: میزان مصرف ذخیره‌سازی به ۸۰٪ حد مجاز نزدیک شده است. لطفاً پیش از پر شدن فضا از داده‌ها بکاپ بگیرید.
            </span>
            <button
              type="button"
              onClick={() => handleRoute('reports')}
              className="underline font-semibold shrink-0 hover:opacity-80"
            >
              مدیریت بکاپ
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          <div key={activeRoute} className="hse-page-enter">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (<= 15% height, >= 44px touch targets) */}
      <nav
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[calc(4rem+env(safe-area-inset-bottom,0px))] pb-[env(safe-area-inset-bottom,0px)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-slate-800 grid grid-cols-5 items-center"
        aria-label="منوی سریع موبایل"
      >
        {(['dashboard', 'inspections', 'findings', 'permits'] as ModuleRoute[])
          .map((id) => NAV_ITEMS.find((n) => n.id === id)!)
          .map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button key={item.id} type="button" onClick={() => handleRoute(item.id)} aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors ${active ? 'text-[#2563EB] dark:text-blue-400 font-semibold' : 'text-[#64748B] dark:text-slate-400'}`}>
                <Icon className="w-5 h-5" />
                <span className="text-[10px] leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        <button type="button" onClick={() => setMobileMenuOpen(true)} aria-label="نمایش همه ماژول‌ها" aria-haspopup="dialog" aria-expanded={mobileMenuOpen}
          className={`flex flex-col items-center justify-center min-h-[48px] gap-1 transition-colors ${!(['dashboard', 'inspections', 'findings', 'permits'] as ModuleRoute[]).includes(activeRoute) ? 'text-[#2563EB] dark:text-blue-400 font-semibold' : 'text-[#64748B] dark:text-slate-400'}`}>
          <Menu className="w-5 h-5" />
          <span className="text-[10px] leading-none">همه ماژول‌ها</span>
        </button>
      </nav>

      {/* Mobile Navigation Drawer (RTL Right) */}
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        side="right"
        maxWidthClass="max-w-[290px]"
        title="سامانه HSE هتل آراز"
        subtitle="منوی دسترسی ماژول‌ها"
        footer={
          currentUser ? (
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#14243A] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitials}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{currentUser.full_name}</div>
                  <div className="text-[11px] text-[#64748B] truncate">{ROLE_LABELS[currentUser.role]}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="px-3 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 text-xs text-[#DC2626] font-medium hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                خروج
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id || (item.id === 'assets' && activeRoute === 'extinguisher-instructions');
            if (item.id === 'assets') {
              return (
                <div key={item.id} className="space-y-1">
                  <button type="button" onClick={() => { setActiveRoute('assets'); setAssetsSubmenuOpen((open) => !open); }} aria-expanded={assetsSubmenuOpen}
                    className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] text-right min-h-[44px] transition-colors ${active ? "bg-[#EFF6FF] dark:bg-blue-950/50 text-[#14243A] dark:text-blue-100 font-semibold before:content-[''] before:absolute before:inset-y-2 before:right-0 before:w-[3px] before:rounded-l-full before:bg-[#2563EB]" : 'text-[#475569] dark:text-slate-300 font-medium hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60'}`}>
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${assetsSubmenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {assetsSubmenuOpen && (
                    <div className="mr-5 pr-3 border-r border-[#D8E2EF] dark:border-slate-700">
                      <button type="button" onClick={() => handleRoute('extinguisher-instructions')} aria-current={activeRoute === 'extinguisher-instructions' ? 'page' : undefined}
                        className={`w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs text-right min-h-[42px] ${activeRoute === 'extinguisher-instructions' ? 'bg-[#EFF6FF] dark:bg-blue-950/50 text-[#1D4ED8] dark:text-blue-300 font-semibold' : 'text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60'}`}>
                        <QrCode className="w-4 h-4" />
                        <span>QR دستورالعمل کپسول‌ها</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            }
            return (
              <button key={item.id} type="button" onClick={() => handleRoute(item.id)}
                className={`relative w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-[13px] text-right min-h-[44px] transition-colors ${active ? "bg-[#EFF6FF] dark:bg-blue-950/50 text-[#14243A] dark:text-blue-100 font-semibold before:content-[''] before:absolute before:inset-y-2 before:right-0 before:w-[3px] before:rounded-l-full before:bg-[#2563EB]" : 'text-[#475569] dark:text-slate-300 font-medium hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60'}`}>
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#2563EB] dark:text-blue-400' : 'text-[#64748B] dark:text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
        <div className="sm:hidden border-t border-[#EDF1F5] dark:border-slate-800 p-3">
          <PWAInstallButton />
        </div>
      </Drawer>

      {/* Notifications Drawer */}
      <Drawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        side="left"
        maxWidthClass="max-w-md"
        title={`اعلان‌ها و هشدارهای سامانه (${toPersianDigits(snapshot.notifications.length)})`}
        subtitle={
          unreadNotifs > 0
            ? `${toPersianDigits(unreadNotifs)} اعلان خوانده‌نشده`
            : 'تمام اعلان‌ها بررسی شده‌اند'
        }
      >
        <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
          {snapshot.notifications.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B]">اعلانی وجود ندارد.</div>
          ) : (
            snapshot.notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => markNotificationRead(n.id)}
                className={`w-full text-right p-4 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50 transition-colors cursor-pointer ${
                  n.is_read ? 'opacity-65' : 'bg-[#EFF6FF]/60 dark:bg-blue-950/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#172033] dark:text-slate-100">
                  <span className="truncate">{n.title}</span>
                  <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                    {formatJalaliDate(n.created_at)}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-slate-300 mt-1.5 leading-relaxed">
                  {n.message}
                </p>
                {!n.is_read && (
                  <span className="inline-block mt-2 text-[11px] font-medium text-[#2563EB] dark:text-blue-400">
                    علامت‌گذاری به‌عنوان خوانده‌شده
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </Drawer>

      {/* Enterprise Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed bottom-20 lg:bottom-5 left-4 z-50 max-w-sm rounded-xl px-4 py-3 text-xs font-medium shadow-[0_10px_30px_rgba(20,36,58,0.18)] border flex items-center gap-2.5 hse-modal-enter ${
            toast.type === 'error'
              ? 'bg-[#DC2626] text-white border-red-700'
              : toast.type === 'warning'
              ? 'bg-[#D97706] text-white border-amber-700'
              : 'bg-[#14243A] dark:bg-[#2563EB] text-white border-[#0F1B2C] dark:border-blue-500'
          }`}
        >
          {toast.type === 'error' ? (
            <XCircle className="w-4 h-4 shrink-0" />
          ) : toast.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 dark:text-white" />
          )}
          <span className="leading-relaxed">{toast.text}</span>
        </div>
      )}
    </div>
  );
};
