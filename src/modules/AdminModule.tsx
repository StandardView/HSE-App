import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Database,
  History,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { UserRole } from '../types/hse';
import {
  canManageLocationsAndDepts,
  canManageSystemAdmin,
  ROLE_LABELS,
} from '../services/permissions';
import {
  clearSavedSupabaseConfig,
  getSavedSupabaseConfig,
  saveSupabaseConfig,
} from '../services/supabaseClient';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Pagination } from '../components/ui/Pagination';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  UI_BTN_DANGER,
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_BTN_SUCCESS,
  UI_BTN_WARNING,
  UI_CARD,
  UI_INPUT_CLASS,
  UI_LABEL_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

const AUDIT_PAGE_SIZE = 20;

export const AdminModule: React.FC = () => {
  const {
    environment,
    productionVerified,
    snapshot,
    currentUser,
    syncQueue,
    runSyncNow,
    addLocation,
    toggleLocationActive,
    deleteLocation,
    addDepartment,
    deleteDepartment,
    addUserProfile,
    updateUserRoleOrStatus,
    resetDemoData,
    verifyProductionSetup,
    showToast,
  } = useHse();

  const [subTab, setSubTab] = useState<'locations' | 'users' | 'production' | 'audit' | 'sync'>('locations');
  const [auditPage, setAuditPage] = useState(1);
  const [confirmDeleteLocation, setConfirmDeleteLocation] = useState<string | null>(null);
  const [confirmDeleteDepartment, setConfirmDeleteDepartment] = useState<string | null>(null);

  // Location form
  const [locCode, setLocCode] = useState('');
  const [locName, setLocName] = useState('');
  const [locFloor, setLocFloor] = useState('');
  const [locCat, setLocCat] = useState('عمومی');

  // Dept form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptMgr, setDeptMgr] = useState('');

  // User form
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uRole, setURole] = useState<UserRole>('employee');
  const [uDept, setUDept] = useState(snapshot.departments[0]?.id || '');

  // Demo reset confirmation
  const [confirmReset, setConfirmReset] = useState(false);

  // Supabase & Production transition
  const existingSb = getSavedSupabaseConfig();
  const [sbUrl, setSbUrl] = useState(existingSb?.url || '');
  const [sbKey, setSbKey] = useState(existingSb?.anonKey || '');
  const [prodOrgName, setProdOrgName] = useState('هتل آراز نوشهر (محیط عملیاتی)');
  const [prodAdminName, setProdAdminName] = useState('');
  const [prodAdminEmail, setProdAdminEmail] = useState('');

  const isAdmin = currentUser ? canManageSystemAdmin(currentUser.role) : false;
  const canManageLoc = currentUser ? canManageLocationsAndDepts(currentUser.role) : false;
  const canResetDemo = currentUser ? currentUser.role === 'super_admin' || currentUser.role === 'hse_manager' : false;

  const paginatedAudit = useMemo(() => {
    const start = (auditPage - 1) * AUDIT_PAGE_SIZE;
    return snapshot.auditEvents.slice(start, start + AUDIT_PAGE_SIZE);
  }, [snapshot.auditEvents, auditPage]);

  const handleAddLoc = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addLocation({
        code: locCode.trim(),
        name: locName.trim(),
        floor_or_zone: locFloor.trim(),
        category: locCat,
        is_active: true,
      });
      setLocCode('');
      setLocName('');
      setLocFloor('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleDeleteLocation = async (id: string) => {
    try {
      await deleteLocation(id);
      setConfirmDeleteLocation(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'حذف موقعیت ناموفق بود.');
    }
  };

  const handleDeleteDepartment = async (id: string) => {
    try {
      await deleteDepartment(id);
      setConfirmDeleteDepartment(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'حذف واحد ناموفق بود.');
    }
  };

  const handleAddDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDepartment({
        code: deptCode.trim().toUpperCase(),
        name: deptName.trim(),
        manager_name: deptMgr.trim(),
        status: 'active',
      });
      setDeptCode('');
      setDeptName('');
      setDeptMgr('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addUserProfile({
        full_name: uName.trim(),
        email: uEmail.trim(),
        role: uRole,
        department_id: uDept,
        status: 'active',
      });
      setUName('');
      setUEmail('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleUpdateUser = async (id: string, role: UserRole, status: 'active' | 'inactive' | 'suspended') => {
    try {
      await updateUserRoleOrStatus(id, role, status);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'به‌روزرسانی دسترسی کاربر ناموفق بود.');
    }
  };

  const handleSaveSupabase = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      saveSupabaseConfig({ url: sbUrl, anonKey: sbKey });
      showToast('success', 'تنظیمات اتصال Supabase (فقط کلید عمومی anon) ذخیره شد.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleVerifyProduction = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await verifyProductionSetup(prodOrgName, prodAdminEmail, prodAdminName);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="تنظیمات و مدیریت سامانه (Admin)"
        description="مدیریت موقعیت‌های مکانی، واحدهای سازمانی، کاربران و نقش‌ها، پیکربندی Production و صف همگام‌سازی"
        actions={
          canResetDemo ? (
            !confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className={UI_BTN_WARNING}
              >
                <RotateCcw className="w-4 h-4" />
                <span>بازنشانی داده‌های دمو (Reset Demo Data)</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl px-3.5 py-2 text-xs">
                <span className="text-red-700 dark:text-red-300 font-medium">فقط سازمان دمو بازنشانی شود؟</span>
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    setConfirmReset(false);
                  }}
                  className={UI_BTN_DANGER}
                >
                  تایید قطعی
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className={UI_BTN_SECONDARY}
                >
                  لغو
                </button>
              </div>
            )
          ) : undefined
        }
      />

      {/* Segmented Navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-2xs">
        <button
          type="button"
          onClick={() => setSubTab('locations')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
            subTab === 'locations'
              ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
          }`}
        >
          موقعیت‌ها و واحدها
        </button>
        <button
          type="button"
          onClick={() => setSubTab('users')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
            subTab === 'users'
              ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
          }`}
        >
          کاربران و دسترسی‌ها
        </button>
        <button
          type="button"
          onClick={() => setSubTab('production')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
            subTab === 'production'
              ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
          }`}
        >
          انتقال به Production و Supabase
        </button>
        <button
          type="button"
          onClick={() => setSubTab('sync')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
            subTab === 'sync'
              ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
          }`}
        >
          صف همگام‌سازی آفلاین ({toPersianDigits(syncQueue.length)})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('audit')}
          className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
            subTab === 'audit'
              ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
          }`}
        >
          گزارش ممیزی ({toPersianDigits(snapshot.auditEvents.length)})
        </button>
      </div>

      {/* Locations & Departments */}
      {subTab === 'locations' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className={`lg:col-span-2 ${UI_TABLE_CONTAINER}`}>
            <div className="p-4 border-b border-[#EDF1F5] dark:border-slate-800 flex items-center justify-between bg-[#F8FAFC]/70 dark:bg-slate-800/40">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100">
                <MapPin className="w-4 h-4 text-[#2563EB]" />
                <span>موقعیت‌های مکانی هتل ({toPersianDigits(snapshot.locations.length)})</span>
              </div>
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {toPersianDigits(snapshot.departments.length)} واحد سازمانی
              </span>
            </div>
            <div className="max-h-[520px] overflow-y-auto divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {snapshot.locations.map((loc) => (
                <div
                  key={loc.id}
                  className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#14243A] dark:text-blue-300">{loc.code}</span>
                      <span className="font-semibold text-[#172033] dark:text-slate-100">{loc.name}</span>
                    </div>
                    <div className="text-[#64748B] dark:text-slate-400 mt-0.5">
                      {loc.floor_or_zone} · {loc.category}
                    </div>
                  </div>
                  {canManageLoc ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleLocationActive(loc.id)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                          loc.is_active
                            ? 'bg-emerald-50 border-emerald-200 text-[#15803D] hover:bg-emerald-100 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-100 border-slate-200 text-[#64748B] hover:bg-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                        }`}
                      >
                        {loc.is_active ? 'فعال (کلیک برای غیرفعالسازی)' : 'غیرفعال'}
                      </button>
                      {confirmDeleteLocation === loc.id ? (
                        <>
                          <span className="text-[11px] text-red-600 dark:text-red-400">حذف قطعی شود؟</span>
                          <button type="button" onClick={() => handleDeleteLocation(loc.id)} className={UI_BTN_DANGER}>تأیید حذف</button>
                          <button type="button" onClick={() => setConfirmDeleteLocation(null)} className={UI_BTN_SECONDARY}>لغو</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteLocation(loc.id)} className={`${UI_BTN_DANGER} px-2.5 py-1.5`} aria-label={`حذف موقعیت ${loc.name}`}>
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <StatusBadge
                      tone={loc.is_active ? 'success' : 'neutral'}
                      label={loc.is_active ? 'فعال' : 'غیرفعال'}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {canManageLoc && (
              <form onSubmit={handleAddLoc} className={`${UI_CARD} p-4 space-y-3`}>
                <div className="text-sm font-semibold text-[#172033] dark:text-slate-100 flex items-center gap-2">
                  <Plus className="w-4 h-4 text-[#2563EB]" />
                  <span>افزودن موقعیت جدید بدون تغییر کد</span>
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>کد موقعیت</label>
                  <input
                    type="text"
                    required
                    value={locCode}
                    onChange={(e) => setLocCode(e.target.value)}
                    placeholder="مثلاً LOC-SPA"
                    className={`${UI_INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>نام موقعیت مکانی</label>
                  <input
                    type="text"
                    required
                    value={locName}
                    onChange={(e) => setLocName(e.target.value)}
                    placeholder="نام موقعیت مکانی"
                    className={UI_INPUT_CLASS}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className={UI_LABEL_CLASS}>طبقه / محدوده</label>
                    <input
                      type="text"
                      required
                      value={locFloor}
                      onChange={(e) => setLocFloor(e.target.value)}
                      placeholder="طبقه / محدوده"
                      className={UI_INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className={UI_LABEL_CLASS}>دسته‌بندی</label>
                    <input
                      type="text"
                      value={locCat}
                      onChange={(e) => setLocCat(e.target.value)}
                      placeholder="دسته‌بندی"
                      className={UI_INPUT_CLASS}
                    />
                  </div>
                </div>
                <button type="submit" className={`w-full ${UI_BTN_PRIMARY}`}>
                  ثبت موقعیت
                </button>
              </form>
            )}

            {canManageLoc && (
              <form onSubmit={handleAddDept} className={`${UI_CARD} p-4 space-y-3`}>
                <div className="text-sm font-semibold text-[#172033] dark:text-slate-100 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#2563EB]" />
                  <span>افزودن واحد سازمانی</span>
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>کد واحد</label>
                  <input
                    type="text"
                    required
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    placeholder="مثلاً MNT"
                    className={`${UI_INPUT_CLASS} font-mono`}
                  />
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>نام واحد</label>
                  <input
                    type="text"
                    required
                    value={deptName}
                    onChange={(e) => setDeptName(e.target.value)}
                    placeholder="نام واحد"
                    className={UI_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>نام مسئول واحد</label>
                  <input
                    type="text"
                    value={deptMgr}
                    onChange={(e) => setDeptMgr(e.target.value)}
                    placeholder="نام مسئول واحد"
                    className={UI_INPUT_CLASS}
                  />
                </div>
                <button type="submit" className={`w-full ${UI_BTN_NAVY}`}>
                  ثبت واحد
                </button>
              </form>
            )}

            {canManageLoc && (
              <div className={`${UI_CARD} p-4 space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">واحدهای سازمانی ({toPersianDigits(snapshot.departments.length)})</div>
                </div>
                {snapshot.departments.length === 0 ? (
                  <p className="text-xs text-[#64748B] dark:text-slate-400">هنوز واحدی ثبت نشده است.</p>
                ) : (
                  <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                    {snapshot.departments.map((dept) => (
                      <div key={dept.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-[#14243A] dark:text-blue-300">{dept.code}</span>
                            <span className="font-semibold text-[#172033] dark:text-slate-100">{dept.name}</span>
                          </div>
                          {dept.manager_name && <div className="text-[11px] text-[#64748B] mt-1">مسئول: {dept.manager_name}</div>}
                        </div>
                        {confirmDeleteDepartment === dept.id ? (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-red-600 dark:text-red-400">حذف قطعی شود؟</span>
                            <button type="button" onClick={() => handleDeleteDepartment(dept.id)} className={UI_BTN_DANGER}>تأیید</button>
                            <button type="button" onClick={() => setConfirmDeleteDepartment(null)} className={UI_BTN_SECONDARY}>لغو</button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmDeleteDepartment(dept.id)} className={`${UI_BTN_DANGER} px-2.5 py-1.5 shrink-0`} aria-label={`حذف واحد ${dept.name}`}>
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Users & Roles */}
      {subTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className={`lg:col-span-2 ${UI_TABLE_CONTAINER}`}>
            <div className="p-4 border-b border-[#EDF1F5] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC]/70 dark:bg-slate-800/40">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100">
                <Users className="w-4 h-4 text-[#2563EB]" />
                <span>فهرست کاربران سازمان ({toPersianDigits(snapshot.users.length)})</span>
              </div>
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                بدون ثبت‌نام عمومی — مدیریت توسط Super Admin
              </span>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] text-right">
                <thead className={UI_TABLE_THEAD}>
                  <tr>
                    <th className={UI_TABLE_TH}>نام</th>
                    <th className={UI_TABLE_TH}>ایمیل</th>
                    <th className={UI_TABLE_TH}>نقش</th>
                    <th className={UI_TABLE_TH}>وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {snapshot.users.map((u) => (
                    <tr key={u.id} className={UI_TABLE_ROW}>
                      <td className="py-3 px-4 font-medium text-[#172033] dark:text-slate-100">{u.full_name}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#475569] dark:text-slate-300" dir="ltr">
                        {u.email}
                      </td>
                      <td className="py-3 px-4">
                        {isAdmin ? (
                          <select
                            value={u.role}
                            onChange={(e) => void handleUpdateUser(u.id, e.target.value as UserRole, u.status)}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-2.5 py-1.5 text-xs text-[#172033] dark:text-slate-100"
                          >
                            {Object.entries(ROLE_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>
                        ) : (
                          ROLE_LABELS[u.role]
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {isAdmin ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.id, u.role, u.status === 'active' ? 'inactive' : 'active')
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
                              u.status === 'active'
                                ? 'bg-emerald-50 border-emerald-200 text-[#15803D] dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                                : 'bg-slate-100 border-slate-200 text-[#64748B] dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                            }`}
                          >
                            {u.status === 'active' ? 'فعال' : 'غیرفعال'}
                          </button>
                        ) : (
                          <StatusBadge
                            tone={u.status === 'active' ? 'success' : 'neutral'}
                            label={u.status === 'active' ? 'فعال' : 'غیرفعال'}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile User Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {snapshot.users.map((u) => (
                <div key={u.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">{u.full_name}</div>
                      <div className="font-mono text-xs text-[#64748B] mt-0.5" dir="ltr">
                        {u.email}
                      </div>
                    </div>
                    <StatusBadge
                      tone={u.status === 'active' ? 'success' : 'neutral'}
                      label={u.status === 'active' ? 'فعال' : 'غیرفعال'}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin ? (
                      <>
                        <select
                          value={u.role}
                          onChange={(e) => updateUserRoleOrStatus(u.id, e.target.value as UserRole, u.status)}
                          className={`${UI_INPUT_CLASS} flex-1`}
                        >
                          {Object.entries(ROLE_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>{v}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            updateUserRoleOrStatus(u.id, u.role, u.status === 'active' ? 'inactive' : 'active')
                          }
                          className={UI_BTN_SECONDARY}
                        >
                          {u.status === 'active' ? 'غیرفعالسازی' : 'فعالسازی'}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-[#475569]">{ROLE_LABELS[u.role]}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {isAdmin ? (
              <form onSubmit={handleAddUser} className={`${UI_CARD} p-4 space-y-3`}>
                <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                  ایجاد کاربر سازمانی جدید
                </div>
                {environment === 'production' && (
                  <p className="text-xs text-[#64748B] dark:text-slate-400 leading-6">
                    در محیط عملیاتی، حساب کاربری در Supabase Auth ساخته می‌شود و دعوت‌نامه ورود به ایمیل فرد ارسال خواهد شد. ارسال ایمیل به تنظیم بودن SMTP در Supabase وابسته است.
                  </p>
                )}
                <div>
                  <label className={UI_LABEL_CLASS}>نام و نام خانوادگی</label>
                  <input
                    type="text"
                    required
                    value={uName}
                    onChange={(e) => setUName(e.target.value)}
                    placeholder="نام و نام خانوادگی"
                    className={UI_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>ایمیل سازمانی</label>
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={uEmail}
                    onChange={(e) => setUEmail(e.target.value)}
                    placeholder="user@hotel-araz.ir"
                    className={UI_INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>نقش کاربری</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as UserRole)}
                    className={UI_INPUT_CLASS}
                  >
                    {Object.entries(ROLE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>واحد سازمانی</label>
                  <select
                    value={uDept}
                    onChange={(e) => setUDept(e.target.value)}
                    className={UI_INPUT_CLASS}
                  >
                    {snapshot.departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <button type="submit" className={`w-full ${UI_BTN_PRIMARY}`}>
                  افزودن کاربر
                </button>
              </form>
            ) : (
              <div className={`${UI_CARD} p-4 text-xs text-[#64748B] dark:text-slate-400 leading-relaxed`}>
                ایجاد کاربر و تغییر نقش فقط توسط <strong>Super Admin</strong> مجاز است (تضمین‌شده در سیاست‌های RLS).
              </div>
            )}

            <div className={`${UI_CARD} p-4 text-xs space-y-1.5 text-[#475569] dark:text-slate-300 leading-relaxed`}>
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                فرایند بازیابی رمز عبور بدون سرویس ایمیل پولی
              </div>
              <p>
                در نسخه رایگان اولیه، سرویس ایمیل خارجی متصل نیست. برای بازیابی رمز عبور، مدیر ارشد سامانه از بخش Authentication → Users در پنل Supabase رمز موقت جدید را برای کاربر تنظیم می‌کند.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Production & Supabase */}
      {subTab === 'production' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleSaveSupabase} className={`${UI_CARD} p-5 space-y-4`}>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100">
              <Database className="w-4 h-4 text-[#2563EB]" />
              <span>اتصال به پروژه رایگان Supabase (کلید عمومی Anon)</span>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
              فقط آدرس پروژه و کلید عمومی <code className="font-mono text-[#172033] dark:text-slate-200">anon</code> را وارد کنید. کلید <code className="font-mono text-[#172033] dark:text-slate-200">service_role</code> هرگز نباید در فرانت‌اند قرار گیرد. پیش از اتصال، فایل‌های <code className="font-mono">supabase/schema.sql</code> و <code className="font-mono">supabase/rls.sql</code> را در SQL Editor اجرا کنید.
            </p>
            <div>
              <label className={UI_LABEL_CLASS}>Supabase Project URL</label>
              <input
                type="url"
                dir="ltr"
                value={sbUrl}
                onChange={(e) => setSbUrl(e.target.value)}
                placeholder="https://xxxxx.supabase.co"
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>Supabase Anon / Publishable Key</label>
              <input
                type="text"
                dir="ltr"
                value={sbKey}
                onChange={(e) => setSbKey(e.target.value)}
                placeholder="eyJhbGciOi..."
                className={`${UI_INPUT_CLASS} font-mono`}
              />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="submit" className={UI_BTN_PRIMARY}>
                ذخیره اتصال Supabase
              </button>
              {existingSb && (
                <button
                  type="button"
                  onClick={() => {
                    clearSavedSupabaseConfig();
                    setSbUrl('');
                    setSbKey('');
                    showToast('success', 'تنظیمات اتصال پاک شد.');
                  }}
                  className={UI_BTN_SECONDARY}
                >
                  حذف اتصال
                </button>
              )}
            </div>
          </form>

          <form onSubmit={handleVerifyProduction} className={`${UI_CARD} p-5 space-y-4`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100">
                <Shield className="w-4 h-4 text-[#16A34A]" />
                <span>راه‌اندازی سازمان عملیاتی پاک (Production Mode)</span>
              </div>
              <StatusBadge
                tone={productionVerified ? 'success' : 'warning'}
                icon={productionVerified ? CheckCircle2 : undefined}
                label={productionVerified ? 'تایید شده' : 'در انتظار پیکربندی'}
              />
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400 leading-relaxed">
              وضعیت فعلی: <strong className="font-mono text-[#172033] dark:text-slate-200">{environment === 'demo' ? 'DEMO MODE' : 'PRODUCTION MODE'}</strong>.
              <br />
              این عملیات یک سازمان عملیاتی کاملاً پاک می‌سازد و هرگز داده‌های آزمایشی دمو را به محیط واقعی کپی نمی‌کند.
            </p>
            <div>
              <label className={UI_LABEL_CLASS}>نام سازمان عملیاتی</label>
              <input
                type="text"
                required
                value={prodOrgName}
                onChange={(e) => setProdOrgName(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={UI_LABEL_CLASS}>نام مدیر ارشد (Super Admin)</label>
                <input
                  type="text"
                  required
                  value={prodAdminName}
                  onChange={(e) => setProdAdminName(e.target.value)}
                  placeholder="نام کامل مدیر"
                  className={UI_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>ایمیل مدیر ارشد</label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={prodAdminEmail}
                  onChange={(e) => setProdAdminEmail(e.target.value)}
                  placeholder="admin@hotel-araz.ir"
                  className={UI_INPUT_CLASS}
                />
              </div>
            </div>
            <button type="submit" className={`w-full ${UI_BTN_SUCCESS}`}>
              تایید و ایجاد محیط عملیاتی پاک
            </button>
          </form>
        </div>
      )}

      {/* Offline Sync Queue */}
      {subTab === 'sync' && (
        <div className={`${UI_CARD} p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                صف کنترل‌شده همگام‌سازی آفلاین (IndexedDB)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                هر عملیات دارای شناسه یکتای <code className="font-mono text-[#172033] dark:text-slate-200">operation_id</code> برای جلوگیری از ثبت تکراری و تشخیص تضاد نسخه است.
              </p>
            </div>
            <button type="button" onClick={runSyncNow} className={UI_BTN_PRIMARY}>
              <RefreshCw className="w-4 h-4" />
              <span>اجرای همگام‌سازی اکنون</span>
            </button>
          </div>
          {syncQueue.length === 0 ? (
            <EmptyState
              icon={RefreshCw}
              title="صف همگام‌سازی خالی است"
              description="تمامی عملیات ثبت‌شده با موفقیت همگام‌سازی شده‌اند و هیچ مورد معوقی وجود ندارد."
            />
          ) : (
            <div className={UI_TABLE_CONTAINER}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-right">
                  <thead className={UI_TABLE_THEAD}>
                    <tr>
                      <th className={UI_TABLE_TH}>شناسه عملیات (ID)</th>
                      <th className={UI_TABLE_TH}>نوع</th>
                      <th className={UI_TABLE_TH}>وضعیت</th>
                      <th className={UI_TABLE_TH}>زمان ثبت</th>
                      <th className={UI_TABLE_TH}>توضیح</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                    {syncQueue.map((q) => (
                      <tr key={q.operation_id} className={UI_TABLE_ROW}>
                        <td className="py-3 px-4 font-mono text-xs text-[#14243A] dark:text-blue-300">
                          {q.operation_id.slice(0, 14)}...
                        </td>
                        <td className="py-3 px-4 text-[#475569] dark:text-slate-300">{q.entity_type}</td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={
                              q.status === 'synced'
                                ? 'success'
                                : q.status === 'sync_failed'
                                ? 'danger'
                                : 'warning'
                            }
                            label={
                              q.status === 'synced'
                                ? 'همگام‌سازی‌شده'
                                : q.status === 'sync_failed'
                                ? 'خطا / تضاد نسخه'
                                : 'در انتظار همگام‌سازی'
                            }
                          />
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#475569] dark:text-slate-300">
                          {formatJalaliDate(q.created_at, true)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#DC2626] dark:text-red-400">
                          {q.error_message || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Immutable Audit Trail */}
      {subTab === 'audit' && (
        <div className={UI_TABLE_CONTAINER}>
          <div className="p-4 border-b border-[#EDF1F5] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC]/70 dark:bg-slate-800/40">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100">
              <History className="w-4 h-4 text-[#2563EB]" />
              <span>رویدادهای ممیزی تغییرناپذیر (Append-Only Audit Trail)</span>
            </div>
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              ویرایش و حذف سوابق ممیزی غیرفعال است
            </span>
          </div>

          {snapshot.auditEvents.length === 0 ? (
            <EmptyState
              icon={History}
              title="رویداد ممیزی ثبت نشده است"
              description="تمامی عملیات مهم سامانه به‌صورت خودکار در این بخش ثبت می‌شوند."
            />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-[13px] text-right">
                  <thead className={UI_TABLE_THEAD}>
                    <tr>
                      <th className={UI_TABLE_TH}>زمان</th>
                      <th className={UI_TABLE_TH}>کاربر و نقش</th>
                      <th className={UI_TABLE_TH}>عملیات</th>
                      <th className={UI_TABLE_TH}>بخش</th>
                      <th className={UI_TABLE_TH}>جزئیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                    {paginatedAudit.map((ev) => (
                      <tr key={ev.id} className={UI_TABLE_ROW}>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {formatJalaliDate(ev.created_at, true)}
                        </td>
                        <td className="py-3 px-4 text-[#172033] dark:text-slate-100 whitespace-nowrap">
                          {ev.actor_name}{' '}
                          <span className="text-xs text-[#64748B] dark:text-slate-400">({ev.actor_role})</span>
                        </td>
                        <td className="py-3 px-4 font-medium text-[#172033] dark:text-slate-100 whitespace-nowrap">
                          {ev.action}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#2563EB] whitespace-nowrap">
                          {ev.entity_type}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569] dark:text-slate-300">{ev.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Audit Cards */}
              <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
                {paginatedAudit.map((ev) => (
                  <div key={ev.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[#2563EB] font-medium">{ev.entity_type}</span>
                      <span className="font-mono tabular-nums text-[#64748B]">
                        {formatJalaliDate(ev.created_at, true)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">{ev.action}</div>
                    <div className="text-[#475569] dark:text-slate-300">{ev.details}</div>
                    <div className="text-[#64748B]">
                      توسط: {ev.actor_name} ({ev.actor_role})
                    </div>
                  </div>
                ))}
              </div>

              <Pagination
                page={auditPage}
                pageSize={AUDIT_PAGE_SIZE}
                totalItems={snapshot.auditEvents.length}
                onPageChange={setAuditPage}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};
