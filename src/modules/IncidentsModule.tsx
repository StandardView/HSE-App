import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Eye,
  Lock,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { Incident, IncidentType } from '../types/hse';
import {
  canManageAssetsAndRisks,
  canViewConfidentialIncidents,
  INCIDENT_TYPE_LABELS,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { exportToCsv } from '../utils/exportUtils';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { getIncidentStatusBadgeMeta, StatusBadge } from '../components/ui/StatusBadge';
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

const INCIDENT_STATUS_LABELS: Record<Incident['status'], string> = {
  reported: 'گزارش‌شده',
  investigating: 'در حال ریشه‌یابی',
  action_required: 'نیازمند اقدام اصلاحی',
  closed: 'بسته شده',
};

export const IncidentsModule: React.FC = () => {
  const {
    snapshot,
    currentUser,
    createIncident,
    updateIncident,
    createCorrectiveAction,
    showToast,
  } = useHse();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [showNew, setShowNew] = useState(false);

  // New incident form
  const [iType, setIType] = useState<IncidentType>('near_miss');
  const [iTitle, setITitle] = useState('');
  const [iDesc, setIDesc] = useState('');
  const [iImm, setIImm] = useState('');
  const [iInv, setIInv] = useState('');
  const [iRoot, setIRoot] = useState('');
  const [iSens, setISens] = useState('');
  const [iConf, setIConf] = useState(false);
  const [iLoc, setILoc] = useState(snapshot.locations[0]?.id || '');
  const [iDept, setIDept] = useState(snapshot.departments[0]?.id || '');

  // Linked CAPA inside incident detail
  const [caDesc, setCaDesc] = useState('');
  const [caDue, setCaDue] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

  const canSeeSensitive = currentUser ? canViewConfidentialIncidents(currentUser.role) : false;
  const canEdit = currentUser ? canManageAssetsAndRisks(currentUser.role) : false;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.incidents.filter((inc) => {
      if (typeFilter !== 'all' && inc.incident_type !== typeFilter) return false;
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      // Confidential records visible only to HSE team or original reporter
      if (inc.is_confidential && !canSeeSensitive && inc.reported_by !== currentUser?.id) {
        return false;
      }
      if (
        q &&
        !inc.code.toLowerCase().includes(q) &&
        !inc.title.toLowerCase().includes(q) &&
        !inc.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [snapshot.incidents, typeFilter, statusFilter, search, canSeeSensitive, currentUser?.id]);

  useEffect(() => {
    setPage(1);
  }, [typeFilter, statusFilter, search]);

  const paginatedIncidents = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const activeIncident = useMemo(
    () => (selected ? snapshot.incidents.find((i) => i.id === selected.id) || null : null),
    [selected, snapshot.incidents]
  );

  const hasFilters = search.trim() !== '' || typeFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setStatusFilter('all');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await createIncident({
        incidentType: iType,
        occurredAt: new Date().toISOString(),
        locationId: iLoc,
        departmentId: iDept,
        title: iTitle,
        description: iDesc,
        immediateAction: iImm,
        investigationFindings: iInv,
        rootCause: iRoot,
        sensitiveNotes: iSens,
        isConfidential: iConf,
      });
      setITitle('');
      setIDesc('');
      setIImm('');
      setISens('');
      setShowNew(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleAddAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeIncident || !caDesc.trim()) return;
    try {
      await createCorrectiveAction({
        findingId: null,
        incidentId: activeIncident.id,
        departmentId: activeIncident.department_id,
        assignedTo: snapshot.users.find((u) => u.department_id === activeIncident.department_id)?.id || currentUser?.id || '',
        actionType: 'corrective',
        description: caDesc,
        preventiveMeasure: 'بازآموزی ایمنی و کنترل مهندسی مرتبط با حادثه',
        dueDate: new Date(caDue).toISOString(),
      });
      setCaDesc('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleExport = () => {
    exportToCsv(
      'hotel-araz-incidents.csv',
      ['کد', 'نوع رویداد', 'عنوان', 'تاریخ وقوع', 'واحد', 'موقعیت', 'علت ریشه‌ای', 'وضعیت'],
      filtered.map((inc) => [
        inc.code,
        INCIDENT_TYPE_LABELS[inc.incident_type],
        inc.title,
        formatJalaliDate(inc.occurred_at, true),
        snapshot.departments.find((d) => d.id === inc.department_id)?.name || '',
        snapshot.locations.find((l) => l.id === inc.location_id)?.name || '',
        inc.root_cause,
        INCIDENT_STATUS_LABELS[inc.status],
      ]),
      snapshot.organization.is_demo
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="حوادث و شبه‌حوادث (Incidents & Near Miss)"
        description="ثبت حوادث و شبه‌حوادث، مستندسازی اقدام فوری، تحلیل علت ریشه‌ای و حفاظت از اطلاعات محرمانه پزشکی"
        actions={
          <>
            <button type="button" onClick={handleExport} className={UI_BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            <button type="button" onClick={() => setShowNew(true)} className={UI_BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              <span>گزارش حادثه / شبه‌حادثه</span>
            </button>
          </>
        }
      />

      {/* Filter Card */}
      <div className={`${UI_CARD} p-4`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className={UI_LABEL_CLASS}>جستجو</label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="جستجوی کد یا عنوان رویداد..."
                className={`${UI_FILTER_INPUT_CLASS} pr-9`}
              />
            </div>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>نوع رویداد</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={UI_FILTER_INPUT_CLASS}
            >
              <option value="all">همه رویدادها و شبه‌حوادث ({toPersianDigits(filtered.length)})</option>
              {Object.entries(INCIDENT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>وضعیت پرونده</label>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={UI_FILTER_INPUT_CLASS}
              >
                <option value="all">همه وضعیت‌ها</option>
                {Object.entries(INCIDENT_STATUS_LABELS).map(([k, v]) => (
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

      {/* Table & Mobile Cards */}
      <div className={UI_TABLE_CONTAINER}>
        {filtered.length === 0 ? (
          <EmptyState
            icon={Activity}
            title="حادثه یا شبه‌حادثه‌ای با این فیلترها یافت نشد"
            description="فیلترهای جستجو را بازنشانی کنید یا یک رویداد جدید گزارش دهید."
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
                    <th className={UI_TABLE_TH}>نوع رویداد</th>
                    <th className={UI_TABLE_TH}>عنوان رویداد</th>
                    <th className={UI_TABLE_TH}>تاریخ وقوع</th>
                    <th className={UI_TABLE_TH}>واحد / موقعیت</th>
                    <th className={UI_TABLE_TH}>وضعیت</th>
                    <th className={`${UI_TABLE_TH} text-center`}>پرونده</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {paginatedIncidents.map((inc) => {
                    const dept = snapshot.departments.find((d) => d.id === inc.department_id);
                    const loc = snapshot.locations.find((l) => l.id === inc.location_id);
                    const badgeMeta = getIncidentStatusBadgeMeta(inc.status);
                    return (
                      <tr key={inc.id} className={UI_TABLE_ROW}>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                          {inc.code}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {INCIDENT_TYPE_LABELS[inc.incident_type]}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#172033] dark:text-slate-100">
                          <span className="inline-flex items-center gap-1.5">
                            {inc.is_confidential && (
                              <Tooltip label="پرونده محرمانه" position="top">
                                <Lock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                              </Tooltip>
                            )}
                            <span>{inc.title}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {formatJalaliDate(inc.occurred_at, true)}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300">
                          <span className="font-mono text-xs font-medium text-[#172033] dark:text-slate-200">
                            {dept?.code}
                          </span>{' '}
                          · {loc?.name}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            tone={badgeMeta.tone}
                            icon={badgeMeta.icon}
                            label={INCIDENT_STATUS_LABELS[inc.status]}
                          />
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelected(inc)}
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

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {paginatedIncidents.map((inc) => {
                const dept = snapshot.departments.find((d) => d.id === inc.department_id);
                const loc = snapshot.locations.find((l) => l.id === inc.location_id);
                const badgeMeta = getIncidentStatusBadgeMeta(inc.status);
                return (
                  <div key={inc.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono font-semibold text-[#2563EB] flex items-center gap-1.5">
                          <span>{inc.code} · {INCIDENT_TYPE_LABELS[inc.incident_type]}</span>
                          {inc.is_confidential && <Lock className="w-3.5 h-3.5 text-[#D97706]" />}
                        </div>
                        <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                          {inc.title}
                        </h3>
                      </div>
                      <StatusBadge
                        tone={badgeMeta.tone}
                        icon={badgeMeta.icon}
                        label={INCIDENT_STATUS_LABELS[inc.status]}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span>{dept?.code} · {loc?.name}</span>
                      <span className="font-mono tabular-nums">{formatJalaliDate(inc.occurred_at, true)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelected(inc)}
                      className={`w-full ${UI_BTN_SECONDARY}`}
                    >
                      <Eye className="w-4 h-4" />
                      <span>مشاهده پرونده حادثه</span>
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

      {/* Incident Detail Modal */}
      <Modal
        open={Boolean(activeIncident)}
        onClose={() => setSelected(null)}
        title={activeIncident?.title || ''}
        subtitle={activeIncident ? `${activeIncident.code} · ${INCIDENT_TYPE_LABELS[activeIncident.incident_type]}` : ''}
        maxWidthClass="max-w-2xl"
        footer={
          <button type="button" onClick={() => setSelected(null)} className={UI_BTN_SECONDARY}>
            بستن
          </button>
        }
      >
        {activeIncident && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  tone={getIncidentStatusBadgeMeta(activeIncident.status).tone}
                  icon={getIncidentStatusBadgeMeta(activeIncident.status).icon}
                  label={INCIDENT_STATUS_LABELS[activeIncident.status]}
                />
                {activeIncident.is_confidential && (
                  <StatusBadge tone="warning" icon={Lock} label="دارای اطلاعات محرمانه" />
                )}
              </div>
              <span className="font-mono text-[#64748B] dark:text-slate-400">
                زمان وقوع: {formatJalaliDate(activeIncident.occurred_at, true)}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
              <div className="text-[#64748B] dark:text-slate-400 mb-1">شرح حادثه</div>
              <p className="text-sm text-[#172033] dark:text-slate-200 leading-relaxed">
                {activeIncident.description}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
                <div className="text-[#64748B] dark:text-slate-400">اقدام فوری انجام‌شده</div>
                <div className="mt-1 font-medium text-[#172033] dark:text-slate-100">
                  {activeIncident.immediate_action}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
                <div className="text-[#64748B] dark:text-slate-400">علت ریشه‌ای (Root Cause)</div>
                <div className="mt-1 font-medium text-[#172033] dark:text-slate-100">
                  {activeIncident.root_cause || 'در دست بررسی'}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800">
              <div className="text-[#64748B] dark:text-slate-400">یافته‌های بررسی</div>
              <p className="mt-1 text-[#172033] dark:text-slate-200 leading-relaxed">
                {activeIncident.investigation_findings || '—'}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30">
              <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>بخش اطلاعات محرمانه و پزشکی</span>
              </div>
              <p className="mt-1.5 text-[#334155] dark:text-slate-300 leading-relaxed">
                {canSeeSensitive
                  ? activeIncident.sensitive_notes_restricted || 'موردی ثبت نشده است.'
                  : 'دسترسی به جزئیات حساس فردی و پزشکی محدود به تیم مجاز HSE است.'}
              </p>
            </div>

            {canEdit && (
              <div className="space-y-2 pt-1">
                <div className="font-semibold text-[#172033] dark:text-slate-200">تغییر وضعیت پرونده</div>
                <div className="flex flex-wrap gap-2">
                  {(['reported', 'investigating', 'action_required', 'closed'] as Incident['status'][]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => updateIncident(activeIncident.id, { status: st })}
                      className={activeIncident.status === st ? UI_BTN_PRIMARY : UI_BTN_SECONDARY}
                    >
                      {INCIDENT_STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Linked Corrective Actions */}
            <div className="pt-3 space-y-2.5 border-t border-[#EDF1F5] dark:border-slate-800">
              <h4 className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                اقدامات اصلاحی مرتبط با این حادثه
              </h4>
              {snapshot.correctiveActions
                .filter((c) => c.incident_id === activeIncident.id)
                .map((c) => (
                  <div
                    key={c.id}
                    className="p-3 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2"
                  >
                    <span>
                      <strong className="font-mono text-[#2563EB]">{c.code}</strong> · {c.description}
                    </span>
                    <span className="font-mono text-[#64748B] shrink-0">{formatJalaliDate(c.due_date)}</span>
                  </div>
                ))}
              {canEdit && (
                <form onSubmit={handleAddAction} className="flex flex-wrap sm:flex-nowrap gap-2 pt-1">
                  <input
                    type="text"
                    required
                    value={caDesc}
                    onChange={(e) => setCaDesc(e.target.value)}
                    placeholder="ثبت اقدام اصلاحی جدید برای این حادثه..."
                    className={`${UI_INPUT_CLASS} flex-1`}
                  />
                  <input
                    type="date"
                    value={caDue}
                    onChange={(e) => setCaDue(e.target.value)}
                    className={`${UI_INPUT_CLASS} w-full sm:w-40`}
                  />
                  <button type="submit" className={UI_BTN_PRIMARY}>
                    افزودن
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* New Incident Modal */}
      <Modal
        open={showNew}
        onClose={() => setShowNew(false)}
        title="ثبت گزارش حادثه / شبه‌حادثه"
        subtitle="ثبت فوری رویداد ایمنی و اقدامات انجام‌شده در صحنه"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>نوع رویداد</label>
              <select
                value={iType}
                onChange={(e) => setIType(e.target.value as IncidentType)}
                className={UI_INPUT_CLASS}
              >
                {Object.entries(INCIDENT_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>موقعیت</label>
              <select
                value={iLoc}
                onChange={(e) => setILoc(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.locations.filter((l) => l.is_active).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>واحد</label>
              <select
                value={iDept}
                onChange={(e) => setIDept(e.target.value)}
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
              عنوان رویداد <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={iTitle}
              onChange={(e) => setITitle(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="عنوان خلاصه حادثه یا شبه‌حادثه..."
            />
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>
              شرح حادثه <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              rows={2}
              required
              value={iDesc}
              onChange={(e) => setIDesc(e.target.value)}
              placeholder="شرح دقیق وقوع رویداد..."
              className={UI_INPUT_CLASS}
            />
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>
              اقدام فوری انجام‌شده در صحنه <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={iImm}
              onChange={(e) => setIImm(e.target.value)}
              placeholder="اقدام فوری انجام‌شده در صحنه..."
              className={UI_INPUT_CLASS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>یافته‌های اولیه بررسی</label>
              <input
                type="text"
                value={iInv}
                onChange={(e) => setIInv(e.target.value)}
                placeholder="یافته‌های اولیه بررسی..."
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>علت ریشه‌ای احتمالی</label>
              <input
                type="text"
                value={iRoot}
                onChange={(e) => setIRoot(e.target.value)}
                placeholder="علت ریشه‌ای احتمالی..."
                className={UI_INPUT_CLASS}
              />
            </div>
          </div>

          <div className="space-y-2.5 p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-medium text-[#172033] dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={iConf}
                onChange={(e) => setIConf(e.target.checked)}
                className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>دارای اطلاعات محرمانه پزشکی/شخصی (در حالت آفلاین ذخیره نمی‌شود)</span>
            </label>
            {iConf && canSeeSensitive && (
              <input
                type="text"
                value={iSens}
                onChange={(e) => setISens(e.target.value)}
                placeholder="یادداشت محرمانه محدود به تیم HSE..."
                className={UI_INPUT_CLASS}
              />
            )}
            {iConf && !canSeeSensitive && (
              <p className="text-xs text-slate-500">یادداشت‌های پزشکی و اطلاعات حساس فقط توسط اعضای مجاز تیم HSE ثبت می‌شوند.</p>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => setShowNew(false)} className={UI_BTN_SECONDARY}>
              انصراف
            </button>
            <button type="submit" className={UI_BTN_PRIMARY}>
              ثبت گزارش
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
