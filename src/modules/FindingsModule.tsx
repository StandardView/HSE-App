import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  Eye,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { Finding, FindingCategory, FindingStatus, RiskLevel } from '../types/hse';
import {
  canUpdateDepartmentAction,
  canVerifyAndCloseFinding,
  FINDING_CATEGORY_LABELS,
  FINDING_STATUS_LABELS,
  RISK_LEVEL_LABELS,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { compressImageFile } from '../utils/imageCompress';
import { exportToCsv } from '../utils/exportUtils';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { EvidenceImagePreview } from '../components/ui/EvidenceImagePreview';
import { Pagination } from '../components/ui/Pagination';
import {
  getFindingStatusBadgeMeta,
  getRiskLevelBadgeMeta,
  StatusBadge,
} from '../components/ui/StatusBadge';
import { Tooltip } from '../components/ui/Tooltip';
import {
  UI_BTN_DANGER,
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_BTN_SUCCESS,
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

export const FindingsModule: React.FC = () => {
  const {
    snapshot,
    currentUser,
    effectiveOnline,
    createFinding,
    updateFindingStatus,
    createCorrectiveAction,
    updateCorrectiveAction,
    showToast,
  } = useHse();

  const [tab, setTab] = useState<'findings' | 'capa'>('findings');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [catFilter, setCatFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [capaPage, setCapaPage] = useState(1);
  const [selectedFinding, setSelectedFinding] = useState<Finding | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);

  // New finding fields
  const [fTitle, setFTitle] = useState('');
  const [fDesc, setFDesc] = useState('');
  const [fCat, setFCat] = useState<FindingCategory>('unsafe_condition');
  const [fRisk, setFRisk] = useState<RiskLevel>('medium');
  const [fLoc, setFLoc] = useState(snapshot.locations[0]?.id || '');
  const [fDept, setFDept] = useState(snapshot.departments[0]?.id || '');
  const [fResp, setFResp] = useState(snapshot.users[4]?.id || snapshot.users[0]?.id || '');
  const [fDue, setFDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });
  const [fPhoto, setFPhoto] = useState<{ dataUrl: string; sizeKb: number; originalSizeKb: number; width: number; height: number } | null>(null);

  // Status transition note & new CAPA fields inside detail modal
  const [statusNote, setStatusNote] = useState('');
  const [caDesc, setCaDesc] = useState('');
  const [caPrev, setCaPrev] = useState('');
  const [caDue, setCaDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [evidenceDraft, setEvidenceDraft] = useState<Record<string, string>>({});

  const filteredFindings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.findings.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (riskFilter !== 'all' && f.risk_level !== riskFilter) return false;
      if (catFilter !== 'all' && f.category !== catFilter) return false;
      if (q && !f.code.toLowerCase().includes(q) && !f.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [snapshot.findings, search, statusFilter, riskFilter, catFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, riskFilter, catFilter]);

  const paginatedFindings = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredFindings.slice(start, start + PAGE_SIZE);
  }, [filteredFindings, page]);

  const paginatedCapas = useMemo(() => {
    const start = (capaPage - 1) * PAGE_SIZE;
    return snapshot.correctiveActions.slice(start, start + PAGE_SIZE);
  }, [snapshot.correctiveActions, capaPage]);

  const activeFinding = useMemo(
    () => (selectedFinding ? snapshot.findings.find((f) => f.id === selectedFinding.id) || null : null),
    [selectedFinding, snapshot.findings]
  );

  const hasFilters =
    search.trim() !== '' || statusFilter !== 'all' || riskFilter !== 'all' || catFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setRiskFilter('all');
    setCatFilter('all');
  };

  const handleCreateFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createFinding({
        title: fTitle,
        description: fDesc,
        category: fCat,
        riskLevel: fRisk,
        locationId: fLoc,
        departmentId: fDept,
        responsibleId: fResp,
        dueDate: new Date(fDue).toISOString(),
        photoDataUrl: fPhoto?.dataUrl,
        photoSizeKb: fPhoto?.sizeKb,
      });
      setFTitle('');
      setFDesc('');
      setFPhoto(null);
      setShowNewModal(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ثبت یافته');
    }
  };

  const handleFindingTransition = async (next: FindingStatus) => {
    if (!activeFinding) return;
    try {
      await updateFindingStatus(activeFinding.id, next, statusNote);
      setStatusNote('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'عدم مجوز تغییر وضعیت');
    }
  };

  const handleAddCapa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFinding || !caDesc.trim()) return;
    try {
      await createCorrectiveAction({
        findingId: activeFinding.id,
        incidentId: null,
        departmentId: activeFinding.department_id,
        assignedTo: activeFinding.responsible_id,
        actionType: 'corrective',
        description: caDesc,
        preventiveMeasure: caPrev || 'پایش دوره‌ای برای جلوگیری از تکرار',
        dueDate: new Date(caDue).toISOString(),
      });
      setCaDesc('');
      setCaPrev('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ایجاد اقدام اصلاحی');
    }
  };

  const handleExportFindings = () => {
    exportToCsv(
      'hotel-araz-findings.csv',
      ['کد یافته', 'عنوان', 'دسته‌بندی', 'ریسک', 'واحد', 'موقعیت', 'سررسید', 'وضعیت'],
      filteredFindings.map((f) => [
        f.code,
        f.title,
        FINDING_CATEGORY_LABELS[f.category],
        RISK_LEVEL_LABELS[f.risk_level],
        snapshot.departments.find((d) => d.id === f.department_id)?.name || '',
        snapshot.locations.find((l) => l.id === f.location_id)?.name || '',
        formatJalaliDate(f.due_date),
        FINDING_STATUS_LABELS[f.status],
      ]),
      snapshot.organization.is_demo
    );
  };

  const canClose = currentUser ? canVerifyAndCloseFinding(currentUser.role, effectiveOnline) : false;

  const capaStatusLabel = (status: string) =>
    status === 'closed'
      ? 'تکمیل و تایید شده'
      : status === 'overdue'
      ? 'دارای تاخیر'
      : status === 'pending_verification'
      ? 'در انتظار تایید HSE'
      : status === 'in_progress'
      ? 'در حال انجام'
      : 'باز';

  return (
    <div className="space-y-5">
      <PageHeader
        title="یافته‌ها و اقدامات اصلاحی (Findings & CAPA)"
        description="ثبت عدم انطباق‌ها، تخصیص مسئول، پیگیری اقدامات اصلاحی و پیشگیرانه و تایید نهایی مدیر HSE"
        actions={
          <>
            <button type="button" onClick={handleExportFindings} className={UI_BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            <button type="button" onClick={() => setShowNewModal(true)} className={UI_BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>گزارش خطر / یافته جدید</span>
            </button>
          </>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 rounded-xl shadow-2xs">
          <button
            type="button"
            onClick={() => setTab('findings')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
              tab === 'findings'
                ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
            }`}
          >
            یافته‌های ایمنی ({toPersianDigits(snapshot.findings.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('capa')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap transition-colors min-h-[36px] cursor-pointer ${
              tab === 'capa'
                ? 'bg-[#14243A] dark:bg-[#2563EB] text-white shadow-xs'
                : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
            }`}
          >
            اقدامات اصلاحی و پیشگیرانه ({toPersianDigits(snapshot.correctiveActions.length)})
          </button>
        </div>

        {tab === 'findings' && (
          <div className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
            {toPersianDigits(filteredFindings.length)} یافته
          </div>
        )}
      </div>

      {tab === 'findings' && (
        <>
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
                    placeholder="جستجوی کد یا شرح یافته..."
                    className={`${UI_FILTER_INPUT_CLASS} pr-9`}
                  />
                </div>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>دسته‌بندی</label>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className={UI_FILTER_INPUT_CLASS}
                >
                  <option value="all">همه دسته‌بندی‌ها</option>
                  {Object.entries(FINDING_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>سطح ریسک</label>
                <select
                  value={riskFilter}
                  onChange={(e) => setRiskFilter(e.target.value)}
                  className={UI_FILTER_INPUT_CLASS}
                >
                  <option value="all">همه سطوح ریسک</option>
                  {Object.entries(RISK_LEVEL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>وضعیت</label>
                <div className="flex items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={UI_FILTER_INPUT_CLASS}
                  >
                    <option value="all">همه وضعیت‌ها</option>
                    {Object.entries(FINDING_STATUS_LABELS).map(([k, v]) => (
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

          <div className={UI_TABLE_CONTAINER}>
            {filteredFindings.length === 0 ? (
              <EmptyState
                icon={AlertTriangle}
                title="یافته‌ای با این فیلترها وجود ندارد"
                description="برای مشاهده همه یافته‌ها فیلترها را بازنشانی کنید یا یک یافته جدید گزارش دهید."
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
                        <th className={UI_TABLE_TH}>کد</th>
                        <th className={UI_TABLE_TH}>عنوان یافته</th>
                        <th className={UI_TABLE_TH}>دسته‌بندی</th>
                        <th className={UI_TABLE_TH}>سطح ریسک</th>
                        <th className={UI_TABLE_TH}>واحد / موقعیت</th>
                        <th className={UI_TABLE_TH}>سررسید</th>
                        <th className={UI_TABLE_TH}>وضعیت</th>
                        <th className={`${UI_TABLE_TH} text-center`}>عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                      {paginatedFindings.map((f) => {
                        const dept = snapshot.departments.find((d) => d.id === f.department_id);
                        const loc = snapshot.locations.find((l) => l.id === f.location_id);
                        const riskMeta = getRiskLevelBadgeMeta(f.risk_level);
                        const stMeta = getFindingStatusBadgeMeta(f.status);
                        return (
                          <tr key={f.id} className={UI_TABLE_ROW}>
                            <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                              {f.code}
                            </td>
                            <td className="py-3.5 px-4 text-[#172033] dark:text-slate-100 font-medium">
                              {f.title}
                            </td>
                            <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                              {FINDING_CATEGORY_LABELS[f.category]}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusBadge
                                tone={riskMeta.tone}
                                icon={riskMeta.icon}
                                label={RISK_LEVEL_LABELS[f.risk_level]}
                              />
                            </td>
                            <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300">
                              <span className="font-mono text-xs font-medium text-[#172033] dark:text-slate-200">
                                {dept?.code}
                              </span>{' '}
                              · {loc?.name}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap text-[#475569] dark:text-slate-300">
                              {formatJalaliDate(f.due_date)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <StatusBadge
                                tone={stMeta.tone}
                                icon={stMeta.icon}
                                label={FINDING_STATUS_LABELS[f.status]}
                              />
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedFinding(f)}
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
                  {paginatedFindings.map((f) => {
                    const dept = snapshot.departments.find((d) => d.id === f.department_id);
                    const loc = snapshot.locations.find((l) => l.id === f.location_id);
                    const riskMeta = getRiskLevelBadgeMeta(f.risk_level);
                    const stMeta = getFindingStatusBadgeMeta(f.status);
                    return (
                      <div key={f.id} className="p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-mono font-semibold text-[#2563EB]">
                              {f.code} · {FINDING_CATEGORY_LABELS[f.category]}
                            </div>
                            <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                              {f.title}
                            </h3>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            tone={riskMeta.tone}
                            icon={riskMeta.icon}
                            label={RISK_LEVEL_LABELS[f.risk_level]}
                          />
                          <StatusBadge
                            tone={stMeta.tone}
                            icon={stMeta.icon}
                            label={FINDING_STATUS_LABELS[f.status]}
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs text-[#64748B]">
                          <span>{dept?.code} · {loc?.name}</span>
                          <span className="font-mono tabular-nums">سررسید: {formatJalaliDate(f.due_date)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedFinding(f)}
                          className={`w-full ${UI_BTN_SECONDARY}`}
                        >
                          <Eye className="w-4 h-4" />
                          <span>بررسی و مدیریت یافته</span>
                        </button>
                      </div>
                    );
                  })}
                </div>

                <Pagination
                  page={page}
                  pageSize={PAGE_SIZE}
                  totalItems={filteredFindings.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </div>
        </>
      )}

      {tab === 'capa' && (
        <div className={UI_TABLE_CONTAINER}>
          {snapshot.correctiveActions.length === 0 ? (
            <EmptyState
              icon={Check}
              title="اقدام اصلاحی ثبت نشده است"
              description="از داخل پرونده هر یافته یا حادثه می‌توانید اقدام اصلاحی جدید ایجاد کنید."
            />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-[13px] text-right">
                  <thead className={UI_TABLE_THEAD}>
                    <tr>
                      <th className={UI_TABLE_TH}>کد CAPA</th>
                      <th className={UI_TABLE_TH}>شرح اقدام اصلاحی و پیشگیری</th>
                      <th className={UI_TABLE_TH}>واحد / مسئول</th>
                      <th className={UI_TABLE_TH}>سررسید</th>
                      <th className={UI_TABLE_TH}>وضعیت</th>
                      <th className={UI_TABLE_TH}>به‌روزرسانی و تایید</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                    {paginatedCapas.map((ca) => {
                      const dept = snapshot.departments.find((d) => d.id === ca.department_id);
                      const resp = snapshot.users.find((u) => u.id === ca.assigned_to);
                      const canEdit = currentUser
                        ? canUpdateDepartmentAction(currentUser.role, currentUser.department_id, ca.department_id)
                        : false;
                      const badgeTone =
                        ca.status === 'closed'
                          ? 'success'
                          : ca.status === 'overdue'
                          ? 'danger'
                          : ca.status === 'pending_verification'
                          ? 'warning'
                          : 'info';
                      return (
                        <tr key={ca.id} className={UI_TABLE_ROW}>
                          <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                            {ca.code}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[#172033] dark:text-slate-100">{ca.description}</div>
                            <div className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                              پیشگیری: {ca.preventive_measure}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                            {dept?.code} · {resp?.full_name || '—'}
                          </td>
                          <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap text-[#475569] dark:text-slate-300">
                            {formatJalaliDate(ca.due_date)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <StatusBadge tone={badgeTone} label={capaStatusLabel(ca.status)} />
                          </td>
                          <td className="py-3.5 px-4">
                            {canEdit && ca.status !== 'closed' ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <input
                                  type="text"
                                  value={evidenceDraft[ca.id] ?? ca.evidence_note}
                                  onChange={(e) => setEvidenceDraft({ ...evidenceDraft, [ca.id]: e.target.value })}
                                  placeholder="شرح مدرک انجام..."
                                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs w-36"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCorrectiveAction(ca.id, {
                                      status: 'pending_verification',
                                      evidence_note: evidenceDraft[ca.id] || 'اقدام انجام شد',
                                    }).catch((err) => showToast('error', err.message))
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-[#14243A] hover:bg-[#1E3350] text-white text-xs font-medium cursor-pointer"
                                >
                                  ارسال برای تایید
                                </button>
                                {canClose && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateCorrectiveAction(ca.id, {
                                        status: 'closed',
                                        verification_status: 'verified',
                                      }).catch((err) => showToast('error', err.message))
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-medium cursor-pointer"
                                  >
                                    تایید نهایی
                                  </button>
                                )}
                              </div>
                            ) : (
                              <span className="text-xs text-[#64748B]">{ca.evidence_note || '—'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile CAPA Cards */}
              <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
                {paginatedCapas.map((ca) => {
                  const dept = snapshot.departments.find((d) => d.id === ca.department_id);
                  const resp = snapshot.users.find((u) => u.id === ca.assigned_to);
                  const canEdit = currentUser
                    ? canUpdateDepartmentAction(currentUser.role, currentUser.department_id, ca.department_id)
                    : false;
                  const badgeTone =
                    ca.status === 'closed'
                      ? 'success'
                      : ca.status === 'overdue'
                      ? 'danger'
                      : ca.status === 'pending_verification'
                      ? 'warning'
                      : 'info';
                  return (
                    <div key={ca.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#2563EB]">{ca.code}</span>
                        <StatusBadge tone={badgeTone} label={capaStatusLabel(ca.status)} />
                      </div>
                      <div className="text-sm font-semibold text-[#172033] dark:text-slate-100">{ca.description}</div>
                      <div className="text-xs text-[#64748B]">{dept?.code} · {resp?.full_name || '—'} · سررسید {formatJalaliDate(ca.due_date)}</div>
                      {canEdit && ca.status !== 'closed' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <input
                            type="text"
                            value={evidenceDraft[ca.id] ?? ca.evidence_note}
                            onChange={(e) => setEvidenceDraft({ ...evidenceDraft, [ca.id]: e.target.value })}
                            placeholder="شرح مدرک انجام..."
                            className={`${UI_INPUT_CLASS} flex-1 min-w-[140px]`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateCorrectiveAction(ca.id, {
                                status: 'pending_verification',
                                evidence_note: evidenceDraft[ca.id] || 'اقدام انجام شد',
                              }).catch((err) => showToast('error', err.message))
                            }
                            className={UI_BTN_NAVY}
                          >
                            ارسال برای تایید
                          </button>
                          {canClose && (
                            <button
                              type="button"
                              onClick={() =>
                                updateCorrectiveAction(ca.id, {
                                  status: 'closed',
                                  verification_status: 'verified',
                                }).catch((err) => showToast('error', err.message))
                              }
                              className={UI_BTN_SUCCESS}
                            >
                              تایید نهایی
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <Pagination
                page={capaPage}
                pageSize={PAGE_SIZE}
                totalItems={snapshot.correctiveActions.length}
                onPageChange={setCapaPage}
              />
            </>
          )}
        </div>
      )}

      {/* Finding Detail & Workflow Modal */}
      <Modal
        open={Boolean(activeFinding)}
        onClose={() => setSelectedFinding(null)}
        title={activeFinding?.title || ''}
        subtitle={activeFinding ? `${activeFinding.code} · ${FINDING_STATUS_LABELS[activeFinding.status]}` : ''}
        maxWidthClass="max-w-3xl"
        footer={
          <button type="button" onClick={() => setSelectedFinding(null)} className={UI_BTN_SECONDARY}>
            بستن
          </button>
        }
      >
        {activeFinding && (
          <div className="space-y-5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                tone={getRiskLevelBadgeMeta(activeFinding.risk_level).tone}
                icon={getRiskLevelBadgeMeta(activeFinding.risk_level).icon}
                label={`سطح ریسک: ${RISK_LEVEL_LABELS[activeFinding.risk_level]}`}
              />
              <StatusBadge
                tone={getFindingStatusBadgeMeta(activeFinding.status).tone}
                icon={getFindingStatusBadgeMeta(activeFinding.status).icon}
                label={FINDING_STATUS_LABELS[activeFinding.status]}
              />
            </div>

            <p className="text-sm text-[#334155] dark:text-slate-300 leading-relaxed">
              {activeFinding.description}
            </p>

            {activeFinding.photo_data_url && (
              <EvidenceImagePreview
                src={activeFinding.photo_data_url}
                alt="مستند یافته"
                className="max-h-52 rounded-xl border border-[#E2E8F0] dark:border-slate-700"
              />
            )}

            {/* Workflow transitions */}
            <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 space-y-3">
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                تغییر وضعیت در گردش کار
              </div>
              <input
                type="text"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="توضیح تغییر وضعیت یا دلیل بازگشایی..."
                className={UI_INPUT_CLASS}
              />
              <div className="flex flex-wrap gap-2">
                {(['assigned', 'in_progress', 'pending_verification', 'reopened'] as FindingStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleFindingTransition(st)}
                    className={UI_BTN_SECONDARY}
                  >
                    {FINDING_STATUS_LABELS[st]}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!canClose}
                  onClick={() => handleFindingTransition('closed')}
                  title={canClose ? 'تایید و بستن نهایی' : 'فقط مدیر HSE در حالت آنلاین مجاز به بستن نهایی است'}
                  className={UI_BTN_SUCCESS}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>تایید و بستن نهایی (مدیر HSE آنلاین)</span>
                </button>
                <button
                  type="button"
                  disabled={!canClose}
                  onClick={() => handleFindingTransition('rejected')}
                  className={UI_BTN_DANGER}
                >
                  رد کردن (مدیر HSE)
                </button>
              </div>
            </div>

            {/* Linked CAPA */}
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                اقدامات اصلاحی مرتبط
              </h4>
              {snapshot.correctiveActions
                .filter((c) => c.finding_id === activeFinding.id)
                .map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl border border-[#E2E8F0] dark:border-slate-800 flex items-center justify-between gap-2 bg-white dark:bg-slate-900"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#2563EB]">{c.code}</span> · {c.description}
                    </div>
                    <span className="font-mono text-[#64748B] shrink-0">{formatJalaliDate(c.due_date)}</span>
                  </div>
                ))}

              <form onSubmit={handleAddCapa} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <input
                  type="text"
                  required
                  value={caDesc}
                  onChange={(e) => setCaDesc(e.target.value)}
                  placeholder="اقدام اصلاحی جدید..."
                  className={UI_INPUT_CLASS}
                />
                <input
                  type="text"
                  value={caPrev}
                  onChange={(e) => setCaPrev(e.target.value)}
                  placeholder="اقدام پیشگیرانه..."
                  className={UI_INPUT_CLASS}
                />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={caDue}
                    onChange={(e) => setCaDue(e.target.value)}
                    className={`${UI_INPUT_CLASS} flex-1`}
                  />
                  <button type="submit" className={UI_BTN_PRIMARY}>
                    افزودن
                  </button>
                </div>
              </form>
            </div>

            {/* Status Change History */}
            <div>
              <h4 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mb-2">
                تاریخچه تغییرات وضعیت
              </h4>
              <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
                {activeFinding.status_history.map((h, i) => (
                  <div key={i} className="p-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900">
                    <div>
                      <span className="font-semibold text-[#172033] dark:text-slate-100">{h.changed_by}</span>:{' '}
                      {h.from ? FINDING_STATUS_LABELS[h.from] : 'ثبت اولیه'} ←{' '}
                      <span className="font-medium text-[#2563EB]">{FINDING_STATUS_LABELS[h.to]}</span>
                      {h.note && <span className="text-[#64748B]"> ({h.note})</span>}
                    </div>
                    <span className="font-mono text-[#64748B] shrink-0">
                      {formatJalaliDate(h.changed_at, true)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* New Finding Modal */}
      <Modal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        title="گزارش یافته / خطر ایمنی جدید"
        subtitle="ثبت عدم انطباق یا شرایط ناایمن برای پیگیری و اقدام اصلاحی"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateFinding} className="space-y-4">
          <div>
            <label className={UI_LABEL_CLASS}>
              عنوان یافته <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="شرح کوتاه عنوان یافته..."
            />
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>
              شرح کامل <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={3}
              required
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="جزئیات شرایط ناایمن مشاهده‌شده..."
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>دسته‌بندی</label>
              <select
                value={fCat}
                onChange={(e) => setFCat(e.target.value as FindingCategory)}
                className={UI_INPUT_CLASS}
              >
                {Object.entries(FINDING_CATEGORY_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>سطح ریسک</label>
              <select
                value={fRisk}
                onChange={(e) => setFRisk(e.target.value as RiskLevel)}
                className={UI_INPUT_CLASS}
              >
                {Object.entries(RISK_LEVEL_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>موقعیت مکانی</label>
              <select
                value={fLoc}
                onChange={(e) => setFLoc(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.locations.filter((l) => l.is_active).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>واحد مسئول</label>
              <select
                value={fDept}
                onChange={(e) => setFDept(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>فرد مسئول</label>
              <select
                value={fResp}
                onChange={(e) => setFResp(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.users.map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>مهلت اقدام</label>
              <input
                type="date"
                value={fDue}
                onChange={(e) => setFDue(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
          </div>

          <label className={`${UI_BTN_SECONDARY} cursor-pointer w-full justify-start`}>
            <Camera className="w-4 h-4 text-[#2563EB]" />
            <span>
              {fPhoto
                ? `تصویر فشرده پیوست شد (${toPersianDigits(fPhoto.originalSizeKb)} → ${toPersianDigits(fPhoto.sizeKb)} KB)`
                : 'پیوست تصویر مستند (حداکثر ۲MB؛ کیفیت ۸۸٪ و ضلع ۱۹۲۰px)'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/webp,image/png"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const res = await compressImageFile(file, Math.max(snapshot.organization.max_attachment_kb, 2048), 1920);
                  setFPhoto({ dataUrl: res.dataUrl, sizeKb: res.sizeKb, originalSizeKb: res.originalSizeKb, width: res.width, height: res.height });
                } catch (err) {
                  showToast('error', err instanceof Error ? err.message : 'خطا');
                }
              }}
            />
          </label>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => setShowNewModal(false)} className={UI_BTN_SECONDARY}>
              انصراف
            </button>
            <button type="submit" className={UI_BTN_PRIMARY}>
              ثبت یافته
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
