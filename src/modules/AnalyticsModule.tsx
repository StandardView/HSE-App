import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  Filter,
  Info,
  Printer,
  RotateCcw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import {
  adaptSnapshotToAnalyticsDataset,
  ANALYTICS_CATEGORIES,
  ANALYTICS_CATEGORY_MAP,
  buildAnalyticsDemoDataset,
  type AnalyticsCategory,
  type AnalyticsDataset,
} from '../services/analyticsData';
import {
  computeAnalytics,
  type AnalyticsFilters,
  type CategoryDistributionItem,
  type DepartmentCapaStackRow,
  type DepartmentComparisonRow,
  type HeatmapCell,
  type KpiMetricResult,
  type RadarDepartmentMetrics,
  type RiskDistributionItem,
  type TimePeriodPreset,
} from '../services/analyticsEngine';
import { loadSnapshotFromIdb } from '../services/indexedDb';
import { INCIDENT_TYPE_LABELS, RISK_LEVEL_LABELS } from '../services/permissions';
import type { HseDatabaseSnapshot } from '../types/hse';
import { exportToCsv, exportToExcelHtml } from '../utils/exportUtils';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import {
  CategoryDonutChart,
  DepartmentComparisonChart,
  DepartmentRadarChart,
  IncidentTimeHeatMap,
  MultiSeriesLineChart,
  RiskDistributionChart,
  StackedCapaChart,
  type CapaStatusKey,
  type CategoryScopeMode,
  type DeptMetricKey,
} from '../components/charts/AnalyticsCharts';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import {
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_LABEL_CLASS,
} from '../components/ui/styles';

type DataSourceChoice = 'demo' | 'real';

interface DrillDownRow {
  code: string;
  title: string;
  kind: string;
  category: string;
  department: string;
  location: string;
  date: string;
  status: string;
  isDemo: boolean;
}

interface DrillDownState {
  title: string;
  subtitle: string;
  rows: DrillDownRow[];
}

const DEFAULT_FILTERS: AnalyticsFilters = {
  timePeriod: '12m',
  customStart: '',
  customEnd: '',
  departmentId: 'all',
  locationId: 'all',
  category: 'all',
};

const INCIDENT_TREND_SERIES = [
  { key: 'incidents', label: 'حوادث (Incidents)', color: '#DC2626' },
  { key: 'nearMisses', label: 'شبه‌حوادث (Near Miss)', color: '#D97706' },
  { key: 'injuries', label: 'آسیب شغلی (Injury)', color: '#7C3AED' },
  { key: 'propertyDamage', label: 'خسارت مالی (Damage)', color: '#2563EB', dashed: true },
];

const INSPECTION_TREND_SERIES = [
  { key: 'planned', label: 'برنامه‌ریزی‌شده (Planned)', color: '#2563EB' },
  { key: 'completed', label: 'تکمیل‌شده (Completed)', color: '#16A34A' },
  { key: 'missed', label: 'انجام‌نشده (Missed)', color: '#DC2626', dashed: true },
];

const ACTION_STATUS_LABELS: Record<string, string> = {
  open: 'باز (Open)',
  in_progress: 'در حال اقدام',
  inProgress: 'در حال اقدام',
  completed: 'تکمیل‌شده',
  overdue: 'معوقه (Overdue)',
};

const INSPECTION_STATUS_FA: Record<string, string> = {
  completed: 'تکمیل‌شده',
  missed: 'انجام‌نشده (تاخیر)',
  pending: 'در انتظار',
  in_progress: 'در حال انجام',
};

export const AnalyticsModule: React.FC = () => {
  const { snapshot, environment, productionVerified, showToast } = useHse();

  const [dataSource, setDataSource] = useState<DataSourceChoice>(() =>
    environment === 'production' ? 'real' : 'demo'
  );
  const [prodSnapshot, setProdSnapshot] = useState<HseDatabaseSnapshot | null>(null);
  const [filters, setFilters] = useState<AnalyticsFilters>(DEFAULT_FILTERS);
  const [deptMetric, setDeptMetric] = useState<DeptMetricKey>('totalFindings');
  const [donutScope, setDonutScope] = useState<CategoryScopeMode>('combined');
  const [selectedRadarDepts, setSelectedRadarDepts] = useState<string[]>([
    'dept-eng',
    'dept-kit',
    'dept-pool',
  ]);
  const [drillDown, setDrillDown] = useState<DrillDownState | null>(null);

  // Sync default source if user switches environment in top bar
  useEffect(() => {
    setDataSource(environment === 'production' ? 'real' : 'demo');
  }, [environment]);

  // If productionVerified is true while browsing in demo mode, load production snapshot read-only
  useEffect(() => {
    let active = true;
    if (environment === 'production') {
      setProdSnapshot(snapshot);
      return;
    }
    if (productionVerified) {
      loadSnapshotFromIdb('production').then((s) => {
        if (active) setProdSnapshot(s);
      });
    } else {
      setProdSnapshot(null);
    }
    return () => {
      active = false;
    };
  }, [environment, productionVerified, snapshot]);

  // Build isolated Demo 12M dataset OR Real/Snapshot adapter
  const demoDataset = useMemo(() => buildAnalyticsDemoDataset(new Date()), []);

  const activeDataset: AnalyticsDataset = useMemo(() => {
    if (dataSource === 'demo') {
      return demoDataset;
    }
    const targetSnap = environment === 'production' ? snapshot : prodSnapshot || snapshot;
    return adaptSnapshotToAnalyticsDataset(targetSnap, new Date());
  }, [dataSource, demoDataset, environment, prodSnapshot, snapshot]);

  // Ensure selected radar departments remain valid when switching datasets or filtering
  useEffect(() => {
    const availableIds =
      filters.departmentId !== 'all'
        ? [filters.departmentId]
        : activeDataset.departments.map((d) => d.id);

    setSelectedRadarDepts((prev) => {
      const valid = prev.filter((id) => availableIds.includes(id));
      if (valid.length > 0) return valid;
      return availableIds.slice(0, 3);
    });
  }, [activeDataset.departments, filters.departmentId]);

  // Unified Computation Engine: single source of truth for KPIs + all 8 charts
  const analytics = useMemo(
    () => computeAnalytics(activeDataset, filters),
    [activeDataset, filters]
  );

  const deptMap = useMemo(
    () => new Map(activeDataset.departments.map((d) => [d.id, d.name])),
    [activeDataset.departments]
  );
  const locMap = useMemo(
    () => new Map(activeDataset.locations.map((l) => [l.id, l.name])),
    [activeDataset.locations]
  );

  const getDeptName = (id: string) => deptMap.get(id) || '—';
  const getLocName = (id: string) => locMap.get(id) || '—';
  const getCatLabel = (cat: AnalyticsCategory) => ANALYTICS_CATEGORY_MAP[cat]?.label || cat;

  const hasActiveFilters =
    filters.timePeriod !== '12m' ||
    filters.departmentId !== 'all' ||
    filters.locationId !== 'all' ||
    filters.category !== 'all' ||
    Boolean(filters.customStart) ||
    Boolean(filters.customEnd);

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
  };

  const toggleRadarDepartment = (deptId: string) => {
    setSelectedRadarDepts((prev) => {
      if (prev.includes(deptId)) {
        if (prev.length === 1) return prev;
        return prev.filter((id) => id !== deptId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), deptId];
      }
      return [...prev, deptId];
    });
  };

  // Helper converters for Drill-Down Drawer
  const mapIncidentsToRows = (list: typeof analytics.filtered.incidents): DrillDownRow[] =>
    list.map((inc) => ({
      code: inc.code,
      title: inc.title,
      kind: INCIDENT_TYPE_LABELS[inc.incident_type] || inc.incident_type,
      category: getCatLabel(inc.hse_category),
      department: getDeptName(inc.department_id),
      location: getLocName(inc.location_id),
      date: formatJalaliDate(inc.occurred_at, true),
      status: inc.status,
      isDemo: inc.is_demo,
    }));

  const mapFindingsToRows = (list: typeof analytics.filtered.findings): DrillDownRow[] =>
    list.map((f) => ({
      code: f.code,
      title: f.title,
      kind: `ریسک ${RISK_LEVEL_LABELS[f.risk_level]}`,
      category: getCatLabel(f.hse_category),
      department: getDeptName(f.department_id),
      location: getLocName(f.location_id),
      date: formatJalaliDate(f.created_at),
      status: f.status,
      isDemo: f.is_demo,
    }));

  const mapActionsToRows = (list: typeof analytics.filtered.correctiveActions): DrillDownRow[] =>
    list.map((a) => ({
      code: a.code,
      title: `${a.description} (یافته: ${a.finding_code})`,
      kind: 'اقدام اصلاحی (CAPA)',
      category: getCatLabel(a.hse_category),
      department: getDeptName(a.department_id),
      location: getLocName(a.location_id),
      date: `سررسید: ${formatJalaliDate(a.due_date)}`,
      status: ACTION_STATUS_LABELS[a.status] || a.status,
      isDemo: a.is_demo,
    }));

  const mapInspectionsToRows = (list: typeof analytics.filtered.inspections): DrillDownRow[] =>
    list.map((insp) => ({
      code: insp.code,
      title: insp.title,
      kind: insp.compliance_score !== null ? `انطباق ${toPersianDigits(insp.compliance_score)}٪` : 'بازرسی',
      category: getCatLabel(insp.hse_category),
      department: getDeptName(insp.department_id),
      location: getLocName(insp.location_id),
      date: formatJalaliDate(insp.scheduled_date),
      status: INSPECTION_STATUS_FA[insp.status] || insp.status,
      isDemo: insp.is_demo,
    }));

  const mapRisksToRows = (list: typeof analytics.filtered.riskAssessments): DrillDownRow[] =>
    list.map((r) => ({
      code: r.code,
      title: `${r.activity} — ${r.hazard}`,
      kind: `اولیه ${toPersianDigits(r.initial_score)} ← باقیمانده ${toPersianDigits(r.residual_score)}`,
      category: getCatLabel(r.hse_category),
      department: getDeptName(r.department_id),
      location: getLocName(r.location_id),
      date: formatJalaliDate(r.created_at),
      status: RISK_LEVEL_LABELS[r.risk_level],
      isDemo: r.is_demo,
    }));

  const handleKpiClick = (kpi: KpiMetricResult) => {
    switch (kpi.id) {
      case 'total_incidents':
        setDrillDown({
          title: kpi.label,
          subtitle: `${toPersianDigits(kpi.value)} حادثه ثبت‌شده در ${analytics.windowLabel}`,
          rows: mapIncidentsToRows(
            analytics.filtered.incidents.filter((i) => i.incident_type !== 'near_miss')
          ),
        });
        break;
      case 'near_misses':
        setDrillDown({
          title: kpi.label,
          subtitle: `${toPersianDigits(kpi.value)} شبه‌حادثه ثبت‌شده در ${analytics.windowLabel}`,
          rows: mapIncidentsToRows(
            analytics.filtered.incidents.filter((i) => i.incident_type === 'near_miss')
          ),
        });
        break;
      case 'open_findings':
        setDrillDown({
          title: kpi.label,
          subtitle: `${toPersianDigits(kpi.value)} یافته باز در ${analytics.windowLabel}`,
          rows: mapFindingsToRows(
            analytics.filtered.findings.filter((f) => !['closed', 'rejected'].includes(f.status))
          ),
        });
        break;
      case 'overdue_actions':
        setDrillDown({
          title: kpi.label,
          subtitle: `${toPersianDigits(kpi.value)} اقدام اصلاحی معوقه`,
          rows: mapActionsToRows(
            analytics.filtered.correctiveActions.filter((a) => a.status === 'overdue')
          ),
        });
        break;
      case 'inspection_completion_rate':
        setDrillDown({
          title: kpi.label,
          subtitle: `فهرست بازرسی‌های ${analytics.windowLabel}`,
          rows: mapInspectionsToRows(analytics.filtered.inspections),
        });
        break;
      case 'high_critical_risks':
        setDrillDown({
          title: kpi.label,
          subtitle: `${toPersianDigits(kpi.value)} ریسک بالا و بحرانی`,
          rows: mapRisksToRows(
            analytics.filtered.riskAssessments.filter(
              (r) => r.risk_level === 'high' || r.risk_level === 'critical'
            )
          ),
        });
        break;
    }
  };

  // Chart data adapters
  const incidentTrendPoints = useMemo(
    () =>
      analytics.incidentTrend.map((m) => ({
        key: m.monthKey,
        label: m.monthLabel,
        values: {
          incidents: m.incidents,
          nearMisses: m.nearMisses,
          injuries: m.injuries,
          propertyDamage: m.propertyDamage,
        },
      })),
    [analytics.incidentTrend]
  );

  const inspectionTrendPoints = useMemo(
    () =>
      analytics.inspectionTrend.map((m) => ({
        key: m.monthKey,
        label: m.monthLabel,
        values: {
          planned: m.planned,
          completed: m.completed,
          missed: m.missed,
        },
      })),
    [analytics.inspectionTrend]
  );

  // Exports respecting active filters & DEMO DATA state
  const buildExportSummaryTable = () => {
    const headers = ['بخش تحلیلی', 'شاخص / عنوان', 'مقدار فعلی', 'واحد / توضیح'];
    const rows: (string | number)[][] = [
      [
        'اطلاعات گزارش',
        'منبع داده',
        activeDataset.isDemo ? 'DEMO DATA (داده‌های آزمایشی)' : 'REAL OPERATIONAL DATA',
        activeDataset.sourceLabel,
      ],
      [
        'فیلتر فعال',
        'بازه زمانی',
        analytics.windowLabel,
        `${formatJalaliDate(analytics.windowStart)} تا ${formatJalaliDate(analytics.windowEnd)}`,
      ],
      [
        'فیلتر فعال',
        'واحد سازمانی',
        filters.departmentId === 'all' ? 'همه واحدها' : getDeptName(filters.departmentId),
        '',
      ],
      [
        'فیلتر فعال',
        'موقعیت مکانی',
        filters.locationId === 'all' ? 'همه بخش‌ها' : getLocName(filters.locationId),
        '',
      ],
      [
        'فیلتر فعال',
        'دسته‌بندی HSE',
        filters.category === 'all' ? 'همه دسته‌ها' : getCatLabel(filters.category),
        '',
      ],
      ...analytics.kpis.map((k) => [
        'شاخص KPI',
        k.label,
        k.value,
        `${k.unit}${k.comparisonAvailable && k.deltaPct !== null ? ` (تغییر نسبت به دوره قبل: ${k.deltaPct}%)` : ''}`,
      ]),
      ...analytics.incidentTrend.map((m) => [
        'روند ماهانه حوادث',
        m.monthLabel,
        m.total,
        `حادثه: ${m.incidents} | شبه‌حادثه: ${m.nearMisses} | آسیب: ${m.injuries} | خسارت: ${m.propertyDamage}`,
      ]),
      ...analytics.departmentComparison.map((d) => [
        'مقایسه واحدها',
        d.department.name,
        d.totalFindings,
        `یافته باز: ${d.openFindings} | اقدام معوقه: ${d.overdueActions}`,
      ]),
      ...analytics.radarMetrics.map((r) => [
        'امتیاز نرمال‌شده واحد (۰-۱۰۰)',
        r.department.name,
        `${r.inspectionCompletion}% تکمیل بازرسی`,
        `بستن CAPA: ${r.actionClosure}% | انطباق: ${r.checklistCompliance}% | آموزش: ${r.trainingCompletion ?? 'ندارد'}% | کنترل ریسک: ${r.riskControlEffectiveness}%`,
      ]),
    ];
    return { headers, rows };
  };

  const handleExportCsv = () => {
    const { headers, rows } = buildExportSummaryTable();
    const tag = activeDataset.isDemo ? 'DEMO' : 'REAL';
    exportToCsv(`hotel-araz-hse-analytics-${tag}.csv`, headers, rows, activeDataset.isDemo);
    showToast('success', 'فایل CSV گزارش تحلیلی HSE با موفقیت دانلود شد.');
  };

  const handleExportExcel = () => {
    const { headers, rows } = buildExportSummaryTable();
    const tag = activeDataset.isDemo ? 'DEMO' : 'REAL';
    exportToExcelHtml(
      `hotel-araz-hse-analytics-${tag}.xls`,
      `گزارش تحلیلی و آماری HSE هتل آراز (${analytics.windowLabel})`,
      headers,
      rows,
      activeDataset.isDemo
    );
    showToast('success', 'فایل Excel گزارش تحلیلی HSE با موفقیت دانلود شد.');
  };

  const kpiIconMap: Record<KpiMetricResult['id'], { icon: React.FC<{ className?: string }>; box: string }> = {
    total_incidents: {
      icon: Activity,
      box: 'bg-red-50 dark:bg-red-950/60 border-red-100 dark:border-red-900/60 text-[#DC2626] dark:text-red-400',
    },
    near_misses: {
      icon: AlertTriangle,
      box: 'bg-amber-50 dark:bg-amber-950/60 border-amber-100 dark:border-amber-900/60 text-[#D97706] dark:text-amber-400',
    },
    open_findings: {
      icon: Info,
      box: 'bg-blue-50 dark:bg-blue-950/60 border-blue-100 dark:border-blue-900/60 text-[#2563EB] dark:text-blue-400',
    },
    overdue_actions: {
      icon: Clock,
      box: 'bg-red-50 dark:bg-red-950/60 border-red-100 dark:border-red-900/60 text-[#DC2626] dark:text-red-400',
    },
    inspection_completion_rate: {
      icon: ClipboardCheck,
      box: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-100 dark:border-emerald-900/60 text-[#16A34A] dark:text-emerald-400',
    },
    high_critical_risks: {
      icon: ShieldAlert,
      box: 'bg-orange-50 dark:bg-orange-950/60 border-orange-100 dark:border-orange-900/60 text-[#EA580C] dark:text-orange-400',
    },
  };

  return (
    <div className="space-y-6">
      {/* Print-Only Formal Header */}
      <div className="hidden print-only border-b border-slate-300 pb-4 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-[#14243A]">
              گزارش تحلیلی و آماری HSE — هتل آراز نوشهر
            </h1>
            <p className="text-xs text-[#475569] mt-1">
              بازه زمانی: {analytics.windowLabel} ({formatJalaliDate(analytics.windowStart)} تا{' '}
              {formatJalaliDate(analytics.windowEnd)}) · واحد:{' '}
              {filters.departmentId === 'all' ? 'همه واحدها' : getDeptName(filters.departmentId)} ·
              موضوع: {filters.category === 'all' ? 'همه دسته‌ها' : getCatLabel(filters.category)}
            </p>
          </div>
          <div className="text-left text-xs font-mono">
            <div>تاریخ چاپ: {formatJalaliDate(new Date(), true)}</div>
            <div className="font-bold mt-1">
              {activeDataset.isDemo ? 'DEMO DATA — داده‌های آزمایشی' : 'REAL OPERATIONAL DATA'}
            </div>
          </div>
        </div>
      </div>

      {/* Screen Header & Export Actions */}
      <div className="no-print">
        <PageHeader
          title="تحلیل و آمار HSE (HSE Analytics & Statistics)"
          description="تحلیل مدیریتی روند حوادث، عملکرد واحدهای هتل، اقدامات اصلاحی، توزیع ریسک و بازرسی‌ها"
          actions={
            <>
              <button type="button" onClick={handleExportCsv} className={UI_BTN_SECONDARY}>
                <Download className="w-4 h-4" />
                <span>خروجی CSV</span>
              </button>
              <button type="button" onClick={handleExportExcel} className={UI_BTN_SECONDARY}>
                <FileSpreadsheet className="w-4 h-4 text-[#16A34A]" />
                <span>خروجی Excel</span>
              </button>
              <button type="button" onClick={() => window.print()} className={UI_BTN_PRIMARY}>
                <Printer className="w-4 h-4" />
                <span>چاپ / PDF گزارش</span>
              </button>
            </>
          }
        />
      </div>

      {/* Explicit DEMO DATA or REAL DATA Banner */}
      {activeDataset.isDemo ? (
        <div
          role="note"
          className="rounded-xl border border-amber-300/90 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5 text-[#92400E] dark:text-amber-200">
            <span className="rounded-md bg-amber-200/80 dark:bg-amber-900 px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#78350F] dark:text-amber-100 shrink-0">
              DEMO DATA
            </span>
            <span className="leading-relaxed">
              تمامی شاخص‌ها و نمودارهای این صفحه بر اساس{' '}
              <strong>داده‌های آزمایشی و ساختگی ۱۲ ماهه ({activeDataset.sourceLabel})</strong> محاسبه شده‌اند و بیانگر رخدادهای واقعی عملیاتی هتل آراز نیستند.
            </span>
          </div>
          <span className="font-mono tabular-nums text-[11px] text-[#B45309] dark:text-amber-300 shrink-0">
            {toPersianDigits(analytics.filtered.incidents.length)} رویداد ·{' '}
            {toPersianDigits(analytics.filtered.findings.length)} یافته ·{' '}
            {toPersianDigits(analytics.filtered.inspections.length)} بازرسی
          </span>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#15803D] dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              منبع داده فعال: <strong>{activeDataset.sourceLabel}</strong> (رکوردهای عملیاتی ثبت‌شده در سامانه)
            </span>
          </div>
        </div>
      )}

      {/* A. Global Filters */}
      <section className={`no-print ${UI_CARD} p-4`} aria-label="فیلترهای سراسری آمار HSE">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#172033] dark:text-slate-200">
            <Filter className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>فیلترهای سراسری تحلیل</span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازنشانی فیلترها</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className={UI_LABEL_CLASS}>بازه زمانی</label>
            <select
              value={filters.timePeriod}
              onChange={(e) =>
                setFilters((f) => ({ ...f, timePeriod: e.target.value as TimePeriodPreset }))
              }
              className={UI_FILTER_INPUT_CLASS}
              aria-label="فیلتر بازه زمانی"
            >
              <option value="30d">۳۰ روز گذشته</option>
              <option value="3m">۳ ماه گذشته</option>
              <option value="6m">۶ ماه گذشته</option>
              <option value="12m">۱۲ ماه گذشته</option>
              <option value="current_year">سال جاری شمسی</option>
              <option value="custom">بازه سفارشی</option>
            </select>
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>واحد سازمانی</label>
            <select
              value={filters.departmentId}
              onChange={(e) => setFilters((f) => ({ ...f, departmentId: e.target.value }))}
              className={UI_FILTER_INPUT_CLASS}
              aria-label="فیلتر واحد سازمانی"
            >
              <option value="all">همه واحدها</option>
              {activeDataset.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>موقعیت / طبقه</label>
            <select
              value={filters.locationId}
              onChange={(e) => setFilters((f) => ({ ...f, locationId: e.target.value }))}
              className={UI_FILTER_INPUT_CLASS}
              aria-label="فیلتر موقعیت مکانی"
            >
              <option value="all">همه موقعیت‌های هتل</option>
              {activeDataset.locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>دسته‌بندی HSE</label>
            <select
              value={filters.category}
              onChange={(e) =>
                setFilters((f) => ({ ...f, category: e.target.value as 'all' | AnalyticsCategory }))
              }
              className={UI_FILTER_INPUT_CLASS}
              aria-label="فیلتر دسته‌بندی HSE"
            >
              <option value="all">همه دسته‌بندی‌ها</option>
              {ANALYTICS_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={UI_LABEL_CLASS}>منبع داده (Data Source)</label>
            <select
              value={dataSource}
              onChange={(e) => setDataSource(e.target.value as DataSourceChoice)}
              className={UI_FILTER_INPUT_CLASS}
              aria-label="انتخاب منبع داده"
            >
              <option value="demo">Demo — مجموعه ۱۲ ماهه آزمایشی</option>
              <option value="real">
                {environment === 'production' || productionVerified
                  ? 'Real — داده‌های عملیاتی سازمان'
                  : 'Live Snapshot — رکوردهای جاری سامانه (دمو)'}
              </option>
            </select>
          </div>
        </div>

        {filters.timePeriod === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3 pt-3 border-t border-[#EDF1F5] dark:border-slate-800 items-end">
            <div>
              <label className={UI_LABEL_CLASS}>از تاریخ (میلادی برای دقت بازه)</label>
              <input
                type="date"
                value={filters.customStart}
                onChange={(e) => setFilters((f) => ({ ...f, customStart: e.target.value }))}
                className={UI_FILTER_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>تا تاریخ</label>
              <input
                type="date"
                value={filters.customEnd}
                onChange={(e) => setFilters((f) => ({ ...f, customEnd: e.target.value }))}
                className={UI_FILTER_INPUT_CLASS}
              />
            </div>
            <div className="text-xs text-[#64748B] dark:text-slate-400 pb-2">
              بازه فعال: {formatJalaliDate(analytics.windowStart)} تا {formatJalaliDate(analytics.windowEnd)}
            </div>
          </div>
        )}
      </section>

      {/* B. KPI Summary Cards (6 cards, calculated directly from filtered dataset) */}
      <section
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        aria-label="شاخص‌های کلیدی عملکرد HSE"
      >
        {analytics.kpis.map((kpi) => {
          const meta = kpiIconMap[kpi.id];
          const Icon = meta.icon;
          const isPositiveTrend =
            kpi.delta === null
              ? null
              : kpi.delta === 0
              ? true
              : kpi.higherIsBetter
              ? kpi.delta > 0
              : kpi.delta < 0;

          return (
            <button
              key={kpi.id}
              type="button"
              onClick={() => handleKpiClick(kpi)}
              className="hse-card-interactive p-5 text-right flex flex-col justify-between gap-3 cursor-pointer print-break-inside-avoid"
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <span className="text-[13px] font-medium text-[#475569] dark:text-slate-300">
                  {kpi.label}
                </span>
                <span
                  className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.box}`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[30px] font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100 leading-none">
                    {toPersianDigits(kpi.value)}
                  </span>
                  <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                    {kpi.unit}
                  </span>
                </div>

                {kpi.comparisonAvailable && kpi.delta !== null ? (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-mono tabular-nums font-semibold ${
                      isPositiveTrend
                        ? 'text-[#16A34A] dark:text-emerald-400'
                        : 'text-[#DC2626] dark:text-red-400'
                    }`}
                  >
                    {kpi.delta > 0 ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : kpi.delta < 0 ? (
                      <TrendingDown className="w-3.5 h-3.5" />
                    ) : null}
                    <span>
                      {kpi.delta > 0 ? '+' : ''}
                      {toPersianDigits(kpi.delta)}
                      {kpi.deltaPct !== null
                        ? ` (${kpi.deltaPct > 0 ? '+' : ''}${toPersianDigits(kpi.deltaPct)}٪)`
                        : ''}
                    </span>
                  </span>
                ) : (
                  <span className="text-[11px] text-[#94A3B8] dark:text-slate-500">
                    بازه قبل ناموجود
                  </span>
                )}
              </div>

              <div className="pt-2 border-t border-[#EDF1F5] dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                <span className="truncate">{kpi.subtitle}</span>
                <span className="text-[#2563EB] dark:text-blue-400 font-medium shrink-0">
                  مشاهده رکوردها
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Chart 1 — 12-Month Incident Trend */}
      <MultiSeriesLineChart
        title="روند ماهانه حوادث، شبه‌حوادث، آسیب‌ها و خسارات"
        subtitle={`روند زمانی منظم در ${analytics.windowLabel} · کلیک بر روی نام هر سری در بالا برای مخفی‌سازی یا نمایش`}
        series={INCIDENT_TREND_SERIES}
        points={incidentTrendPoints}
        onPointClick={(monthKey, monthLabel) => {
          const found = analytics.incidentTrend.find((m) => m.monthKey === monthKey);
          if (!found) return;
          setDrillDown({
            title: `رویدادهای ${monthLabel}`,
            subtitle: `${toPersianDigits(found.total)} رویداد ثبت‌شده در این ماه`,
            rows: mapIncidentsToRows(found.records),
          });
        }}
      />

      {/* Chart 2 & Chart 3 */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DepartmentComparisonChart
          rows={analytics.departmentComparison}
          metric={deptMetric}
          onMetricChange={setDeptMetric}
          onSelectDepartment={(row: DepartmentComparisonRow, metric: DeptMetricKey) => {
            if (metric === 'overdueActions') {
              setDrillDown({
                title: `اقدامات معوقه — ${row.department.name}`,
                subtitle: `${toPersianDigits(row.overdueActions)} اقدام اصلاحی معوقه`,
                rows: mapActionsToRows(row.overdueActionRecords),
              });
            } else if (metric === 'openFindings') {
              const openList = row.findings.filter((f) => !['closed', 'rejected'].includes(f.status));
              setDrillDown({
                title: `یافته‌های باز — ${row.department.name}`,
                subtitle: `${toPersianDigits(openList.length)} یافته باز`,
                rows: mapFindingsToRows(openList),
              });
            } else {
              setDrillDown({
                title: `کل یافته‌ها — ${row.department.name}`,
                subtitle: `${toPersianDigits(row.totalFindings)} یافته ثبت‌شده`,
                rows: mapFindingsToRows(row.findings),
              });
            }
          }}
        />

        <CategoryDonutChart
          items={analytics.categoryDistribution}
          scopeMode={donutScope}
          onScopeModeChange={setDonutScope}
          onSelectCategory={(item: CategoryDistributionItem, mode: CategoryScopeMode) => {
            const rows: DrillDownRow[] =
              mode === 'incidents'
                ? mapIncidentsToRows(item.incidentRecords)
                : mode === 'findings'
                ? mapFindingsToRows(item.findingRecords)
                : [...mapIncidentsToRows(item.incidentRecords), ...mapFindingsToRows(item.findingRecords)];

            setDrillDown({
              title: `دسته‌بندی: ${item.label}`,
              subtitle: `${toPersianDigits(rows.length)} رکورد در بخش انتخابی`,
              rows,
            });
          }}
        />
      </section>

      {/* Chart 4 & Additional A (Risk Distribution) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <StackedCapaChart
          rows={analytics.capaByDepartment}
          onSelectSegment={(row: DepartmentCapaStackRow, statusKey?: CapaStatusKey) => {
            const targetStatus =
              statusKey === 'inProgress' ? 'in_progress' : statusKey;
            const list = targetStatus
              ? row.actions.filter((a) => a.status === targetStatus)
              : row.actions;
            setDrillDown({
              title: `اقدامات اصلاحی — ${row.department.name}`,
              subtitle: statusKey
                ? `وضعیت: ${ACTION_STATUS_LABELS[statusKey]} (${toPersianDigits(list.length)} مورد)`
                : `کل اقدامات واحد (${toPersianDigits(list.length)} مورد)`,
              rows: mapActionsToRows(list),
            });
          }}
        />

        <RiskDistributionChart
          items={analytics.riskDistribution}
          onSelectRiskBand={(item: RiskDistributionItem) => {
            setDrillDown({
              title: `ارزیابی‌های ریسک سطح ${item.label}`,
              subtitle: `${toPersianDigits(item.residualCount)} ارزیابی باقیمانده در این سطح`,
              rows: mapRisksToRows(item.records),
            });
          }}
        />
      </section>

      {/* Chart 5 — HSE Department Performance Radar */}
      <DepartmentRadarChart
        metrics={analytics.radarMetrics}
        selectedDeptIds={selectedRadarDepts}
        onToggleDepartment={toggleRadarDepartment}
        onInspectDepartment={(m: RadarDepartmentMetrics) => {
          const deptActions = analytics.filtered.correctiveActions.filter(
            (a) => a.department_id === m.department.id
          );
          const deptInsps = analytics.filtered.inspections.filter(
            (i) => i.department_id === m.department.id
          );
          setDrillDown({
            title: `جزئیات عملکرد واحد ${m.department.name}`,
            subtitle: `تکمیل بازرسی ${toPersianDigits(m.inspectionCompletion)}٪ · بستن CAPA ${toPersianDigits(m.actionClosure)}٪ · کنترل ریسک ${toPersianDigits(m.riskControlEffectiveness)}٪`,
            rows: [...mapInspectionsToRows(deptInsps), ...mapActionsToRows(deptActions)],
          });
        }}
      />

      {/* Additional B — Inspection Performance Trend */}
      <MultiSeriesLineChart
        title="روند عملکرد برنامه بازرسی‌های HSE"
        subtitle="مقایسه بازرسی‌های برنامه‌ریزی‌شده، تکمیل‌شده و انجام‌نشده (جاافتاده) در طول زمان"
        series={INSPECTION_TREND_SERIES}
        points={inspectionTrendPoints}
        emptyText="بازرسی برنامه‌ریزی‌شده‌ای در این بازه ثبت نشده است."
        onPointClick={(monthKey, monthLabel) => {
          const found = analytics.inspectionTrend.find((m) => m.monthKey === monthKey);
          if (!found) return;
          setDrillDown({
            title: `بازرسی‌های ${monthLabel}`,
            subtitle: `${toPersianDigits(found.planned)} بازرسی برنامه‌ریزی‌شده (${toPersianDigits(found.completed)} تکمیل، ${toPersianDigits(found.missed)} انجام‌نشده)`,
            rows: mapInspectionsToRows(found.records),
          });
        }}
      />

      {/* Additional C — Incident Time Heat Map */}
      <IncidentTimeHeatMap
        cells={analytics.heatmap.cells}
        maxCount={analytics.heatmap.maxCount}
        totalEvents={analytics.heatmap.totalEvents}
        onCellClick={(cell: HeatmapCell) => {
          setDrillDown({
            title: `رویدادهای ${cell.weekdayLabel} — ساعت ${toPersianDigits(String(cell.hour).padStart(2, '0'))}:۰۰`,
            subtitle: `${toPersianDigits(cell.count)} رویداد ثبت‌شده در این بازه ساعتی (تحلیل فراوانی زمانی)`,
            rows: mapIncidentsToRows(cell.records),
          });
        }}
      />

      {/* Interactive Drill-Down Drawer */}
      <Drawer
        open={Boolean(drillDown)}
        onClose={() => setDrillDown(null)}
        side="left"
        maxWidthClass="max-w-2xl"
        title={drillDown?.title || ''}
        subtitle={drillDown?.subtitle}
        footer={
          drillDown && drillDown.rows.length > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#64748B] dark:text-slate-400">
                {activeDataset.isDemo ? 'DEMO DATA — سوابق نمایشی' : 'سوابق عملیاتی'}
              </span>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'hotel-araz-analytics-drilldown.csv',
                    ['کد', 'عنوان', 'نوع', 'دسته HSE', 'واحد', 'موقعیت', 'تاریخ', 'وضعیت'],
                    drillDown.rows.map((r) => [
                      r.code,
                      r.title,
                      r.kind,
                      r.category,
                      r.department,
                      r.location,
                      r.date,
                      r.status,
                    ]),
                    activeDataset.isDemo
                  )
                }
                className={UI_BTN_SECONDARY}
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود CSV این فهرست</span>
              </button>
            </div>
          ) : undefined
        }
      >
        <div className="p-4 space-y-3">
          {drillDown && drillDown.rows.length === 0 ? (
            <EmptyState
              icon={Info}
              title="رکوردی برای این بخش یافت نشد"
              description="با فیلترهای فعال فعلی، موردی در این مجموعه وجود ندارد."
            />
          ) : (
            drillDown?.rows.map((row, idx) => (
              <div
                key={`${row.code}-${idx}`}
                className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC]/60 dark:bg-slate-800/40 p-3.5 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#14243A] dark:text-blue-300">
                      {row.code}
                    </span>
                    {row.isDemo && (
                      <span className="text-[10px] font-bold text-[#B45309] dark:text-amber-300">
                        DEMO
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-[#64748B] dark:text-slate-400">
                    {row.date}
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#172033] dark:text-slate-100 leading-relaxed">
                  {row.title}
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#64748B] dark:text-slate-400">
                  <span>{row.kind}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.department}</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.location}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#172033] dark:text-slate-200">{row.status}</span>
                </div>
              </div>
            ))
          )}
        </div>
      </Drawer>
    </div>
  );
};
