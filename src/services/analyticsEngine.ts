import {
  ANALYTICS_CATEGORIES,
  type AnalyticsActionRecord,
  type AnalyticsCategory,
  type AnalyticsDataset,
  type AnalyticsDepartment,
  type AnalyticsFindingRecord,
  type AnalyticsIncidentRecord,
  type AnalyticsInspectionRecord,
  type AnalyticsRiskRecord,
  type AnalyticsTrainingRecord,
} from './analyticsData';
import { classifyRiskScore } from './permissions';
import { getJalaliMonthKey, gregorianToJalali, toPersianDigits } from '../utils/jalali';

export type TimePeriodPreset = '30d' | '3m' | '6m' | '12m' | 'current_year' | 'custom';

export interface AnalyticsFilters {
  timePeriod: TimePeriodPreset;
  customStart: string; // YYYY-MM-DD
  customEnd: string;   // YYYY-MM-DD
  departmentId: string; // 'all' or dept id
  locationId: string;   // 'all' or loc id
  category: 'all' | AnalyticsCategory;
}

export interface KpiMetricResult {
  id:
    | 'total_incidents'
    | 'near_misses'
    | 'open_findings'
    | 'overdue_actions'
    | 'inspection_completion_rate'
    | 'high_critical_risks';
  label: string;
  value: number;
  unit: string;
  previousValue: number | null;
  delta: number | null;
  deltaPct: number | null;
  comparisonAvailable: boolean;
  higherIsBetter: boolean;
  subtitle: string;
}

export interface MonthlyIncidentTrendPoint {
  monthKey: string;
  monthLabel: string;
  sortValue: number;
  incidents: number;
  nearMisses: number;
  injuries: number;
  propertyDamage: number;
  total: number;
  records: AnalyticsIncidentRecord[];
}

export interface DepartmentComparisonRow {
  department: AnalyticsDepartment;
  totalFindings: number;
  openFindings: number;
  overdueActions: number;
  findings: AnalyticsFindingRecord[];
  overdueActionRecords: AnalyticsActionRecord[];
}

export interface CategoryDistributionItem {
  category: AnalyticsCategory;
  label: string;
  shortLabel: string;
  color: string;
  incidentsCount: number;
  findingsCount: number;
  combinedCount: number;
  incidentRecords: AnalyticsIncidentRecord[];
  findingRecords: AnalyticsFindingRecord[];
}

export interface DepartmentCapaStackRow {
  department: AnalyticsDepartment;
  open: number;
  inProgress: number;
  completed: number;
  overdue: number;
  total: number;
  actions: AnalyticsActionRecord[];
}

export interface RadarDepartmentMetrics {
  department: AnalyticsDepartment;
  inspectionCompletion: number;
  actionClosure: number;
  checklistCompliance: number;
  trainingCompletion: number | null;
  riskControlEffectiveness: number;
  counts: {
    plannedInspections: number;
    completedInspections: number;
    totalActions: number;
    completedActions: number;
    totalTrainings: number;
    completedTrainings: number;
    riskCount: number;
  };
}

export interface RiskDistributionItem {
  level: 'low' | 'medium' | 'high' | 'critical';
  label: string;
  color: string;
  residualCount: number;
  initialCount: number;
  records: AnalyticsRiskRecord[];
}

export interface MonthlyInspectionTrendPoint {
  monthKey: string;
  monthLabel: string;
  sortValue: number;
  planned: number;
  completed: number;
  missed: number;
  records: AnalyticsInspectionRecord[];
}

export interface HeatmapCell {
  weekdayIndex: number; // 0 = شنبه ... 6 = جمعه
  weekdayLabel: string;
  hour: number;         // 0..23
  count: number;
  records: AnalyticsIncidentRecord[];
}

export interface ComputedAnalyticsResult {
  windowStart: Date;
  windowEnd: Date;
  windowLabel: string;
  comparisonWindowLabel: string;
  filtered: {
    incidents: AnalyticsIncidentRecord[];
    findings: AnalyticsFindingRecord[];
    correctiveActions: AnalyticsActionRecord[];
    inspections: AnalyticsInspectionRecord[];
    riskAssessments: AnalyticsRiskRecord[];
    trainings: AnalyticsTrainingRecord[];
  };
  kpis: KpiMetricResult[];
  incidentTrend: MonthlyIncidentTrendPoint[];
  departmentComparison: DepartmentComparisonRow[];
  categoryDistribution: CategoryDistributionItem[];
  capaByDepartment: DepartmentCapaStackRow[];
  radarMetrics: RadarDepartmentMetrics[];
  riskDistribution: RiskDistributionItem[];
  inspectionTrend: MonthlyInspectionTrendPoint[];
  heatmap: {
    cells: HeatmapCell[];
    maxCount: number;
    totalEvents: number;
  };
}

export const JALALI_WEEKDAY_LABELS = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
];

function getStartOfJalaliYear(ref: Date): Date {
  // Find exact Gregorian date matching Jalali Farvardin 1 of ref's Jalali year
  const [targetJy] = gregorianToJalali(ref.getFullYear(), ref.getMonth() + 1, ref.getDate());
  const d = new Date(ref.getTime());
  d.setHours(0, 0, 0, 0);
  for (let i = 0; i < 370; i++) {
    const [jy, jm, jd] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
    if (jy === targetJy && jm === 1 && jd === 1) {
      return d;
    }
    d.setDate(d.getDate() - 1);
  }
  const fallback = new Date(ref.getFullYear(), 2, 21, 0, 0, 0, 0);
  return fallback;
}

export function resolveTimeWindow(
  filters: AnalyticsFilters,
  referenceNow: Date
): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  label: string;
  comparisonLabel: string;
} {
  const end = new Date(referenceNow.getTime());
  end.setHours(23, 59, 59, 999);
  const start = new Date(referenceNow.getTime());
  start.setHours(0, 0, 0, 0);

  let label = '۱۲ ماه گذشته';

  switch (filters.timePeriod) {
    case '30d':
      start.setDate(start.getDate() - 29);
      label = '۳۰ روز گذشته';
      break;
    case '3m':
      start.setDate(start.getDate() - 89);
      label = '۳ ماه گذشته';
      break;
    case '6m':
      start.setDate(start.getDate() - 179);
      label = '۶ ماه گذشته';
      break;
    case '12m':
      start.setDate(start.getDate() - 359);
      label = '۱۲ ماه گذشته';
      break;
    case 'current_year': {
      const jyStart = getStartOfJalaliYear(referenceNow);
      start.setTime(jyStart.getTime());
      const [jy] = gregorianToJalali(referenceNow.getFullYear(), referenceNow.getMonth() + 1, referenceNow.getDate());
      label = `سال جاری (${toPersianDigits(jy)})`;
      break;
    }
    case 'custom': {
      const cs = filters.customStart ? new Date(`${filters.customStart}T00:00:00`) : null;
      const ce = filters.customEnd ? new Date(`${filters.customEnd}T23:59:59`) : null;
      if (cs && !Number.isNaN(cs.getTime())) start.setTime(cs.getTime());
      else start.setDate(start.getDate() - 89);
      if (ce && !Number.isNaN(ce.getTime())) end.setTime(ce.getTime());
      if (end.getTime() < start.getTime()) {
        end.setTime(start.getTime() + 86399999);
      }
      label = 'بازه زمانی سفارشی';
      break;
    }
  }

  const spanMs = Math.max(86400000, end.getTime() - start.getTime());
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - spanMs);

  return {
    start,
    end,
    prevStart,
    prevEnd,
    label,
    comparisonLabel: `مقایسه با بازه معادل قبلی (${label})`,
  };
}

function buildChronologicalMonths(start: Date, end: Date): Array<{ key: string; label: string; sortValue: number }> {
  const result = new Map<string, { key: string; label: string; sortValue: number }>();
  const cursor = new Date(start.getTime());
  cursor.setDate(1);
  cursor.setHours(12, 0, 0, 0);

  const endMs = end.getTime();
  let guard = 0;
  while (cursor.getTime() <= endMs + 86400000 * 28 && guard < 24) {
    const m = getJalaliMonthKey(cursor.toISOString());
    if (m.key !== 'unknown' && !result.has(m.key)) {
      result.set(m.key, m);
    }
    cursor.setDate(cursor.getDate() + 15);
    guard++;
  }
  const endMonth = getJalaliMonthKey(end.toISOString());
  if (endMonth.key !== 'unknown' && !result.has(endMonth.key)) {
    result.set(endMonth.key, endMonth);
  }
  return Array.from(result.values()).sort((a, b) => a.sortValue - b.sortValue);
}

function computeDelta(
  current: number,
  prev: number | null,
  higherIsBetter: boolean
): { delta: number | null; deltaPct: number | null; comparisonAvailable: boolean } {
  if (prev === null) {
    return { delta: null, deltaPct: null, comparisonAvailable: false };
  }
  const delta = current - prev;
  const deltaPct = prev === 0 ? (current === 0 ? 0 : null) : Math.round(((current - prev) / prev) * 100);
  void higherIsBetter;
  return { delta, deltaPct, comparisonAvailable: true };
}

export function computeAnalytics(
  dataset: AnalyticsDataset,
  filters: AnalyticsFilters
): ComputedAnalyticsResult {
  const { start, end, prevStart, prevEnd, label, comparisonLabel } = resolveTimeWindow(
    filters,
    dataset.referenceNow
  );
  const startMs = start.getTime();
  const endMs = end.getTime();
  const prevStartMs = prevStart.getTime();
  const prevEndMs = prevEnd.getTime();

  // Check if dataset covers at least 50% of previous equivalent period
  const allTimestamps: number[] = [
    ...dataset.incidents.map((i) => new Date(i.occurred_at).getTime()),
    ...dataset.findings.map((f) => new Date(f.created_at).getTime()),
    ...dataset.inspections.map((i) => new Date(i.scheduled_date).getTime()),
  ].filter((t) => !Number.isNaN(t));

  const earliestRecordMs = allTimestamps.length > 0 ? Math.min(...allTimestamps) : Infinity;
  const hasSufficientPriorData =
    allTimestamps.length > 0 && earliestRecordMs <= prevStartMs + (prevEndMs - prevStartMs) * 0.5;

  const matchesScope = (item: {
    department_id: string;
    location_id?: string;
    hse_category: AnalyticsCategory;
  }) => {
    if (filters.departmentId !== 'all' && item.department_id !== filters.departmentId) return false;
    if (filters.locationId !== 'all' && item.location_id !== undefined && item.location_id !== filters.locationId) {
      return false;
    }
    if (filters.category !== 'all' && item.hse_category !== filters.category) return false;
    return true;
  };

  const inRange = (iso: string, minMs: number, maxMs: number) => {
    const t = new Date(iso).getTime();
    return !Number.isNaN(t) && t >= minMs && t <= maxMs;
  };

  // Current window records
  const filteredIncidents = dataset.incidents.filter(
    (x) => inRange(x.occurred_at, startMs, endMs) && matchesScope(x)
  );
  const filteredFindings = dataset.findings.filter(
    (x) => inRange(x.created_at, startMs, endMs) && matchesScope(x)
  );
  const filteredActions = dataset.correctiveActions.filter(
    (x) => inRange(x.created_at, startMs, endMs) && matchesScope(x)
  );
  const filteredInspections = dataset.inspections.filter(
    (x) => inRange(x.scheduled_date, startMs, endMs) && matchesScope(x)
  );
  const filteredRisks = dataset.riskAssessments.filter(
    (x) => inRange(x.created_at, startMs, endMs) && matchesScope(x)
  );
  const filteredTrainings = dataset.trainings.filter(
    (x) => inRange(x.scheduled_date, startMs, endMs) && matchesScope(x)
  );

  // Previous equivalent window records (only evaluated if sufficient prior data exists)
  const prevIncidents = hasSufficientPriorData
    ? dataset.incidents.filter((x) => inRange(x.occurred_at, prevStartMs, prevEndMs) && matchesScope(x))
    : [];
  const prevFindings = hasSufficientPriorData
    ? dataset.findings.filter((x) => inRange(x.created_at, prevStartMs, prevEndMs) && matchesScope(x))
    : [];
  const prevActions = hasSufficientPriorData
    ? dataset.correctiveActions.filter((x) => inRange(x.created_at, prevStartMs, prevEndMs) && matchesScope(x))
    : [];
  const prevInspections = hasSufficientPriorData
    ? dataset.inspections.filter((x) => inRange(x.scheduled_date, prevStartMs, prevEndMs) && matchesScope(x))
    : [];
  const prevRisks = hasSufficientPriorData
    ? dataset.riskAssessments.filter((x) => inRange(x.created_at, prevStartMs, prevEndMs) && matchesScope(x))
    : [];

  // KPIs strictly derived from filtered records
  const totalIncidentsVal = filteredIncidents.filter((i) => i.incident_type !== 'near_miss').length;
  const prevTotalIncidentsVal = hasSufficientPriorData
    ? prevIncidents.filter((i) => i.incident_type !== 'near_miss').length
    : null;

  const nearMissesVal = filteredIncidents.filter((i) => i.incident_type === 'near_miss').length;
  const prevNearMissesVal = hasSufficientPriorData
    ? prevIncidents.filter((i) => i.incident_type === 'near_miss').length
    : null;

  const openFindingsVal = filteredFindings.filter((f) => !['closed', 'rejected'].includes(f.status)).length;
  const prevOpenFindingsVal = hasSufficientPriorData
    ? prevFindings.filter((f) => !['closed', 'rejected'].includes(f.status)).length
    : null;

  const overdueActionsVal = filteredActions.filter((a) => a.status === 'overdue').length;
  const prevOverdueActionsVal = hasSufficientPriorData
    ? prevActions.filter((a) => a.status === 'overdue').length
    : null;

  const completedInspectionsVal = filteredInspections.filter((i) => i.status === 'completed').length;
  const inspectionRateVal =
    filteredInspections.length > 0
      ? Math.round((completedInspectionsVal / filteredInspections.length) * 100)
      : 0;
  const prevCompletedInspectionsVal = prevInspections.filter((i) => i.status === 'completed').length;
  const prevInspectionRateVal = hasSufficientPriorData
    ? prevInspections.length > 0
      ? Math.round((prevCompletedInspectionsVal / prevInspections.length) * 100)
      : 0
    : null;

  const highCriticalRisksVal = filteredRisks.filter(
    (r) => r.risk_level === 'high' || r.risk_level === 'critical'
  ).length;
  const prevHighCriticalRisksVal = hasSufficientPriorData
    ? prevRisks.filter((r) => r.risk_level === 'high' || r.risk_level === 'critical').length
    : null;

  const kpis: KpiMetricResult[] = [
    {
      id: 'total_incidents',
      label: 'کل حوادث (به جز شبه‌حوادث)',
      value: totalIncidentsVal,
      unit: 'مورد',
      previousValue: prevTotalIncidentsVal,
      ...computeDelta(totalIncidentsVal, prevTotalIncidentsVal, false),
      higherIsBetter: false,
      subtitle: `مجموع کل رویدادها (شامل شبه‌حادثه): ${toPersianDigits(filteredIncidents.length)}`,
    },
    {
      id: 'near_misses',
      label: 'شبه‌حوادث (Near Miss)',
      value: nearMissesVal,
      unit: 'مورد',
      previousValue: prevNearMissesVal,
      ...computeDelta(nearMissesVal, prevNearMissesVal, true),
      higherIsBetter: true,
      subtitle: 'شاخص فعال گزارش‌دهی پیشگیرانه کارکنان',
    },
    {
      id: 'open_findings',
      label: 'یافته‌های باز (Open Findings)',
      value: openFindingsVal,
      unit: 'مورد',
      previousValue: prevOpenFindingsVal,
      ...computeDelta(openFindingsVal, prevOpenFindingsVal, false),
      higherIsBetter: false,
      subtitle: `از مجموع ${toPersianDigits(filteredFindings.length)} یافته ثبت‌شده در بازه`,
    },
    {
      id: 'overdue_actions',
      label: 'اقدامات اصلاحی معوقه',
      value: overdueActionsVal,
      unit: 'مورد',
      previousValue: prevOverdueActionsVal,
      ...computeDelta(overdueActionsVal, prevOverdueActionsVal, false),
      higherIsBetter: false,
      subtitle: `از مجموع ${toPersianDigits(filteredActions.length)} اقدام اصلاحی (CAPA)`,
    },
    {
      id: 'inspection_completion_rate',
      label: 'نرخ تکمیل بازرسی‌ها',
      value: inspectionRateVal,
      unit: '٪',
      previousValue: prevInspectionRateVal,
      ...computeDelta(inspectionRateVal, prevInspectionRateVal, true),
      higherIsBetter: true,
      subtitle: `${toPersianDigits(completedInspectionsVal)} از ${toPersianDigits(filteredInspections.length)} بازرسی برنامه‌ریزی‌شده`,
    },
    {
      id: 'high_critical_risks',
      label: 'ریسک‌های بالا و بحرانی',
      value: highCriticalRisksVal,
      unit: 'مورد',
      previousValue: prevHighCriticalRisksVal,
      ...computeDelta(highCriticalRisksVal, prevHighCriticalRisksVal, false),
      higherIsBetter: false,
      subtitle: `ارزیابی‌شده از مجموع ${toPersianDigits(filteredRisks.length)} ریسک باقیمانده`,
    },
  ];

  // Chronological monthly timeline
  const months = buildChronologicalMonths(start, end);

  // Chart 1: Incident Trend
  const incMonthMap = new Map<string, MonthlyIncidentTrendPoint>();
  for (const m of months) {
    incMonthMap.set(m.key, {
      monthKey: m.key,
      monthLabel: m.label,
      sortValue: m.sortValue,
      incidents: 0,
      nearMisses: 0,
      injuries: 0,
      propertyDamage: 0,
      total: 0,
      records: [],
    });
  }
  for (const inc of filteredIncidents) {
    const m = getJalaliMonthKey(inc.occurred_at);
    let bucket = incMonthMap.get(m.key);
    if (!bucket) {
      bucket = {
        monthKey: m.key,
        monthLabel: m.label,
        sortValue: m.sortValue,
        incidents: 0,
        nearMisses: 0,
        injuries: 0,
        propertyDamage: 0,
        total: 0,
        records: [],
      };
      incMonthMap.set(m.key, bucket);
    }
    if (inc.incident_type === 'near_miss') bucket.nearMisses += 1;
    else if (inc.incident_type === 'work_injury') bucket.injuries += 1;
    else if (inc.incident_type === 'property_damage') bucket.propertyDamage += 1;
    else bucket.incidents += 1; // incident, fire_event, environmental
    bucket.total += 1;
    bucket.records.push(inc);
  }
  const incidentTrend = Array.from(incMonthMap.values()).sort((a, b) => a.sortValue - b.sortValue);

  // Scope departments (either selected department or all departments)
  const activeDepts =
    filters.departmentId !== 'all'
      ? dataset.departments.filter((d) => d.id === filters.departmentId)
      : dataset.departments;

  // Chart 2: Department HSE Comparison
  const departmentComparison: DepartmentComparisonRow[] = activeDepts.map((dept) => {
    const deptFindings = filteredFindings.filter((f) => f.department_id === dept.id);
    const openFindings = deptFindings.filter((f) => !['closed', 'rejected'].includes(f.status)).length;
    const deptOverdue = filteredActions.filter(
      (a) => a.department_id === dept.id && a.status === 'overdue'
    );
    return {
      department: dept,
      totalFindings: deptFindings.length,
      openFindings,
      overdueActions: deptOverdue.length,
      findings: deptFindings,
      overdueActionRecords: deptOverdue,
    };
  });

  // Chart 3: Incident & Finding Distribution
  const categoryDistribution: CategoryDistributionItem[] = ANALYTICS_CATEGORIES.map((catMeta) => {
    const catInc = filteredIncidents.filter((i) => i.hse_category === catMeta.id);
    const catFnd = filteredFindings.filter((f) => f.hse_category === catMeta.id);
    return {
      category: catMeta.id,
      label: catMeta.label,
      shortLabel: catMeta.shortLabel,
      color: catMeta.color,
      incidentsCount: catInc.length,
      findingsCount: catFnd.length,
      combinedCount: catInc.length + catFnd.length,
      incidentRecords: catInc,
      findingRecords: catFnd,
    };
  });

  // Chart 4: Corrective Action Status (Mutually Exclusive)
  const capaByDepartment: DepartmentCapaStackRow[] = activeDepts.map((dept) => {
    const actions = filteredActions.filter((a) => a.department_id === dept.id);
    let open = 0;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    for (const a of actions) {
      if (a.status === 'open') open += 1;
      else if (a.status === 'in_progress') inProgress += 1;
      else if (a.status === 'completed') completed += 1;
      else if (a.status === 'overdue') overdue += 1;
    }
    return {
      department: dept,
      open,
      inProgress,
      completed,
      overdue,
      total: actions.length,
      actions,
    };
  });

  // Chart 5: HSE Department Performance Radar (0-100 Normalized)
  // Uses: Inspection Completion Rate, Corrective Action Closure Rate, Checklist Compliance Rate,
  // Training Completion Rate, Risk Control Effectiveness. NEVER raw incident frequency!
  const radarMetrics: RadarDepartmentMetrics[] = activeDepts.map((dept) => {
    const insps = filteredInspections.filter((i) => i.department_id === dept.id);
    const compInsps = insps.filter((i) => i.status === 'completed');
    const inspectionCompletion =
      insps.length > 0 ? Math.round((compInsps.length / insps.length) * 100) : 0;

    const scores = compInsps
      .map((i) => i.compliance_score)
      .filter((s): s is number => typeof s === 'number');
    const checklistCompliance =
      scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : 0;

    const actions = filteredActions.filter((a) => a.department_id === dept.id);
    const compActions = actions.filter((a) => a.status === 'completed');
    const actionClosure =
      actions.length > 0 ? Math.round((compActions.length / actions.length) * 100) : 0;

    const trainings = filteredTrainings.filter((t) => t.department_id === dept.id);
    const compTrainings = trainings.filter((t) => t.status === 'completed');
    const trainingCompletion =
      trainings.length > 0 ? Math.round((compTrainings.length / trainings.length) * 100) : null;

    const risks = filteredRisks.filter((r) => r.department_id === dept.id);
    let riskControlEffectiveness = 0;
    if (risks.length > 0) {
      const ratios = risks.map((r) => {
        const maxReducible = Math.max(1, r.initial_score - 1);
        const reduced = Math.max(0, r.initial_score - r.residual_score);
        return Math.min(1, reduced / maxReducible);
      });
      riskControlEffectiveness = Math.round(
        (ratios.reduce((sum, x) => sum + x, 0) / ratios.length) * 100
      );
    }

    return {
      department: dept,
      inspectionCompletion,
      actionClosure,
      checklistCompliance,
      trainingCompletion,
      riskControlEffectiveness,
      counts: {
        plannedInspections: insps.length,
        completedInspections: compInsps.length,
        totalActions: actions.length,
        completedActions: compActions.length,
        totalTrainings: trainings.length,
        completedTrainings: compTrainings.length,
        riskCount: risks.length,
      },
    };
  });

  // Additional A: Risk Distribution
  const riskLevelsMeta: Array<{
    level: 'low' | 'medium' | 'high' | 'critical';
    label: string;
    color: string;
  }> = [
    { level: 'low', label: 'کم (Low)', color: '#16A34A' },
    { level: 'medium', label: 'متوسط (Medium)', color: '#D97706' },
    { level: 'high', label: 'بالا (High)', color: '#EA580C' },
    { level: 'critical', label: 'بحرانی (Critical)', color: '#DC2626' },
  ];
  const riskDistribution: RiskDistributionItem[] = riskLevelsMeta.map((meta) => {
    const residualRecords = filteredRisks.filter((r) => r.risk_level === meta.level);
    const initialCount = filteredRisks.filter(
      (r) => classifyRiskScore(r.initial_score, dataset.riskConfig).level === meta.level
    ).length;
    return {
      level: meta.level,
      label: meta.label,
      color: meta.color,
      residualCount: residualRecords.length,
      initialCount,
      records: residualRecords,
    };
  });

  // Additional B: Inspection Performance Trend
  const inspMonthMap = new Map<string, MonthlyInspectionTrendPoint>();
  for (const m of months) {
    inspMonthMap.set(m.key, {
      monthKey: m.key,
      monthLabel: m.label,
      sortValue: m.sortValue,
      planned: 0,
      completed: 0,
      missed: 0,
      records: [],
    });
  }
  for (const insp of filteredInspections) {
    const m = getJalaliMonthKey(insp.scheduled_date);
    let bucket = inspMonthMap.get(m.key);
    if (!bucket) {
      bucket = {
        monthKey: m.key,
        monthLabel: m.label,
        sortValue: m.sortValue,
        planned: 0,
        completed: 0,
        missed: 0,
        records: [],
      };
      inspMonthMap.set(m.key, bucket);
    }
    bucket.planned += 1;
    if (insp.status === 'completed') bucket.completed += 1;
    else if (insp.status === 'missed') bucket.missed += 1;
    bucket.records.push(insp);
  }
  const inspectionTrend = Array.from(inspMonthMap.values()).sort((a, b) => a.sortValue - b.sortValue);

  // Additional C: Incident Time Heat Map (Weekday x Hour Frequency Analysis)
  const cellGrid: HeatmapCell[][] = Array.from({ length: 7 }, (_, wIdx) =>
    Array.from({ length: 24 }, (_, hour) => ({
      weekdayIndex: wIdx,
      weekdayLabel: JALALI_WEEKDAY_LABELS[wIdx],
      hour,
      count: 0,
      records: [],
    }))
  );
  let maxCount = 0;
  for (const inc of filteredIncidents) {
    const d = new Date(inc.occurred_at);
    if (Number.isNaN(d.getTime())) continue;
    const wIdx = (d.getDay() + 1) % 7; // Saturday = 0 ... Friday = 6
    const hr = d.getHours();
    const cell = cellGrid[wIdx][hr];
    cell.count += 1;
    cell.records.push(inc);
    if (cell.count > maxCount) maxCount = cell.count;
  }

  return {
    windowStart: start,
    windowEnd: end,
    windowLabel: label,
    comparisonWindowLabel: comparisonLabel,
    filtered: {
      incidents: filteredIncidents,
      findings: filteredFindings,
      correctiveActions: filteredActions,
      inspections: filteredInspections,
      riskAssessments: filteredRisks,
      trainings: filteredTrainings,
    },
    kpis,
    incidentTrend,
    departmentComparison,
    categoryDistribution,
    capaByDepartment,
    radarMetrics,
    riskDistribution,
    inspectionTrend,
    heatmap: {
      cells: cellGrid.flat(),
      maxCount,
      totalEvents: filteredIncidents.length,
    },
  };
}
