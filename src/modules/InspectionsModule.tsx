import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Download,
  Eye,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { ChecklistResult, Inspection, ScheduleType } from '../types/hse';
import {
  canCreateInspection,
  CHECKLIST_RESULT_LABELS,
  INSPECTION_STATUS_LABELS,
  SCHEDULE_LABELS,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { compressImageFile } from '../utils/imageCompress';
import { exportToCsv } from '../utils/exportUtils';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { EvidenceImagePreview } from '../components/ui/EvidenceImagePreview';
import { Pagination } from '../components/ui/Pagination';
import { getInspectionBadgeMeta, StatusBadge } from '../components/ui/StatusBadge';
import { Tooltip } from '../components/ui/Tooltip';
import {
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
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

export const InspectionsModule: React.FC = () => {
  const {
    snapshot,
    currentUser,
    createInspectionWithResponses,
    createTemplate,
    showToast,
    setActiveRoute,
  } = useHse();

  const [tab, setTab] = useState<'list' | 'new' | 'templates'>('list');
  const [search, setSearch] = useState('');
  const [schedFilter, setSchedFilter] = useState<'all' | ScheduleType>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  const [selectedInsp, setSelectedInsp] = useState<Inspection | null>(null);

  // New inspection form state
  const [tmplId, setTmplId] = useState(snapshot.templates[0]?.id || '');
  const [deptId, setDeptId] = useState(snapshot.departments[0]?.id || '');
  const [locId, setLocId] = useState(snapshot.locations[0]?.id || '');
  const [notes, setNotes] = useState('');
  const [answers, setAnswers] = useState<
    Record<string, { result: ChecklistResult; comment: string; answered: boolean; photoDataUrl?: string; photoSizeKb?: number }>
  >({});
  const [submitting, setSubmitting] = useState(false);

  // New template state
  const [newTmplTitle, setNewTmplTitle] = useState('');
  const [newTmplSched, setNewTmplSched] = useState<ScheduleType>('daily');
  const [newTmplDept, setNewTmplDept] = useState(snapshot.departments[0]?.id || '');
  const [newTmplQuestions, setNewTmplQuestions] = useState('');

  const activeTemplate = useMemo(
    () => snapshot.templates.find((t) => t.id === tmplId) || snapshot.templates[0],
    [snapshot.templates, tmplId]
  );

  const filteredInspections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.inspections.filter((i) => {
      if (schedFilter !== 'all' && i.schedule_type !== schedFilter) return false;
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (deptFilter !== 'all' && i.department_id !== deptFilter) return false;
      if (q && !i.code.toLowerCase().includes(q) && !i.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [snapshot.inspections, search, schedFilter, statusFilter, deptFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, schedFilter, statusFilter, deptFilter]);

  const paginatedInspections = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredInspections.slice(start, start + PAGE_SIZE);
  }, [filteredInspections, page]);

  const selectedResponses = useMemo(() => {
    if (!selectedInsp) return [];
    return snapshot.inspectionResponses.filter((r) => r.inspection_id === selectedInsp.id);
  }, [selectedInsp, snapshot.inspectionResponses]);

  const hasActiveFilters =
    search.trim() !== '' || schedFilter !== 'all' || statusFilter !== 'all' || deptFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setSchedFilter('all');
    setStatusFilter('all');
    setDeptFilter('all');
  };

  const handlePhotoUpload = async (itemId: string, file: File | null) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, Math.max(snapshot.organization.max_attachment_kb, 2048), 1920);
      setAnswers((prev) => ({
        ...prev,
        [itemId]: {
          result: prev[itemId]?.result || 'not_inspected',
          comment: prev[itemId]?.comment || '',
          answered: prev[itemId]?.answered || false,
          photoDataUrl: compressed.dataUrl,
          photoSizeKb: compressed.sizeKb,
        },
      }));
      showToast('success', `تصویر فشرده شد (${toPersianDigits(compressed.originalSizeKb)} ← ${toPersianDigits(compressed.sizeKb)} کیلوبایت).`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در فشرده‌سازی تصویر');
    }
  };

  const handleSubmitInspection = async (asDraft: boolean) => {
    if (!activeTemplate) {
      showToast('error', 'ابتدا یک قالب چک‌لیست انتخاب یا ایجاد کنید.');
      return;
    }
    if (!asDraft && checklistCounts.pending > 0) {
      showToast('warning', `${toPersianDigits(checklistCounts.pending)} آیتم هنوز تعیین تکلیف نشده است. برای هر آیتم یک وضعیت انتخاب کنید یا آن را صریحاً «بازرسی نشده» ثبت کنید.`);
      return;
    }
    setSubmitting(true);
    try {
      const payloadResponses = activeTemplate.items.map((item) => {
        const ans = answers[item.id];
        return {
          itemId: item.id,
          question: item.question,
          result: ans?.result || 'not_inspected',
          comment: ans?.comment || '',
          photoDataUrl: ans?.photoDataUrl,
          photoSizeKb: ans?.photoSizeKb,
        };
      });
      await createInspectionWithResponses({
        templateId: activeTemplate.id,
        title: activeTemplate.title,
        departmentId: deptId || activeTemplate.department_id,
        locationId: locId || snapshot.locations[0]?.id || '',
        scheduledDate: new Date().toISOString(),
        notes,
        asDraft,
        responses: payloadResponses,
      });
      setAnswers({});
      setNotes('');
      setTab('list');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ثبت بازرسی');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = newTmplQuestions
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!newTmplTitle.trim() || lines.length === 0) {
      showToast('error', 'عنوان قالب و حداقل یک آیتم چک‌لیست را وارد کنید.');
      return;
    }
    try {
      await createTemplate({
        title: newTmplTitle,
        scheduleType: newTmplSched,
        departmentId: newTmplDept,
        questions: lines.map((q, idx) => ({
          question: q,
          category: 'عمومی HSE',
          isCritical: idx === 0,
        })),
      });
      setNewTmplTitle('');
      setNewTmplQuestions('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ایجاد قالب');
    }
  };

  const exportInspectionsCsv = () => {
    const headers = ['کد بازرسی', 'عنوان', 'نوع برنامه', 'واحد', 'موقعیت', 'بازرس', 'تاریخ', 'وضعیت'];
    const rows = filteredInspections.map((i) => [
      i.code,
      i.title,
      SCHEDULE_LABELS[i.schedule_type],
      snapshot.departments.find((d) => d.id === i.department_id)?.name || '',
      snapshot.locations.find((l) => l.id === i.location_id)?.name || '',
      snapshot.users.find((u) => u.id === i.inspector_id)?.full_name || '',
      formatJalaliDate(i.scheduled_date),
      INSPECTION_STATUS_LABELS[i.status],
    ]);
    exportToCsv('hotel-araz-inspections.csv', headers, rows, snapshot.organization.is_demo);
  };

  const canCreate = currentUser ? canCreateInspection(currentUser.role) : false;

  // Live progress metrics for active new checklist
  const checklistCounts = useMemo(() => {
    const items = activeTemplate?.items || [];
    let conf = 0;
    let nonConf = 0;
    let na = 0;
    let pending = 0;
    let notInspected = 0;
    for (const item of items) {
      const answer = answers[item.id];
      const r = answer?.result || 'not_inspected';
      if (!answer?.answered) pending++;
      else if (r === 'conforming') conf++;
      else if (r === 'non_conforming') nonConf++;
      else if (r === 'not_applicable') na++;
      else if (r === 'not_inspected') notInspected++;
    }
    return { total: items.length, conf, nonConf, na, pending, notInspected };
  }, [activeTemplate, answers]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="مدیریت بازرسی‌ها (Inspections)"
        description="ثبت بازرسی‌های دوره‌ای میدانی، مدیریت قالب‌های چک‌لیست و پیگیری تاریخچه انطباق بخش‌های هتل"
        actions={
          <>
            <button
              type="button"
              onClick={exportInspectionsCsv}
              className={UI_BTN_SECONDARY}
            >
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            {canCreate && tab !== 'new' && (
              <button
                type="button"
                onClick={() => setTab('new')}
                className={UI_BTN_PRIMARY}
              >
                <Plus className="w-4 h-4" />
                <span>ثبت بازرسی جدید</span>
              </button>
            )}
          </>
        }
      />

      {/* Sub-navigation Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-2xs">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
              tab === 'list'
                ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-200'
            }`}
          >
            تاریخچه و فهرست بازرسی‌ها ({toPersianDigits(snapshot.inspections.length)})
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => setTab('new')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
                tab === 'new'
                  ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-200'
              }`}
            >
              ثبت بازرسی جدید
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
              tab === 'templates'
                ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-200'
            }`}
          >
            قالب‌های چک‌لیست ({toPersianDigits(snapshot.templates.length)})
          </button>
        </div>

        {tab === 'list' && (
          <div className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
            {toPersianDigits(filteredInspections.length)} بازرسی یافت شد
          </div>
        )}
      </div>

      {/* TAB 1: Inspection History Table */}
      {tab === 'list' && (
        <div className="space-y-4">
          {/* Search & Filters Card */}
          <div className={`${UI_CARD} p-4`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className={UI_LABEL_CLASS}>جستجو</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#64748B] absolute right-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجوی کد یا عنوان بازرسی..."
                    className={`${UI_FILTER_INPUT_CLASS} pr-9`}
                  />
                </div>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>دوره برنامه</label>
                <select
                  value={schedFilter}
                  onChange={(e) => setSchedFilter(e.target.value as 'all' | ScheduleType)}
                  className={UI_FILTER_INPUT_CLASS}
                >
                  <option value="all">همه دوره‌ها (روزانه/هفتگی/ماهانه)</option>
                  <option value="daily">روزانه</option>
                  <option value="weekly">هفتگی</option>
                  <option value="monthly">ماهانه</option>
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>واحد سازمانی</label>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className={UI_FILTER_INPUT_CLASS}
                >
                  <option value="all">همه واحدها</option>
                  {snapshot.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>وضعیت بازرسی</label>
                <div className="flex items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={UI_FILTER_INPUT_CLASS}
                  >
                    <option value="all">همه وضعیت‌ها</option>
                    <option value="completed">تکمیل شده</option>
                    <option value="pending">در انتظار</option>
                    <option value="in_progress">در حال انجام</option>
                    <option value="overdue">دارای تاخیر</option>
                    <option value="draft">پیش‌نویس</option>
                  </select>
                  {hasActiveFilters && (
                    <Tooltip label="بازنشانی فیلترها" position="top">
                      <button
                        type="button"
                        onClick={resetFilters}
                        aria-label="بازنشانی فیلترها"
                        className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#64748B] hover:text-[#172033] hover:bg-slate-50 min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Data Table & Mobile Cards */}
          <div className={UI_TABLE_CONTAINER}>
            {filteredInspections.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="بازرسی‌ای با این مشخصات یافت نشد"
                description="فیلترهای جستجو را تغییر دهید یا یک بازرسی جدید ثبت کنید."
                action={
                  hasActiveFilters ? (
                    <button type="button" onClick={resetFilters} className={UI_BTN_SECONDARY}>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>حذف فیلترها</span>
                    </button>
                  ) : canCreate ? (
                    <button type="button" onClick={() => setTab('new')} className={UI_BTN_PRIMARY}>
                      <Plus className="w-4 h-4" />
                      <span>ثبت بازرسی جدید</span>
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-[13px] text-right">
                    <thead className={UI_TABLE_THEAD}>
                      <tr>
                        <th className={UI_TABLE_TH}>کد بازرسی</th>
                        <th className={UI_TABLE_TH}>عنوان چک‌لیست</th>
                        <th className={UI_TABLE_TH}>دوره</th>
                        <th className={UI_TABLE_TH}>واحد / موقعیت</th>
                        <th className={UI_TABLE_TH}>تاریخ</th>
                        <th className={UI_TABLE_TH}>وضعیت</th>
                        <th className={`${UI_TABLE_TH} text-center`}>عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                      {paginatedInspections.map((insp) => {
                        const dept = snapshot.departments.find((d) => d.id === insp.department_id);
                        const loc = snapshot.locations.find((l) => l.id === insp.location_id);
                        const badgeMeta = getInspectionBadgeMeta(insp.status);
                        return (
                          <tr key={insp.id} className={UI_TABLE_ROW}>
                            <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                              {insp.code}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[#172033] dark:text-slate-100">
                              {insp.title}
                            </td>
                            <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                              {SCHEDULE_LABELS[insp.schedule_type]}
                            </td>
                            <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300">
                              <span className="font-mono text-xs font-medium text-[#172033] dark:text-slate-200">
                                {dept?.code}
                              </span>{' '}
                              · {loc?.name}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-[#475569] dark:text-slate-300 whitespace-nowrap">
                              {formatJalaliDate(insp.scheduled_date)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusBadge
                                tone={badgeMeta.tone}
                                icon={badgeMeta.icon}
                                label={INSPECTION_STATUS_LABELS[insp.status]}
                              />
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedInsp(insp)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-[#EFF6FF] hover:border-blue-300 hover:text-[#2563EB] dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 transition-colors min-h-[34px] cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>مشاهده</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Structured Record Cards */}
                <div className="lg:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {paginatedInspections.map((insp) => {
                    const dept = snapshot.departments.find((d) => d.id === insp.department_id);
                    const loc = snapshot.locations.find((l) => l.id === insp.location_id);
                    const badgeMeta = getInspectionBadgeMeta(insp.status);
                    return (
                      <div key={insp.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-mono font-semibold text-[#2563EB] dark:text-blue-400">
                              {insp.code} · {SCHEDULE_LABELS[insp.schedule_type]}
                            </div>
                            <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                              {insp.title}
                            </h3>
                          </div>
                          <StatusBadge
                            tone={badgeMeta.tone}
                            icon={badgeMeta.icon}
                            label={INSPECTION_STATUS_LABELS[insp.status]}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-slate-400">
                          <span>
                            {dept?.code} · {loc?.name}
                          </span>
                          <span className="font-mono tabular-nums">
                            {formatJalaliDate(insp.scheduled_date)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedInsp(insp)}
                          className={`w-full ${UI_BTN_SECONDARY}`}
                        >
                          <Eye className="w-4 h-4" />
                          <span>مشاهده جزئیات چک‌لیست</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                <Pagination
                  page={page}
                  pageSize={PAGE_SIZE}
                  totalItems={filteredInspections.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Create New Inspection */}
      {tab === 'new' && canCreate && (
        <div className={`${UI_CARD} p-5 sm:p-6 space-y-6`}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className={UI_LABEL_CLASS}>
                قالب چک‌لیست <span className="text-[#DC2626]">*</span>
              </label>
              <select
                value={tmplId}
                onChange={(e) => {
                  setTmplId(e.target.value);
                  const found = snapshot.templates.find((t) => t.id === e.target.value);
                  if (found) setDeptId(found.department_id);
                }}
                className={UI_INPUT_CLASS}
              >
                {snapshot.templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>
                واحد مسئول <span className="text-[#DC2626]">*</span>
              </label>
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
            <div>
              <label className={UI_LABEL_CLASS}>
                موقعیت مکانی <span className="text-[#DC2626]">*</span>
              </label>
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
          </div>

          <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <p className="text-[#475569] dark:text-slate-300 leading-relaxed">
              هر آیتمی که «عدم انطباق» ثبت شود به‌صورت خودکار یک یافته (Finding) مرتبط ایجاد می‌کند. آیتم‌های «بازرسی نشده» در درصد انطباق مثبت محاسبه نمی‌شوند.
            </p>
            <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums shrink-0">
              <span className="text-[#16A34A] font-semibold">
                منطبق: {toPersianDigits(checklistCounts.conf)}
              </span>
              <span className="text-[#DC2626] font-semibold">
                عدم انطباق: {toPersianDigits(checklistCounts.nonConf)}
              </span>
              <span className="text-[#64748B]">
                تعیین‌تکلیف‌نشده: {toPersianDigits(checklistCounts.pending)}
              </span>
              <span className="text-[#64748B]">
                بازرسی‌نشده: {toPersianDigits(checklistCounts.notInspected)}
              </span>
            </div>
          </div>

          {checklistCounts.pending > 0 && (
            <div role="status" className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              برای ثبت نهایی، وضعیت تمام آیتم‌ها باید مشخص شود. «بازرسی نشده» نیز یک انتخاب صریح و قابل ثبت است.
            </div>
          )}
          <div className="divide-y divide-[#E2E8F0] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
            {activeTemplate?.items.map((item, idx) => {
              const current = answers[item.id]?.result || 'not_inspected';
              return (
                <div key={item.id} className="p-4 sm:p-5 space-y-3 bg-white dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-3">
                    <div className="text-sm font-medium text-[#172033] dark:text-slate-100 leading-relaxed">
                      <span className="font-mono text-[#64748B] ml-1.5">
                        {toPersianDigits(idx + 1)}.
                      </span>
                      {item.question}
                    </div>
                    {item.is_critical && (
                      <StatusBadge tone="danger" label="آیتم بحرانی" />
                    )}
                  </div>

                  {/* Mobile-first 44px touch target buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['conforming', 'non_conforming', 'not_applicable', 'not_inspected'] as ChecklistResult[]).map(
                      (choice) => {
                        const selected = Boolean(answers[item.id]?.answered) && current === choice;
                        const activeCls =
                          choice === 'conforming'
                            ? 'bg-[#16A34A] text-white border-[#15803D]'
                            : choice === 'non_conforming'
                            ? 'bg-[#DC2626] text-white border-[#B91C1C]'
                            : choice === 'not_applicable'
                            ? 'bg-[#14243A] text-white border-[#0F1B2C] dark:bg-slate-700'
                            : 'bg-[#64748B] text-white border-slate-600';
                        return (
                          <button
                            key={choice}
                            type="button"
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [item.id]: { ...prev[item.id], result: choice, comment: prev[item.id]?.comment || '', answered: true },
                              }))
                            }
                            className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? activeCls
                                : 'border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/50 text-[#334155] dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {CHECKLIST_RESULT_LABELS[choice]}
                          </button>
                        );
                      }
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="text"
                      value={answers[item.id]?.comment || ''}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [item.id]: {
                            result: prev[item.id]?.result || 'not_inspected',
                            comment: e.target.value,
                            answered: prev[item.id]?.answered || false,
                            photoDataUrl: prev[item.id]?.photoDataUrl,
                            photoSizeKb: prev[item.id]?.photoSizeKb,
                          },
                        }))
                      }
                      placeholder="مشاهدات و توضیحات کارشناس..."
                      className={`${UI_FILTER_INPUT_CLASS} flex-1 min-w-[200px]`}
                    />
                    <label className={`${UI_BTN_SECONDARY} cursor-pointer min-h-[38px]`}>
                      <Camera className="w-4 h-4 text-[#2563EB]" />
                      <span>
                        {answers[item.id]?.photoSizeKb
                          ? `پیوست شد (${toPersianDigits(answers[item.id]?.photoSizeKb || 0)} KB)`
                          : 'پیوست عکس (زیر ۱MB)'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/webp,image/png"
                        className="hidden"
                        onChange={(e) => handlePhotoUpload(item.id, e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>جمع‌بندی و یادداشت بازرس</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="ملاحظات کلی بازرسی میدانی..."
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#EDF1F5] dark:border-slate-800">
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitInspection(false)}
              className={`${UI_BTN_PRIMARY} min-h-[44px]`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>ثبت نهایی بازرسی</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitInspection(true)}
              className={`${UI_BTN_SECONDARY} min-h-[44px]`}
            >
              <span>ذخیره به‌عنوان پیش‌نویس (آفلاین/موقت)</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: Templates */}
      {tab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {snapshot.templates.map((t) => (
              <div key={t.id} className={`${UI_CARD} p-5`}>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDF1F5] dark:border-slate-800">
                  <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                    {t.title}
                  </h3>
                  <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                    {SCHEDULE_LABELS[t.schedule_type]} · {toPersianDigits(t.items.length)} سوال
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs text-[#475569] dark:text-slate-300 list-disc list-inside leading-relaxed">
                  {t.items.map((it) => (
                    <li key={it.id}>{it.question}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          {canCreate && (
            <form onSubmit={handleCreateTemplate} className={`${UI_CARD} p-5 space-y-4 h-fit`}>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#172033] dark:text-slate-100 pb-3 border-b border-[#EDF1F5] dark:border-slate-800">
                <ClipboardList className="w-4 h-4 text-[#2563EB]" />
                <span>ایجاد قالب چک‌لیست جدید</span>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>
                  عنوان قالب <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newTmplTitle}
                  onChange={(e) => setNewTmplTitle(e.target.value)}
                  className={UI_INPUT_CLASS}
                  placeholder="مثلاً: چک‌لیست هفتگی انبار مواد غذایی"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={UI_LABEL_CLASS}>دوره</label>
                  <select
                    value={newTmplSched}
                    onChange={(e) => setNewTmplSched(e.target.value as ScheduleType)}
                    className={UI_INPUT_CLASS}
                  >
                    <option value="daily">روزانه</option>
                    <option value="weekly">هفتگی</option>
                    <option value="monthly">ماهانه</option>
                  </select>
                </div>
                <div>
                  <label className={UI_LABEL_CLASS}>واحد</label>
                  <select
                    value={newTmplDept}
                    onChange={(e) => setNewTmplDept(e.target.value)}
                    className={UI_INPUT_CLASS}
                  >
                    {snapshot.departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>
                  آیتم‌های چک‌لیست (هر خط یک سوال) <span className="text-[#DC2626]">*</span>
                </label>
                <textarea
                  rows={5}
                  required
                  value={newTmplQuestions}
                  onChange={(e) => setNewTmplQuestions(e.target.value)}
                  className={UI_INPUT_CLASS}
                  placeholder="سالم بودن روشنایی اضطراری&#10;باز بودن راهروهای خروج"
                />
              </div>
              <button type="submit" className={`w-full ${UI_BTN_PRIMARY}`}>
                <Plus className="w-4 h-4" />
                <span>ذخیره قالب</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* Inspection Detail Modal */}
      <Modal
        open={Boolean(selectedInsp)}
        onClose={() => setSelectedInsp(null)}
        title={selectedInsp?.title || ''}
        subtitle={selectedInsp ? `${selectedInsp.code} · ${INSPECTION_STATUS_LABELS[selectedInsp.status]}` : ''}
        maxWidthClass="max-w-3xl"
        footer={
          <button
            type="button"
            onClick={() => setSelectedInsp(null)}
            className={UI_BTN_SECONDARY}
          >
            بستن
          </button>
        }
      >
        {selectedInsp && (
          <div className="space-y-5">
            {(() => {
              const conforming = selectedResponses.filter((r) => r.result === 'conforming').length;
              const nonConforming = selectedResponses.filter((r) => r.result === 'non_conforming').length;
              const notInspected = selectedResponses.filter((r) => r.result === 'not_inspected').length;
              const applicableDenominator = conforming + nonConforming + notInspected;
              // Not Inspected must NEVER be counted as Conforming!
              const scorePct = applicableDenominator > 0 ? Math.round((conforming / applicableDenominator) * 100) : 0;

              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 p-3">
                    <div className="text-xs text-[#64748B]">تاریخ بازرسی</div>
                    <div className="font-mono tabular-nums text-xs font-semibold text-[#172033] dark:text-slate-100 mt-1">
                      {formatJalaliDate(selectedInsp.scheduled_date, true)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 p-3">
                    <div className="text-xs text-[#64748B]">درصد انطباق واقعی</div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#2563EB] dark:text-blue-400 mt-0.5">
                      {toPersianDigits(scorePct)}٪
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 p-3">
                    <div className="text-xs text-[#64748B]">عدم انطباق</div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#DC2626] mt-0.5">
                      {toPersianDigits(nonConforming)} مورد
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 p-3">
                    <div className="text-xs text-[#64748B]">بازرسی نشده</div>
                    <div className="font-mono tabular-nums text-base font-bold text-[#D97706] mt-0.5">
                      {toPersianDigits(notInspected)} مورد
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
              {selectedResponses.map((r, idx) => (
                <div key={r.id} className="p-4 space-y-2 bg-white dark:bg-slate-900">
                  <div className="flex items-start justify-between gap-3 text-xs">
                    <span className="font-medium text-[#172033] dark:text-slate-100 leading-relaxed">
                      {toPersianDigits(idx + 1)}. {r.question}
                    </span>
                    <StatusBadge
                      tone={
                        r.result === 'conforming'
                          ? 'success'
                          : r.result === 'non_conforming'
                          ? 'danger'
                          : r.result === 'not_applicable'
                          ? 'neutral'
                          : 'warning'
                      }
                      label={CHECKLIST_RESULT_LABELS[r.result]}
                    />
                  </div>
                  {r.comment && (
                    <p className="text-xs text-[#64748B] dark:text-slate-400">{r.comment}</p>
                  )}
                  {r.linked_finding_id && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInsp(null);
                        setActiveRoute('findings');
                      }}
                      className="text-xs font-medium text-[#2563EB] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      مشاهده یافته مرتبط در ماژول یافته‌ها
                    </button>
                  )}
                  {r.photo_data_url && (
                    <EvidenceImagePreview
                      src={r.photo_data_url}
                      alt="مستند بازرسی"
                      className="mt-2 max-h-44 rounded-lg border border-[#E2E8F0] dark:border-slate-700"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
