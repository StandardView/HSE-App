import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpLeft,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck,
  Filter,
  Package,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import {
  BreakdownListCard,
  type ChartDatum,
  HorizontalBarChart,
  TrendLineChart,
} from '../components/charts/HseCharts';
import { classifyRiskScore } from '../services/permissions';
import { getJalaliMonthKey, toPersianDigits } from '../utils/jalali';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { StatusBadge } from '../components/ui/StatusBadge';
import {
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_LABEL_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

export const DashboardModule: React.FC = () => {
  const { snapshot, setActiveRoute } = useHse();

  const [dateWindow, setDateWindow] = useState<'all' | '7' | '30' | '90'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [locFilter, setLocFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const cutoffTime = useMemo(() => {
    if (dateWindow === 'all') return 0;
    const d = new Date();
    d.setDate(d.getDate() - Number(dateWindow));
    return d.getTime();
  }, [dateWindow]);

  const inWindow = (iso: string) => (cutoffTime === 0 ? true : new Date(iso).getTime() >= cutoffTime);

  const filteredInspections = useMemo(
    () =>
      snapshot.inspections.filter((i) => {
        if (!inWindow(i.scheduled_date)) return false;
        if (deptFilter !== 'all' && i.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && i.location_id !== locFilter) return false;
        if (statusFilter !== 'all' && i.status !== statusFilter) return false;
        return true;
      }),
    [snapshot.inspections, cutoffTime, deptFilter, locFilter, statusFilter]
  );

  const filteredFindings = useMemo(
    () =>
      snapshot.findings.filter((f) => {
        if (!inWindow(f.created_at)) return false;
        if (deptFilter !== 'all' && f.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && f.location_id !== locFilter) return false;
        return true;
      }),
    [snapshot.findings, cutoffTime, deptFilter, locFilter]
  );

  const filteredActions = useMemo(
    () =>
      snapshot.correctiveActions.filter((a) => {
        if (!inWindow(a.created_at)) return false;
        if (deptFilter !== 'all' && a.department_id !== deptFilter) return false;
        return true;
      }),
    [snapshot.correctiveActions, cutoffTime, deptFilter]
  );

  const filteredAssets = useMemo(
    () =>
      snapshot.assets.filter((a) => {
        if (deptFilter !== 'all' && a.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && a.location_id !== locFilter) return false;
        return true;
      }),
    [snapshot.assets, deptFilter, locFilter]
  );

  const filteredPermits = useMemo(
    () =>
      snapshot.permits.filter((p) => {
        if (!inWindow(p.start_time)) return false;
        if (deptFilter !== 'all' && p.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && p.location_id !== locFilter) return false;
        return true;
      }),
    [snapshot.permits, cutoffTime, deptFilter, locFilter]
  );

  const filteredIncidents = useMemo(
    () =>
      snapshot.incidents.filter((inc) => {
        if (!inWindow(inc.occurred_at)) return false;
        if (deptFilter !== 'all' && inc.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && inc.location_id !== locFilter) return false;
        return true;
      }),
    [snapshot.incidents, cutoffTime, deptFilter, locFilter]
  );

  const filteredRisks = useMemo(
    () =>
      snapshot.riskAssessments.filter((r) => {
        if (deptFilter !== 'all' && r.department_id !== deptFilter) return false;
        if (locFilter !== 'all' && r.location_id !== locFilter) return false;
        return true;
      }),
    [snapshot.riskAssessments, deptFilter, locFilter]
  );

  // Real computed KPIs (preserved 100%)
  const totalInspections = filteredInspections.length;
  const completedInspections = filteredInspections.filter((i) => i.status === 'completed').length;
  const inspectionCompletionPct =
    totalInspections > 0 ? Math.round((completedInspections / totalInspections) * 100) : 0;

  const totalFindings = filteredFindings.length;
  const openFindings = filteredFindings.filter((f) => !['closed', 'rejected'].includes(f.status)).length;
  const highRiskFindings = filteredFindings.filter(
    (f) => !['closed', 'rejected'].includes(f.status) && (f.risk_level === 'high' || f.risk_level === 'critical')
  ).length;

  const nowMs = Date.now();
  const overdueActions = filteredActions.filter(
    (a) => a.status !== 'closed' && (a.status === 'overdue' || new Date(a.due_date).getTime() < nowMs)
  ).length;
  const closedActions = filteredActions.filter((a) => a.status === 'closed').length;
  const actionCompletionPct =
    filteredActions.length > 0 ? Math.round((closedActions / filteredActions.length) * 100) : 0;

  const totalAssets = filteredAssets.length;
  const assetsRequiringInspection = filteredAssets.filter(
    (a) => a.status === 'due_soon' || a.status === 'overdue' || a.status === 'defective'
  ).length;

  const activePermits = filteredPermits.filter((p) => p.status === 'active').length;
  const totalIncidents = filteredIncidents.length;

  const hasActiveFilters =
    dateWindow !== 'all' || deptFilter !== 'all' || locFilter !== 'all' || statusFilter !== 'all';

  // Charts computed strictly from filtered DB records
  const monthlyInspectionTrend: ChartDatum[] = useMemo(() => {
    const map = new Map<string, { label: string; sortValue: number; total: number; completed: number }>();
    for (const insp of filteredInspections) {
      const m = getJalaliMonthKey(insp.scheduled_date);
      const entry = map.get(m.key) || { label: m.label, sortValue: m.sortValue, total: 0, completed: 0 };
      entry.total += 1;
      if (insp.status === 'completed') entry.completed += 1;
      map.set(m.key, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.sortValue - b.sortValue)
      .map((m) => ({ label: m.label, value: m.total, secondaryValue: m.completed }));
  }, [filteredInspections]);

  const monthlyIncidentTrend: ChartDatum[] = useMemo(() => {
    const map = new Map<string, { label: string; sortValue: number; count: number; nearMiss: number }>();
    for (const inc of filteredIncidents) {
      const m = getJalaliMonthKey(inc.occurred_at);
      const entry = map.get(m.key) || { label: m.label, sortValue: m.sortValue, count: 0, nearMiss: 0 };
      entry.count += 1;
      if (inc.incident_type === 'near_miss') entry.nearMiss += 1;
      map.set(m.key, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => a.sortValue - b.sortValue)
      .map((m) => ({ label: m.label, value: m.count, secondaryValue: m.nearMiss }));
  }, [filteredIncidents]);

  const findingsBySeverity: ChartDatum[] = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of filteredFindings) counts[f.risk_level] += 1;
    return [
      { label: 'بحرانی (Critical)', value: counts.critical, color: '#DC2626' },
      { label: 'بالا (High)', value: counts.high, color: '#EA580C' },
      { label: 'متوسط (Medium)', value: counts.medium, color: '#D97706' },
      { label: 'کم (Low)', value: counts.low, color: '#16A34A' },
    ];
  }, [filteredFindings]);

  const findingsByDepartment: ChartDatum[] = useMemo(() => {
    return snapshot.departments
      .map((d) => ({
        label: d.name,
        value: filteredFindings.filter((f) => f.department_id === d.id).length,
        color: '#2563EB',
      }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [filteredFindings, snapshot.departments]);

  const inspectionCompletionByDept: ChartDatum[] = useMemo(() => {
    return snapshot.departments
      .map((d) => {
        const list = filteredInspections.filter((i) => i.department_id === d.id);
        const comp = list.filter((i) => i.status === 'completed').length;
        const pct = list.length > 0 ? Math.round((comp / list.length) * 100) : 0;
        return { label: d.name, value: pct, color: pct >= 80 ? '#16A34A' : '#D97706', count: list.length };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.value - a.value);
  }, [filteredInspections, snapshot.departments]);

  const actionsByStatus: ChartDatum[] = useMemo(() => {
    return [
      { label: 'بسته شده (تایید نهایی)', value: filteredActions.filter((a) => a.status === 'closed').length, color: '#16A34A' },
      { label: 'در حال انجام', value: filteredActions.filter((a) => a.status === 'in_progress').length, color: '#2563EB' },
      { label: 'در انتظار تایید HSE', value: filteredActions.filter((a) => a.status === 'pending_verification').length, color: '#0284C7' },
      { label: 'باز', value: filteredActions.filter((a) => a.status === 'open').length, color: '#D97706' },
      { label: 'دارای تاخیر (Overdue)', value: filteredActions.filter((a) => a.status === 'overdue').length, color: '#DC2626' },
    ];
  }, [filteredActions]);

  const assetStatusDist: ChartDatum[] = useMemo(() => {
    return [
      { label: 'عملیاتی و سالم', value: filteredAssets.filter((a) => a.status === 'operational').length, color: '#16A34A' },
      { label: 'نزدیک سررسید بازرسی', value: filteredAssets.filter((a) => a.status === 'due_soon').length, color: '#D97706' },
      { label: 'تاخیر در بازرسی', value: filteredAssets.filter((a) => a.status === 'overdue').length, color: '#EA580C' },
      { label: 'معیوب / خارج از سرویس', value: filteredAssets.filter((a) => a.status === 'defective').length, color: '#DC2626' },
    ];
  }, [filteredAssets]);

  const riskDist: ChartDatum[] = useMemo(() => {
    const counts = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const r of filteredRisks) {
      const band = classifyRiskScore(r.residual_score, snapshot.riskConfig);
      counts[band.level] += 1;
    }
    return [
      { label: 'ریسک باقیمانده بحرانی', value: counts.critical, color: '#DC2626' },
      { label: 'ریسک باقیمانده بالا', value: counts.high, color: '#EA580C' },
      { label: 'ریسک باقیمانده متوسط', value: counts.medium, color: '#D97706' },
      { label: 'ریسک باقیمانده کم', value: counts.low, color: '#16A34A' },
    ];
  }, [filteredRisks, snapshot.riskConfig]);

  const deptPerformanceRows = useMemo(() => {
    return snapshot.departments.map((d) => {
      const deptInsps = filteredInspections.filter((i) => i.department_id === d.id);
      const deptComp = deptInsps.filter((i) => i.status === 'completed').length;
      const deptOpenFnd = filteredFindings.filter((f) => f.department_id === d.id && f.status !== 'closed').length;
      const deptOverdueCa = filteredActions.filter(
        (a) => a.department_id === d.id && a.status !== 'closed' && (a.status === 'overdue' || new Date(a.due_date).getTime() < nowMs)
      ).length;
      const deptAssetsDue = filteredAssets.filter(
        (a) => a.department_id === d.id && ['due_soon', 'overdue', 'defective'].includes(a.status)
      ).length;
      return {
        dept: d,
        inspTotal: deptInsps.length,
        inspPct: deptInsps.length > 0 ? Math.round((deptComp / deptInsps.length) * 100) : 0,
        openFindings: deptOpenFnd,
        overdueCapa: deptOverdueCa,
        assetsDue: deptAssetsDue,
      };
    });
  }, [snapshot.departments, filteredInspections, filteredFindings, filteredActions, filteredAssets, nowMs]);

  const resetFilters = () => {
    setDateWindow('all');
    setDeptFilter('all');
    setLocFilter('all');
    setStatusFilter('all');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="داشبورد مدیریت HSE هتل آراز"
        description="پایش یکپارچه شاخص‌های ایمنی، بهداشت، محیط زیست، بازرسی‌ها و اقدامات اصلاحی (CAPA)"
        actions={
          hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className={UI_BTN_SECONDARY}
            >
              <RotateCcw className="w-4 h-4" />
              <span>حذف فیلترهای فعال</span>
            </button>
          ) : undefined
        }
      />

      {/* Compact Analytical Filter Toolbar */}
      <section className={`${UI_CARD} p-4`} aria-label="فیلترهای داشبورد">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#172033] dark:text-slate-200 mb-3">
          <Filter className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>فیلتر تحلیلی داده‌ها</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className={UI_LABEL_CLASS}>بازه زمانی</label>
            <select
              value={dateWindow}
              onChange={(e) => setDateWindow(e.target.value as 'all' | '7' | '30' | '90')}
              className={UI_FILTER_INPUT_CLASS}
            >
              <option value="all">کل سوابق</option>
              <option value="7">۷ روز گذشته</option>
              <option value="30">۳۰ روز گذشته</option>
              <option value="90">۹۰ روز گذشته</option>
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
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>موقعیت مکانی</label>
            <select
              value={locFilter}
              onChange={(e) => setLocFilter(e.target.value)}
              className={UI_FILTER_INPUT_CLASS}
            >
              <option value="all">همه بخش‌های هتل</option>
              {snapshot.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>وضعیت بازرسی</label>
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
            </select>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className={`w-full ${UI_BTN_SECONDARY}`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>بازنشانی فیلترها</span>
          </button>
        </div>
      </section>

      {/* Primary KPI Overview Grid (6 KPIs, balanced 3-col layout) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="شاخص‌های کلیدی عملکرد">
        {/* KPI 1: Total Inspections */}
        <button
          type="button"
          onClick={() => setActiveRoute('inspections')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              کل بازرسی‌ها (Inspections)
            </span>
            <span className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[30px] font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100 leading-none">
              {toPersianDigits(totalInspections)}
            </span>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#16A34A] dark:text-emerald-400 tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              تکمیل: {toPersianDigits(inspectionCompletionPct)}٪
            </span>
            <span className="text-[#64748B] dark:text-slate-400 tabular-nums">
              {toPersianDigits(completedInspections)} مورد تکمیل‌شده
            </span>
          </div>
        </button>

        {/* KPI 2: Open / Total Findings */}
        <button
          type="button"
          onClick={() => setActiveRoute('findings')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              یافته‌های باز / کل یافته‌ها
            </span>
            <span className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-100 dark:border-amber-900/60 text-[#D97706] dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="text-[30px] font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100 leading-none">
              {toPersianDigits(openFindings)}{' '}
              <span className="text-base font-medium text-[#64748B] dark:text-slate-400">
                / {toPersianDigits(totalFindings)}
              </span>
            </div>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${
                highRiskFindings > 0
                  ? 'text-[#DC2626] dark:text-red-400'
                  : 'text-[#16A34A] dark:text-emerald-400'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              پرریسک و بحرانی: {toPersianDigits(highRiskFindings)}
            </span>
            <span className="text-[#64748B] dark:text-slate-400">نیازمند پیگیری</span>
          </div>
        </button>

        {/* KPI 3: Overdue Corrective Actions */}
        <button
          type="button"
          onClick={() => setActiveRoute('findings')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              اقدامات اصلاحی معوقه (CAPA)
            </span>
            <span className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 text-[#DC2626] dark:text-red-400 flex items-center justify-center shrink-0">
              <Clock className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`text-[30px] font-bold font-mono tabular-nums leading-none ${
                overdueActions > 0
                  ? 'text-[#DC2626] dark:text-red-400'
                  : 'text-[#172033] dark:text-slate-100'
              }`}
            >
              {toPersianDigits(overdueActions)}
            </span>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#2563EB] dark:text-blue-400 tabular-nums">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              نرخ تکمیل CAPA: {toPersianDigits(actionCompletionPct)}٪
            </span>
            <span className="text-[#64748B] dark:text-slate-400 tabular-nums">
              {toPersianDigits(closedActions)} بسته شده
            </span>
          </div>
        </button>

        {/* KPI 4: Assets Requiring Inspection */}
        <button
          type="button"
          onClick={() => setActiveRoute('assets')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              تجهیزات نیازمند بازرسی (Assets)
            </span>
            <span className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-100 dark:border-amber-900/60 text-[#D97706] dark:text-amber-400 flex items-center justify-center shrink-0">
              <Package className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className={`text-[30px] font-bold font-mono tabular-nums leading-none ${
                assetsRequiringInspection > 0
                  ? 'text-[#D97706] dark:text-amber-400'
                  : 'text-[#172033] dark:text-slate-100'
              }`}
            >
              {toPersianDigits(assetsRequiringInspection)}
            </span>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span className="text-[#475569] dark:text-slate-300 font-medium tabular-nums">
              از مجموع {toPersianDigits(totalAssets)} تجهیز ایمنی
            </span>
            <span className="text-[#64748B] dark:text-slate-400">سررسید / معیوب</span>
          </div>
        </button>

        {/* KPI 5: Active Permits */}
        <button
          type="button"
          onClick={() => setActiveRoute('permits')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              مجوزهای کار فعال (PTW)
            </span>
            <span className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-100 dark:border-emerald-900/60 text-[#16A34A] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileCheck className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[30px] font-bold font-mono tabular-nums text-[#2563EB] dark:text-blue-400 leading-none">
              {toPersianDigits(activePermits)}
            </span>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span className="text-[#475569] dark:text-slate-300 font-medium tabular-nums">
              کل مجوزهای ثبت‌شده: {toPersianDigits(filteredPermits.length)}
            </span>
            <span className="text-[#64748B] dark:text-slate-400">در حال اجرا</span>
          </div>
        </button>

        {/* KPI 6: Incidents and Near Misses */}
        <button
          type="button"
          onClick={() => setActiveRoute('incidents')}
          className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-3 w-full">
            <span className="text-[13px] font-medium text-[#64748B] dark:text-slate-400">
              حوادث و شبه‌حوادث (Near Miss)
            </span>
            <span className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 text-[#14243A] dark:text-slate-200 flex items-center justify-center shrink-0">
              <Activity className="w-[18px] h-[18px]" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[30px] font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100 leading-none">
              {toPersianDigits(totalIncidents)}
            </span>
            <ArrowUpLeft className="w-4 h-4 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 text-xs">
            <span className="text-[#475569] dark:text-slate-300 font-medium tabular-nums">
              ارزیابی ریسک ثبت‌شده: {toPersianDigits(filteredRisks.length)}
            </span>
            <span className="text-[#64748B] dark:text-slate-400">ماتریس ۵×۵</span>
          </div>
        </button>
      </section>

      {/* Main Analytical Trend Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TrendLineChart
          title="روند ماهانه بازرسی‌ها"
          subtitle="مقایسه کل بازرسی‌های برنامه‌ریزی‌شده و تکمیل‌شده"
          data={monthlyInspectionTrend}
          primaryLabel="کل بازرسی‌ها"
          secondaryLabel="تکمیل‌شده"
          primaryColor="#2563EB"
          secondaryColor="#16A34A"
        />
        <TrendLineChart
          title="روند ماهانه حوادث و شبه‌حوادث"
          subtitle="کل رویدادهای ثبت‌شده و سهم شبه‌حوادث (Near Miss)"
          data={monthlyIncidentTrend}
          primaryLabel="کل رویدادها"
          secondaryLabel="شبه‌حادثه"
          primaryColor="#DC2626"
          secondaryColor="#D97706"
        />
      </section>

      {/* Lower-level Operational Breakdown Summaries */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <BreakdownListCard
          title="توزیع یافته‌ها بر اساس شدت ریسک"
          subtitle="تفکیک بحرانی، بالا، متوسط و کم"
          items={findingsBySeverity}
        />
        <BreakdownListCard
          title="وضعیت اقدامات اصلاحی و پیشگیرانه (CAPA)"
          subtitle="نمای کلی پیگیری رفع عدم انطباق‌ها"
          items={actionsByStatus}
        />
        <BreakdownListCard
          title="توزیع وضعیت تجهیزات ایمنی"
          subtitle="سالم، نزدیک سررسید، معوقه و معیوب"
          items={assetStatusDist}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <HorizontalBarChart
          title="یافته‌ها به تفکیک واحد"
          subtitle="تعداد یافته‌های ثبت‌شده در هر بخش هتل"
          data={findingsByDepartment}
          unit="مورد"
        />
        <HorizontalBarChart
          title="نرخ تکمیل بازرسی واحدها"
          subtitle="درصد تحقق برنامه بازرسی هر واحد"
          data={inspectionCompletionByDept}
          unit="٪"
        />
        <BreakdownListCard
          title="توزیع ریسک باقیمانده (ماتریس ۵×۵)"
          subtitle="بر اساس آستانه‌های پیکربندی‌شده"
          items={riskDist}
        />
      </section>

      {/* Department Performance Table (Responsive Desktop Table + Mobile Cards) */}
      <section className={UI_TABLE_CONTAINER}>
        <div className="px-5 py-4 border-b border-[#EDF1F5] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
              عملکرد HSE واحدهای هتل آراز
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              شاخص‌های بازرسی، یافته‌های باز، اقدامات معوقه و وضعیت تجهیزات به تفکیک هر واحد
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-medium text-[#64748B] dark:text-slate-400 bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-lg px-2.5 py-1">
            {toPersianDigits(deptPerformanceRows.length)} واحد فعال
          </span>
        </div>

        {deptPerformanceRows.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="هنوز واحدی در این سازمان ثبت نشده است"
            description="برای مشاهده عملکرد واحدها، از بخش تنظیمات و مدیریت واحدهای سازمانی را تعریف کنید."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] text-right">
                <thead className={UI_TABLE_THEAD}>
                  <tr>
                    <th className={UI_TABLE_TH}>واحد سازمانی</th>
                    <th className={UI_TABLE_TH}>تعداد بازرسی</th>
                    <th className={UI_TABLE_TH}>نرخ تکمیل</th>
                    <th className={UI_TABLE_TH}>یافته‌های باز</th>
                    <th className={UI_TABLE_TH}>اقدامات معوقه</th>
                    <th className={UI_TABLE_TH}>تجهیزات نیازمند رسیدگی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {deptPerformanceRows.map((row) => (
                    <tr key={row.dept.id} className={UI_TABLE_ROW}>
                      <td className="py-3.5 px-4 font-medium text-[#172033] dark:text-slate-100">
                        {row.dept.name}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#475569] dark:text-slate-300">
                        {toPersianDigits(row.inspTotal)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge
                          tone={row.inspPct >= 80 ? 'success' : 'warning'}
                          label={`${toPersianDigits(row.inspPct)}٪`}
                        />
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#172033] dark:text-slate-200">
                        {toPersianDigits(row.openFindings)}
                      </td>
                      <td className="py-3.5 px-4">
                        {row.overdueCapa > 0 ? (
                          <StatusBadge
                            tone="danger"
                            label={`${toPersianDigits(row.overdueCapa)} معوق`}
                          />
                        ) : (
                          <span className="font-mono tabular-nums text-[#64748B] dark:text-slate-400">
                            {toPersianDigits(0)}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-[#475569] dark:text-slate-300">
                        {toPersianDigits(row.assetsDue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {deptPerformanceRows.map((row) => (
                <div key={row.dept.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#172033] dark:text-slate-100">
                      {row.dept.name}
                    </span>
                    <StatusBadge
                      tone={row.inspPct >= 80 ? 'success' : 'warning'}
                      label={`تکمیل ${toPersianDigits(row.inspPct)}٪`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-[#64748B] dark:text-slate-400">
                    <div>
                      بازرسی‌ها:{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-200">
                        {toPersianDigits(row.inspTotal)}
                      </span>
                    </div>
                    <div>
                      یافته‌های باز:{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-200">
                        {toPersianDigits(row.openFindings)}
                      </span>
                    </div>
                    <div>
                      اقدامات معوقه:{' '}
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          row.overdueCapa > 0 ? 'text-[#DC2626]' : 'text-[#172033] dark:text-slate-200'
                        }`}
                      >
                        {toPersianDigits(row.overdueCapa)}
                      </span>
                    </div>
                    <div>
                      تجهیزات سررسید:{' '}
                      <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-200">
                        {toPersianDigits(row.assetsDue)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
