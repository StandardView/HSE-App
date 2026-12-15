import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle,
  Download,
  Eye,
  FileCheck,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { PermitStatus, PermitToWork, PermitType } from '../types/hse';
import {
  canEditPermit,
  canReturnPermitForRevision,
  canTransitionPermitStatus,
  PERMIT_STATUS_LABELS,
  PERMIT_TYPE_LABELS,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { exportToCsv } from '../utils/exportUtils';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { getPermitStatusBadgeMeta, StatusBadge } from '../components/ui/StatusBadge';
import { Tooltip } from '../components/ui/Tooltip';
import {
  UI_BTN_DANGER,
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_BTN_SUCCESS,
  UI_BTN_WARNING,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_INPUT_CLASS,
  UI_LABEL_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

const PAGE_SIZE = 15;

export const PermitsModule: React.FC = () => {
  const { snapshot, currentUser, effectiveOnline, createPermit, updatePermit, returnPermitForRevision, transitionPermitStatus, syncLocalPermitToCloud, showToast } = useHse();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selectedPermit, setSelectedPermit] = useState<PermitToWork | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [editingPermitId, setEditingPermitId] = useState<string | null>(null);
  const [editingExpectedUpdatedAt, setEditingExpectedUpdatedAt] = useState('');
  const [revisionReason, setRevisionReason] = useState('');

  // New permit form
  const [pType, setPType] = useState<PermitType>('hot_work');
  const [desc, setDesc] = useState('');
  const [locId, setLocId] = useState(snapshot.locations[0]?.id || '');
  const [deptId, setDeptId] = useState(snapshot.departments[1]?.id || snapshot.departments[0]?.id || '');
  const [startTime, setStartTime] = useState(() => new Date().toISOString().slice(0, 16));
  const [endTime, setEndTime] = useState(() => {
    const d = new Date();
    d.setHours(d.getHours() + 8);
    return d.toISOString().slice(0, 16);
  });
  const [hazardsText, setHazardsText] = useState('جرقه و حریق\nبرق‌گرفتگی');
  const [precautionsText, setPrecautionsText] = useState('استقرار کپسول اطفای حریق\nقطع انرژی و LOTO');
  const [ppeText, setPpeText] = useState('کلاه ایمنی\nدستکش کار\nعینک ایمنی');
  const [closureNote, setClosureNote] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.permits.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (
        q &&
        !p.code.toLowerCase().includes(q) &&
        !p.work_description.toLowerCase().includes(q) &&
        !PERMIT_TYPE_LABELS[p.permit_type].toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [snapshot.permits, statusFilter, search]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, search]);

  const paginatedPermits = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const activePermit = useMemo(
    () => (selectedPermit ? snapshot.permits.find((p) => p.id === selectedPermit.id) || null : null),
    [selectedPermit, snapshot.permits]
  );

  const canTransition = (nextStatus: PermitStatus): boolean => {
    if (!activePermit || !currentUser || (!snapshot.organization.is_demo && activePermit.sync_state !== 'synced')) return false;
    const isOwner = activePermit.created_by === currentUser.id || activePermit.supervisor_id === currentUser.id;
    return canTransitionPermitStatus(activePermit.status, nextStatus, currentUser.role, effectiveOnline, isOwner);
  };

  const canEditActivePermit = Boolean(activePermit && currentUser
    && canEditPermit(activePermit.status, currentUser.role,
      activePermit.created_by === currentUser.id || activePermit.supervisor_id === currentUser.id)
    && (snapshot.organization.is_demo || activePermit.sync_state === 'synced'));

  const toDateTimeLocal = (value: string): string => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };

  const openEditPermit = (permit: PermitToWork) => {
    setEditingPermitId(permit.id);
    setEditingExpectedUpdatedAt(permit.updated_at);
    setPType(permit.permit_type);
    setDesc(permit.work_description);
    setLocId(permit.location_id);
    setDeptId(permit.department_id);
    setStartTime(toDateTimeLocal(permit.start_time));
    setEndTime(toDateTimeLocal(permit.end_time));
    setHazardsText(permit.hazards.join('\n'));
    setPrecautionsText(permit.precautions.join('\n'));
    setPpeText(permit.ppe_required.join('\n'));
    setRevisionReason('');
    setShowEdit(true);
  };

  const handleSaveEdit = async () => {
    if (!editingPermitId) return;
    try {
      await updatePermit(editingPermitId, editingExpectedUpdatedAt, {
        permitType: pType, workDescription: desc, locationId: locId, departmentId: deptId,
        startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString(),
        hazards: hazardsText.split('\n').map((x) => x.trim()).filter(Boolean),
        precautions: precautionsText.split('\n').map((x) => x.trim()).filter(Boolean),
        ppeRequired: ppeText.split('\n').map((x) => x.trim()).filter(Boolean),
        changeReason: revisionReason,
      });
      setShowEdit(false);
      setRevisionReason('');
      setSelectedPermit(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ویرایش مجوز');
    }
  };

  const handleReturnForRevision = async () => {
    if (!activePermit) return;
    try {
      await returnPermitForRevision(activePermit.id, closureNote);
      setClosureNote('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در بازگرداندن مجوز');
    }
  };

  const hasFilters = search.trim() !== '' || statusFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };

  const handleCreate = async (submitImmediately: boolean) => {
    try {
      await createPermit({
        permitType: pType,
        workDescription: desc,
        locationId: locId,
        departmentId: deptId,
        startTime: new Date(startTime).toISOString(),
        endTime: new Date(endTime).toISOString(),
        hazards: hazardsText.split('\n').map((x) => x.trim()).filter(Boolean),
        precautions: precautionsText.split('\n').map((x) => x.trim()).filter(Boolean),
        ppeRequired: ppeText.split('\n').map((x) => x.trim()).filter(Boolean),
        submitImmediately,
      });
      setDesc('');
      setShowNew(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleTransition = async (next: PermitStatus) => {
    if (!activePermit) return;
    try {
      await transitionPermitStatus(activePermit.id, next, closureNote);
      setClosureNote('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در تغییر وضعیت مجوز');
    }
  };

  const handleSyncLocalPermit = async () => {
    if (!activePermit) return;
    try {
      await syncLocalPermitToCloud(activePermit.id);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در انتقال مجوز به سرور');
    }
  };

  const handleExport = () => {
    exportToCsv(
      'hotel-araz-permits.csv',
      ['کد مجوز', 'نوع کار', 'شرح عملیات', 'موقعیت', 'شروع', 'پایان', 'وضعیت'],
      filtered.map((p) => [
        p.code,
        PERMIT_TYPE_LABELS[p.permit_type],
        p.work_description,
        snapshot.locations.find((l) => l.id === p.location_id)?.name || '',
        formatJalaliDate(p.start_time, true),
        formatJalaliDate(p.end_time, true),
        PERMIT_STATUS_LABELS[p.status],
      ]),
      snapshot.organization.is_demo
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="مجوزهای کار (Permit to Work)"
        description="کنترل عملیات پرخطر شامل کار گرم، ارتفاع، فضای بسته و برق با تایید چندمرحله‌ای تیم HSE"
        actions={
          <>
            <button type="button" onClick={handleExport} className={UI_BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            <button type="button" onClick={() => setShowNew(true)} className={UI_BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>درخواست مجوز کار جدید</span>
            </button>
          </>
        }
      />

      {!effectiveOnline && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-300">
          <ShieldAlert className="w-4 h-4 shrink-0 text-[#D97706]" />
          <span>حالت آفلاین فعال است: ثبت پیش‌نویس یا ارسال مجوز ممکن است، اما تایید نهایی HSE و فعال‌سازی مجوز مسدود است.</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className={`${UI_CARD} p-4`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className={UI_LABEL_CLASS}>جستجو</label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی کد مجوز، نوع عملیات یا شرح کار..."
                className={`${UI_FILTER_INPUT_CLASS} pr-9`}
              />
            </div>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>وضعیت مجوز</label>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={UI_FILTER_INPUT_CLASS}
              >
                <option value="all">همه وضعیت‌های مجوز ({toPersianDigits(snapshot.permits.length)})</option>
                {Object.entries(PERMIT_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              {hasFilters && (
                <Tooltip label="حذف فیلترها" position="top">
                  <button
                    type="button"
                    onClick={resetFilters}
                    aria-label="حذف فیلترها"
                    className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#64748B] hover:text-[#172033] min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div className={UI_TABLE_CONTAINER}>
        {filtered.length === 0 ? (
          <EmptyState
            icon={FileCheck}
            title="مجوز کاری با این فیلترها یافت نشد"
            description="فیلترها را بازنشانی کنید یا یک درخواست مجوز کار جدید ثبت نمایید."
            action={
              hasFilters ? (
                <button type="button" onClick={resetFilters} className={UI_BTN_SECONDARY}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>بازنشانی فیلترها</span>
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] text-right">
                <thead className={UI_TABLE_THEAD}>
                  <tr>
                    <th className={UI_TABLE_TH}>کد مجوز</th>
                    <th className={UI_TABLE_TH}>نوع عملیات</th>
                    <th className={UI_TABLE_TH}>شرح کار</th>
                    <th className={UI_TABLE_TH}>موقعیت</th>
                    <th className={UI_TABLE_TH}>بازه اعتبار</th>
                    <th className={UI_TABLE_TH}>وضعیت</th>
                    <th className={`${UI_TABLE_TH} text-center`}>عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {paginatedPermits.map((p) => {
                    const loc = snapshot.locations.find((l) => l.id === p.location_id);
                    const badgeMeta = getPermitStatusBadgeMeta(p.status);
                    return (
                      <tr key={p.id} className={UI_TABLE_ROW}>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {PERMIT_TYPE_LABELS[p.permit_type]}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#172033] dark:text-slate-100">
                          {p.work_description}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {loc?.name}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {formatJalaliDate(p.start_time, true)} تا {formatJalaliDate(p.end_time, true)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            tone={badgeMeta.tone}
                            icon={badgeMeta.icon}
                            label={PERMIT_STATUS_LABELS[p.status]}
                          />
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedPermit(p)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-[#EFF6FF] hover:border-blue-300 hover:text-[#2563EB] dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 transition-colors min-h-[34px] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>بررسی</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {paginatedPermits.map((p) => {
                const loc = snapshot.locations.find((l) => l.id === p.location_id);
                const badgeMeta = getPermitStatusBadgeMeta(p.status);
                return (
                  <div key={p.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono font-semibold text-[#2563EB]">
                          {p.code} · {PERMIT_TYPE_LABELS[p.permit_type]}
                        </div>
                        <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                          {p.work_description}
                        </h3>
                      </div>
                      <StatusBadge
                        tone={badgeMeta.tone}
                        icon={badgeMeta.icon}
                        label={PERMIT_STATUS_LABELS[p.status]}
                      />
                    </div>
                    <div className="text-xs text-[#64748B] flex flex-wrap items-center justify-between gap-2">
                      <span>{loc?.name}</span>
                      <span className="font-mono tabular-nums">
                        {formatJalaliDate(p.start_time, true)} تا {formatJalaliDate(p.end_time, true)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPermit(p)}
                      className={`w-full ${UI_BTN_SECONDARY}`}
                    >
                      <Eye className="w-4 h-4" />
                      <span>بررسی و مدیریت مجوز</span>
                    </button>
                  </div>
                );
              })}
            </div>

            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              totalItems={filtered.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Permit Detail & Approval Modal */}
      <Modal
        open={Boolean(activePermit)}
        onClose={() => setSelectedPermit(null)}
        title={activePermit?.work_description || ''}
        subtitle={activePermit ? `${activePermit.code} · ${PERMIT_TYPE_LABELS[activePermit.permit_type]}` : ''}
        maxWidthClass="max-w-2xl"
        footer={
          <button type="button" onClick={() => setSelectedPermit(null)} className={UI_BTN_SECONDARY}>
            بستن
          </button>
        }
      >
        {activePermit && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge
                tone={getPermitStatusBadgeMeta(activePermit.status).tone}
                icon={getPermitStatusBadgeMeta(activePermit.status).icon}
                label={PERMIT_STATUS_LABELS[activePermit.status]}
              />
              <span className="font-mono text-[#64748B] dark:text-slate-400">
                بازه اعتبار: {formatJalaliDate(activePermit.start_time, true)} تا {formatJalaliDate(activePermit.end_time, true)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
                <div className="font-semibold text-[#172033] dark:text-slate-200 mb-1.5">خطرات شناسایی‌شده</div>
                <ul className="list-disc list-inside space-y-1 text-[#475569] dark:text-slate-300">
                  {activePermit.hazards.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
                <div className="font-semibold text-[#172033] dark:text-slate-200 mb-1.5">اقدامات احتیاطی</div>
                <ul className="list-disc list-inside space-y-1 text-[#475569] dark:text-slate-300">
                  {activePermit.precautions.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
                <div className="font-semibold text-[#172033] dark:text-slate-200 mb-1.5">PPE الزامی</div>
                <ul className="list-disc list-inside space-y-1 text-[#475569] dark:text-slate-300">
                  {activePermit.ppe_required.map((p, i) => <li key={i}>{p}</li>)}
                </ul>
              </div>
            </div>

            {activePermit.sync_state === 'pending_sync' && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 flex flex-wrap items-center justify-between gap-3">
                <span className="text-amber-800 dark:text-amber-300">این مجوز از نسخه قبلی مرورگر بازیابی شده و هنوز در Supabase ثبت نشده است.</span>
                <button type="button" disabled={!effectiveOnline} onClick={handleSyncLocalPermit} className={UI_BTN_PRIMARY}>
                  انتقال مجوز به سرور
                </button>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {canEditActivePermit && (
                <button type="button" onClick={() => openEditPermit(activePermit)} className={UI_BTN_PRIMARY}>
                  ویرایش اطلاعات مجوز
                </button>
              )}
              {activePermit && currentUser && canReturnPermitForRevision(activePermit.status, currentUser.role) && (
                <button type="button" disabled={!effectiveOnline || !closureNote.trim()} onClick={handleReturnForRevision} className={UI_BTN_WARNING}>
                  بازگرداندن برای اصلاح
                </button>
              )}
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 space-y-3">
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                گردش کار و تغییر وضعیت مجوز
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>توضیحات تغییر وضعیت یا دلیل بازگشت برای اصلاح (برای بازگشت الزامی)</label>
                <input
                  type="text"
                  value={closureNote}
                  onChange={(e) => setClosureNote(e.target.value)}
                  placeholder="توضیحات تایید، تعلیق یا تحویل ایمن پایان کار..."
                  className={UI_INPUT_CLASS}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canTransition('submitted')}
                  onClick={() => handleTransition('submitted')}
                  className={UI_BTN_SECONDARY}
                >
                  ارسال برای بررسی
                </button>
                <button
                  type="button"
                  disabled={!canTransition('under_review')}
                  onClick={() => handleTransition('under_review')}
                  className={UI_BTN_SECONDARY}
                >
                  در حال بررسی HSE
                </button>
                <button
                  type="button"
                  disabled={!canTransition('approved')}
                  onClick={() => handleTransition('approved')}
                  title={canTransition('approved') ? 'تایید مجوز' : 'تایید نهایی فقط پس از بررسی HSE و در حالت آنلاین مجاز است'}
                  className={UI_BTN_PRIMARY}
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>تایید HSE</span>
                </button>
                <button
                  type="button"
                  disabled={!canTransition('active')}
                  onClick={() => handleTransition('active')}
                  className={UI_BTN_SUCCESS}
                >
                  فعال‌سازی مجوز
                </button>
                <button
                  type="button"
                  disabled={!canTransition('completed')}
                  onClick={() => handleTransition('completed')}
                  className={UI_BTN_NAVY}
                >
                  اتمام و بستن کار
                </button>
                <button
                  type="button"
                  disabled={!canTransition('suspended')}
                  onClick={() => handleTransition('suspended')}
                  className={UI_BTN_WARNING}
                >
                  تعلیق
                </button>
                <button
                  type="button"
                  disabled={!canTransition('rejected')}
                  onClick={() => handleTransition('rejected')}
                  className={UI_BTN_DANGER}
                >
                  رد کردن
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>


      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="ویرایش مجوز کار"
        subtitle="تغییرات با کنترل نسخه و ثبت سوابق ممیزی ذخیره می‌شوند." maxWidthClass="max-w-xl">
        <form onSubmit={(e) => { e.preventDefault(); void handleSaveEdit(); }} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={UI_LABEL_CLASS}>نوع مجوز کار</label>
              <select value={pType} onChange={(e) => setPType(e.target.value as PermitType)} className={UI_INPUT_CLASS}>
                {Object.entries(PERMIT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div><label className={UI_LABEL_CLASS}>موقعیت انجام کار</label>
              <select value={locId} onChange={(e) => setLocId(e.target.value)} className={UI_INPUT_CLASS}>
                {snapshot.locations.filter((l) => l.is_active || l.id === locId).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </div>
            <div><label className={UI_LABEL_CLASS}>واحد درخواست‌کننده</label>
              <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={UI_INPUT_CLASS}>
                {snapshot.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className={UI_LABEL_CLASS}>زمان شروع</label><input type="datetime-local" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className={UI_INPUT_CLASS} /></div>
              <div><label className={UI_LABEL_CLASS}>زمان پایان</label><input type="datetime-local" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className={UI_INPUT_CLASS} /></div>
            </div>
          </div>
          <div><label className={UI_LABEL_CLASS}>شرح دقیق عملیات *</label><input required value={desc} onChange={(e) => setDesc(e.target.value)} className={UI_INPUT_CLASS} /></div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div><label className={UI_LABEL_CLASS}>خطرات (هر خط یک مورد)</label><textarea rows={4} value={hazardsText} onChange={(e) => setHazardsText(e.target.value)} className={UI_INPUT_CLASS} /></div>
            <div><label className={UI_LABEL_CLASS}>اقدامات احتیاطی (هر خط یک مورد)</label><textarea rows={4} value={precautionsText} onChange={(e) => setPrecautionsText(e.target.value)} className={UI_INPUT_CLASS} /></div>
            <div><label className={UI_LABEL_CLASS}>PPE الزامی (هر خط یک مورد)</label><textarea rows={4} value={ppeText} onChange={(e) => setPpeText(e.target.value)} className={UI_INPUT_CLASS} /></div>
          </div>
          <div><label className={UI_LABEL_CLASS}>دلیل ویرایش *</label><textarea required rows={2} value={revisionReason} onChange={(e) => setRevisionReason(e.target.value)} className={UI_INPUT_CLASS} placeholder="دلیل اصلاح اطلاعات را ثبت کنید..." /></div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => setShowEdit(false)} className={UI_BTN_SECONDARY}>انصراف</button>
            <button type="submit" className={UI_BTN_PRIMARY}>ذخیره تغییرات</button>
          </div>
        </form>
      </Modal>

      {/* New Permit Modal */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="درخواست مجوز کار (Permit to Work)"
        subtitle="ثبت درخواست عملیات پرخطر با تعیین خطرات و تجهیزات حفاظت فردی"
        maxWidthClass="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCreate(true);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>نوع مجوز کار</label>
              <select
                value={pType}
                onChange={(e) => setPType(e.target.value as PermitType)}
                className={UI_INPUT_CLASS}
              >
                {Object.entries(PERMIT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>موقعیت انجام کار</label>
              <select
                value={locId}
                onChange={(e) => setLocId(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.locations.filter((l) => l.is_active).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>واحد درخواست‌کننده</label>
              <select
                value={deptId}
                onChange={(e) => setDeptId(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={UI_LABEL_CLASS}>زمان شروع</label>
                <input
                  type="datetime-local"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className={`${UI_INPUT_CLASS} text-[11px] px-2`}
                />
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>زمان پایان</label>
                <input
                  type="datetime-local"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className={`${UI_INPUT_CLASS} text-[11px] px-2`}
                />
              </div>
            </div>
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>
              شرح دقیق عملیات <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="مثلاً: جوشکاری لوله آب گرم موتورخانه"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>خطرات (هر خط یک مورد)</label>
              <textarea
                rows={3}
                value={hazardsText}
                onChange={(e) => setHazardsText(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>احتیاط‌ها (هر خط یک مورد)</label>
              <textarea
                rows={3}
                value={precautionsText}
                onChange={(e) => setPrecautionsText(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>PPE الزامی (هر خط یک مورد)</label>
              <textarea
                rows={3}
                value={ppeText}
                onChange={(e) => setPpeText(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => handleCreate(false)} className={UI_BTN_SECONDARY}>
              ذخیره پیش‌نویس
            </button>
            <button type="submit" className={UI_BTN_PRIMARY}>
              ارسال برای تایید HSE
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
