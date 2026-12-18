import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Info,
  PieChart,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import type {
  CategoryDistributionItem,
  DepartmentCapaStackRow,
  DepartmentComparisonRow,
  HeatmapCell,
  RadarDepartmentMetrics,
  RiskDistributionItem,
} from '../../services/analyticsEngine';
import { JALALI_WEEKDAY_LABELS } from '../../services/analyticsEngine';
import { toPersianDigits } from '../../utils/jalali';
import { EmptyState } from '../ui/EmptyState';
import { UI_CARD } from '../ui/styles';

/* ============================================================================
   1. Multi-Series Interactive Trend Line Chart
   ============================================================================ */
export interface LineSeriesConfig {
  key: string;
  label: string;
  color: string;
  dashed?: boolean;
}

export interface MultiLinePoint {
  key: string;
  label: string;
  values: Record<string, number>;
}

export const MultiSeriesLineChart: React.FC<{
  title: string;
  subtitle?: string;
  series: LineSeriesConfig[];
  points: MultiLinePoint[];
  onPointClick?: (pointKey: string, pointLabel: string) => void;
  emptyText?: string;
}> = ({
  title,
  subtitle,
  series,
  points,
  onPointClick,
  emptyText = 'داده‌ای برای نمایش روند ماهانه وجود ندارد.',
}) => {
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visibleSeries = useMemo(
    () => series.filter((s) => !hiddenKeys[s.key]),
    [series, hiddenKeys]
  );

  const toggleSeries = (key: string) => {
    setHiddenKeys((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      // Prevent hiding all series simultaneously
      const remaining = series.filter((s) => !next[s.key]);
      if (remaining.length === 0) return prev;
      return next;
    });
  };

  const w = 680;
  const h = 240;
  const padX = 44;
  const padTop = 18;
  const padBottom = 46;

  const maxVal = useMemo(() => {
    let m = 1;
    for (const p of points) {
      for (const s of visibleSeries) {
        const v = p.values[s.key] ?? 0;
        if (v > m) m = v;
      }
    }
    return m;
  }, [points, visibleSeries]);

  const getCoords = (idx: number, val: number) => {
    const x =
      points.length <= 1
        ? w / 2
        : padX + (idx / (points.length - 1)) * (w - padX * 2);
    const y = h - padBottom - (val / maxVal) * (h - padTop - padBottom);
    return { x, y };
  };

  const totalCount = useMemo(
    () =>
      points.reduce(
        (sum, p) => sum + visibleSeries.reduce((sSum, s) => sSum + (p.values[s.key] ?? 0), 0),
        0
      ),
    [points, visibleSeries]
  );

  const hoveredPoint = hoverIdx !== null ? points[hoverIdx] : null;
  const hoveredX = hoverIdx !== null && hoveredPoint ? getCoords(hoverIdx, 0).x : null;

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {series.map((s) => {
            const isHidden = !!hiddenKeys[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                aria-pressed={!isHidden}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-opacity cursor-pointer whitespace-nowrap ${
                  isHidden
                    ? 'opacity-45 border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#64748B]'
                    : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#172033] dark:text-slate-200 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {points.length === 0 || totalCount === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={Activity} title={emptyText} />
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-60 overflow-visible"
            role="img"
            aria-label={title}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = h - padBottom - step * (h - padTop - padBottom);
              return (
                <g key={step}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={w - padX}
                    y2={y}
                    stroke="currentColor"
                    className="text-[#EDF1F5] dark:text-slate-800"
                    strokeDasharray={step === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padX - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#64748B] dark:fill-slate-400 text-[11px] font-mono"
                  >
                    {toPersianDigits(Math.round(maxVal * step))}
                  </text>
                </g>
              );
            })}

            {hoveredX !== null && (
              <line
                x1={hoveredX}
                y1={padTop}
                x2={hoveredX}
                y2={h - padBottom}
                stroke="#94A3B8"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {visibleSeries.map((s) => {
              const pts = points
                .map((p, idx) => {
                  const c = getCoords(idx, p.values[s.key] ?? 0);
                  return `${c.x},${c.y}`;
                })
                .join(' ');
              return (
                <g key={s.key}>
                  {points.length > 1 && (
                    <polyline
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.25"
                      strokeDasharray={s.dashed ? '5 3' : undefined}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={pts}
                    />
                  )}
                </g>
              );
            })}

            {points.map((p, idx) => {
              const baseCoords = getCoords(idx, 0);
              const isHover = hoverIdx === idx;
              const hitW = points.length > 1 ? (w - padX * 2) / points.length : 48;
              const shortLabel = p.label.split(' ')[0];
              return (
                <g
                  key={p.key}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onClick={() => onPointClick?.(p.key, p.label)}
                  className={onPointClick ? 'cursor-pointer' : undefined}
                >
                  <rect
                    x={baseCoords.x - hitW / 2}
                    y={padTop - 4}
                    width={Math.max(20, hitW)}
                    height={h - padTop - padBottom + 12}
                    fill="transparent"
                  />
                  {visibleSeries.map((s) => {
                    const c = getCoords(idx, p.values[s.key] ?? 0);
                    return (
                      <circle
                        key={s.key}
                        cx={c.x}
                        cy={c.y}
                        r={isHover ? 5 : 3.2}
                        fill={s.color}
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                  <text
                    x={baseCoords.x}
                    y={h - padBottom + 18}
                    textAnchor="middle"
                    className={`text-[10.5px] transition-colors ${
                      isHover
                        ? 'fill-[#172033] dark:fill-slate-100 font-semibold'
                        : 'fill-[#64748B] dark:fill-slate-400'
                    }`}
                  >
                    {points.length > 8 ? shortLabel : p.label}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="mt-2 min-h-[38px] rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            {hoveredPoint ? (
              <>
                <span className="font-semibold text-[#172033] dark:text-slate-100">
                  {hoveredPoint.label}
                </span>
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  {visibleSeries.map((s) => (
                    <span key={s.key} className="inline-flex items-center gap-1.5 text-[#475569] dark:text-slate-300">
                      <span className="w-2 h-2 rounded-xs" style={{ backgroundColor: s.color }} />
                      <span>{s.label}:</span>
                      <strong className="text-[#172033] dark:text-white">
                        {toPersianDigits(hoveredPoint.values[s.key] ?? 0)}
                      </strong>
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <span className="text-[#64748B] dark:text-slate-400">
                برای مشاهده جزئیات روی نقاط نمودار حرکت کنید؛ با کلیک روی هر ماه رکوردهای مرتبط نمایش داده می‌شود.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   2. Department HSE Comparison Horizontal Bar Chart
   ============================================================================ */
export type DeptMetricKey = 'totalFindings' | 'openFindings' | 'overdueActions';

export const DepartmentComparisonChart: React.FC<{
  rows: DepartmentComparisonRow[];
  metric: DeptMetricKey;
  onMetricChange: (m: DeptMetricKey) => void;
  onSelectDepartment: (row: DepartmentComparisonRow, metric: DeptMetricKey) => void;
}> = ({ rows, metric, onMetricChange, onSelectDepartment }) => {
  const sorted = useMemo(() => {
    return [...rows].sort((a, b) => b[metric] - a[metric]);
  }, [rows, metric]);

  const maxVal = Math.max(1, ...sorted.map((r) => r[metric]));
  const totalMetric = sorted.reduce((s, r) => s + r[metric], 0);

  const metricMeta: Record<DeptMetricKey, { label: string; color: string }> = {
    totalFindings: { label: 'کل یافته‌ها', color: '#2563EB' },
    openFindings: { label: 'یافته‌های باز', color: '#D97706' },
    overdueActions: { label: 'اقدامات معوقه', color: '#DC2626' },
  };

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            مقایسه عملکرد HSE واحدهای هتل
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            مقایسه واحدها بر اساس شاخص انتخابی · برای مشاهده رکوردها روی هر ردیف کلیک کنید
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F4F7FB] dark:bg-slate-800 rounded-lg border border-[#E2E8F0] dark:border-slate-700">
          {(['totalFindings', 'openFindings', 'overdueActions'] as DeptMetricKey[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onMetricChange(key)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                metric === key
                  ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-200'
              }`}
            >
              {metricMeta[key].label}
            </button>
          ))}
        </div>
      </div>

      {sorted.length === 0 || totalMetric === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={BarChart3} title="موردی در واحدهای فیلترشده ثبت نشده است." />
        </div>
      ) : (
        <div className="space-y-2.5">
          {sorted.map((row) => {
            const val = row[metric];
            const pct = Math.round((val / maxVal) * 100);
            return (
              <button
                key={row.department.id}
                type="button"
                onClick={() => onSelectDepartment(row, metric)}
                className="w-full text-right group rounded-lg p-1.5 -mx-1.5 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs gap-2 mb-1">
                  <span className="text-[#172033] dark:text-slate-200 font-medium truncate">
                    {row.department.name}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-100 shrink-0">
                    {toPersianDigits(val)} مورد
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-md bg-[#F4F7FB] dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-md transition-all duration-300 group-hover:opacity-85"
                    style={{
                      width: `${Math.max(pct, val > 0 ? 3 : 0)}%`,
                      backgroundColor: metricMeta[metric].color,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   3. Category Distribution Donut Chart
   ============================================================================ */
export type CategoryScopeMode = 'combined' | 'incidents' | 'findings';

export const CategoryDonutChart: React.FC<{
  items: CategoryDistributionItem[];
  scopeMode: CategoryScopeMode;
  onScopeModeChange: (m: CategoryScopeMode) => void;
  onSelectCategory: (item: CategoryDistributionItem, mode: CategoryScopeMode) => void;
}> = ({ items, scopeMode, onScopeModeChange, onSelectCategory }) => {
  const [hiddenCats, setHiddenCats] = useState<Record<string, boolean>>({});
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);

  const getValue = (item: CategoryDistributionItem) =>
    scopeMode === 'incidents'
      ? item.incidentsCount
      : scopeMode === 'findings'
      ? item.findingsCount
      : item.combinedCount;

  const activeItems = useMemo(
    () => items.filter((item) => !hiddenCats[item.category] && getValue(item) > 0),
    [items, hiddenCats, scopeMode] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const total = useMemo(
    () => activeItems.reduce((sum, item) => sum + getValue(item), 0),
    [activeItems, scopeMode] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const toggleCategory = (cat: string) => {
    setHiddenCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  // Compute SVG donut arc strokes using circumference offsets
  const size = 196;
  const center = size / 2;
  const radius = 68;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const slices = activeItems.map((item) => {
    const val = getValue(item);
    const ratio = total > 0 ? val / total : 0;
    const dash = ratio * circumference;
    const offset = -cumulativeOffset;
    cumulativeOffset += dash;
    return { item, val, ratio, dash, offset };
  });

  const hoveredSlice = hoveredCat ? slices.find((s) => s.item.category === hoveredCat) : null;

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            توزیع موضوعی حوادث و یافته‌ها
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            طبقه‌بندی یکپارچه ۸ گانه HSE · کلیک بر روی بخش یا راهنما برای مشاهده جزئیات
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F4F7FB] dark:bg-slate-800 rounded-lg border border-[#E2E8F0] dark:border-slate-700">
          {(
            [
              { id: 'combined', label: 'ترکیبی' },
              { id: 'incidents', label: 'حوادث' },
              { id: 'findings', label: 'یافته‌ها' },
            ] as Array<{ id: CategoryScopeMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onScopeModeChange(tab.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                scopeMode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#172033] dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={PieChart} title="رکوردی برای دسته‌بندی انتخاب‌شده یافت نشد." />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-5 items-center">
          {/* Donut SVG */}
          <div className="relative flex items-center justify-center mx-auto">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="نمودار دایره‌ای توزیع دسته‌بندی HSE">
              <circle
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke="currentColor"
                className="text-[#F1F5F9] dark:text-slate-800"
                strokeWidth={strokeWidth}
              />
              <g transform={`rotate(-90 ${center} ${center})`}>
                {slices.map((s) => {
                  const isHover = hoveredCat === s.item.category;
                  return (
                    <circle
                      key={s.item.category}
                      cx={center}
                      cy={center}
                      r={radius}
                      fill="none"
                      stroke={s.item.color}
                      strokeWidth={isHover ? strokeWidth + 4 : strokeWidth}
                      strokeDasharray={`${Math.max(0, s.dash - 1.5)} ${circumference}`}
                      strokeDashoffset={s.offset}
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredCat(s.item.category)}
                      onMouseLeave={() => setHoveredCat(null)}
                      onClick={() => onSelectCategory(s.item, scopeMode)}
                    />
                  );
                })}
              </g>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-6 text-center">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100 leading-none">
                {toPersianDigits(hoveredSlice ? hoveredSlice.val : total)}
              </span>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400 mt-1 truncate max-w-[110px]">
                {hoveredSlice ? hoveredSlice.item.shortLabel : 'مجموع رکوردها'}
              </span>
              {hoveredSlice && (
                <span className="text-[11px] font-mono tabular-nums font-semibold text-[#2563EB] dark:text-blue-400">
                  {toPersianDigits(Math.round(hoveredSlice.ratio * 100))}٪
                </span>
              )}
            </div>
          </div>

          {/* Interactive Legend & Drill-down list */}
          <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
            {items.map((item) => {
              const val = getValue(item);
              const isHidden = !!hiddenCats[item.category];
              const pct = !isHidden && total > 0 ? Math.round((val / total) * 100) : 0;
              return (
                <div
                  key={item.category}
                  className={`py-2 flex items-center justify-between gap-2 text-xs ${
                    isHidden ? 'opacity-45' : ''
                  }`}
                  onMouseEnter={() => setHoveredCat(item.category)}
                  onMouseLeave={() => setHoveredCat(null)}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleCategory(item.category)}
                      aria-label={`نمایش یا مخفی‌سازی ${item.label}`}
                      title={isHidden ? 'نمایش در نمودار' : 'مخفی‌سازی موقت'}
                      className="w-3.5 h-3.5 rounded-[4px] border border-slate-300 dark:border-slate-600 shrink-0 cursor-pointer flex items-center justify-center"
                      style={{ backgroundColor: isHidden ? 'transparent' : item.color }}
                    />
                    <button
                      type="button"
                      onClick={() => val > 0 && onSelectCategory(item, scopeMode)}
                      disabled={val === 0}
                      className="text-right text-[#334155] dark:text-slate-300 font-medium truncate hover:text-[#2563EB] dark:hover:text-blue-400 disabled:hover:text-inherit cursor-pointer disabled:cursor-default"
                    >
                      {item.label}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => val > 0 && onSelectCategory(item, scopeMode)}
                    disabled={val === 0}
                    className="font-mono tabular-nums text-[#172033] dark:text-slate-100 font-semibold shrink-0 hover:underline cursor-pointer disabled:cursor-default"
                  >
                    {toPersianDigits(val)}{' '}
                    <span className="text-[#64748B] dark:text-slate-400 font-normal">
                      ({toPersianDigits(pct)}٪)
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. Corrective Action Status Stacked Bar Chart (Mutually Exclusive)
   ============================================================================ */
export type CapaStatusKey = 'open' | 'inProgress' | 'completed' | 'overdue';

const CAPA_SERIES: Array<{ key: CapaStatusKey; label: string; color: string }> = [
  { key: 'open', label: 'باز (Open)', color: '#F59E0B' },
  { key: 'inProgress', label: 'در حال اقدام', color: '#2563EB' },
  { key: 'completed', label: 'تکمیل‌شده', color: '#16A34A' },
  { key: 'overdue', label: 'معوقه (Overdue)', color: '#DC2626' },
];

export const StackedCapaChart: React.FC<{
  rows: DepartmentCapaStackRow[];
  onSelectSegment: (row: DepartmentCapaStackRow, statusFilter?: CapaStatusKey) => void;
}> = ({ rows, onSelectSegment }) => {
  const [hidden, setHidden] = useState<Record<string, boolean>>({});

  const visibleSeries = CAPA_SERIES.filter((s) => !hidden[s.key]);
  const toggle = (key: CapaStatusKey) => {
    setHidden((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (CAPA_SERIES.every((s) => next[s.key])) return prev;
      return next;
    });
  };

  const maxRowSum = Math.max(
    1,
    ...rows.map((r) => visibleSeries.reduce((s, cfg) => s + r[cfg.key], 0))
  );
  const grandTotal = rows.reduce((s, r) => s + r.total, 0);

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            وضعیت اقدامات اصلاحی (CAPA) به تفکیک واحد
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            وضعیت‌های مانع‌الجمع (هر اقدام تنها در یک وضعیت شمارش می‌شود) · کلیک برای مشاهده یافته‌های مرتبط
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {CAPA_SERIES.map((s) => {
            const isHidden = !!hidden[s.key];
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggle(s.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-opacity ${
                  isHidden
                    ? 'opacity-45 border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-[#64748B]'
                    : 'border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#172033] dark:text-slate-200'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-[3px] shrink-0" style={{ backgroundColor: s.color }} />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {rows.length === 0 || grandTotal === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={BarChart3} title="اقدام اصلاحی در بازه انتخابی یافت نشد." />
        </div>
      ) : (
        <div className="space-y-3">
          {rows
            .filter((r) => r.total > 0)
            .sort((a, b) => b.total - a.total)
            .map((row) => {
              const rowVisibleTotal = visibleSeries.reduce((s, cfg) => s + row[cfg.key], 0);
              return (
                <div key={row.department.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectSegment(row)}
                      className="font-medium text-[#172033] dark:text-slate-200 hover:text-[#2563EB] dark:hover:text-blue-400 truncate cursor-pointer text-right"
                    >
                      {row.department.name}
                    </button>
                    <span className="font-mono tabular-nums text-[11px] text-[#64748B] dark:text-slate-400 shrink-0">
                      مجموع: {toPersianDigits(rowVisibleTotal)}
                    </span>
                  </div>
                  <div className="h-6 w-full rounded-md bg-[#F4F7FB] dark:bg-slate-800 overflow-hidden flex gap-px p-0.5">
                    {visibleSeries.map((s) => {
                      const count = row[s.key];
                      if (count <= 0) return null;
                      const widthPct = (count / maxRowSum) * 100;
                      return (
                        <button
                          key={s.key}
                          type="button"
                          onClick={() => onSelectSegment(row, s.key)}
                          title={`${row.department.name} — ${s.label}: ${toPersianDigits(count)} مورد`}
                          style={{ width: `${Math.max(widthPct, 4)}%`, backgroundColor: s.color }}
                          className="h-full rounded-[4px] text-[10px] font-mono font-semibold text-white flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer"
                        >
                          {widthPct >= 7 ? toPersianDigits(count) : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   5. HSE Department Performance Radar / Spider Chart (0-100 Normalized)
   ============================================================================ */
const RADAR_COLORS = ['#2563EB', '#16A34A', '#D97706', '#7C3AED'];

const RADAR_AXES: Array<{
  key: 'inspectionCompletion' | 'actionClosure' | 'checklistCompliance' | 'trainingCompletion' | 'riskControlEffectiveness';
  label: string;
}> = [
  { key: 'inspectionCompletion', label: 'تکمیل بازرسی' },
  { key: 'actionClosure', label: 'بستن اقدامات (CAPA)' },
  { key: 'checklistCompliance', label: 'انطباق چک‌لیست' },
  { key: 'trainingCompletion', label: 'تکمیل آموزش‌ها' },
  { key: 'riskControlEffectiveness', label: 'اثربخشی کنترل ریسک' },
];

export const DepartmentRadarChart: React.FC<{
  metrics: RadarDepartmentMetrics[];
  selectedDeptIds: string[];
  onToggleDepartment: (deptId: string) => void;
  onInspectDepartment: (m: RadarDepartmentMetrics) => void;
}> = ({ metrics, selectedDeptIds, onToggleDepartment, onInspectDepartment }) => {
  const [showMethod, setShowMethod] = useState(false);

  const selectedMetrics = useMemo(
    () =>
      selectedDeptIds
        .map((id) => metrics.find((m) => m.department.id === id))
        .filter((m): m is RadarDepartmentMetrics => Boolean(m)),
    [metrics, selectedDeptIds]
  );

  const size = 310;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 104;
  const levels = [20, 40, 60, 80, 100];

  const getAxisPoint = (axisIdx: number, value0to100: number) => {
    const angle = -Math.PI / 2 + (axisIdx * 2 * Math.PI) / RADAR_AXES.length;
    const r = (Math.max(0, Math.min(100, value0to100)) / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const getLabelPoint = (axisIdx: number) => {
    const angle = -Math.PI / 2 + (axisIdx * 2 * Math.PI) / RADAR_AXES.length;
    const r = maxR + 26;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            رادار عملکرد پیشگیرانه HSE واحدها (۰ تا ۱۰۰)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            مقایسه شاخص‌های نرمال‌شده عملکردی (بدون استفاده از شمارش خام حوادث به‌عنوان امتیاز مثبت)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMethod((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-[#475569] dark:text-slate-300 hover:text-[#172033] dark:hover:text-white cursor-pointer"
        >
          <Info className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>{showMethod ? 'بستن روش محاسبه' : 'روش نرمال‌سازی شاخص‌ها'}</span>
        </button>
      </div>

      {showMethod && (
        <div className="mb-4 rounded-xl border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-[#1E293B] dark:text-slate-200 space-y-1.5 leading-relaxed">
          <div className="font-semibold text-[#14243A] dark:text-blue-200">
            مستندات نرمال‌سازی شاخص‌ها (بازه ۰ تا ۱۰۰):
          </div>
          <p>• <strong>تکمیل بازرسی:</strong> (بازرسی‌های تکمیل‌شده ÷ کل بازرسی‌های برنامه‌ریزی‌شده واحد) × ۱۰۰</p>
          <p>• <strong>بستن اقدامات (CAPA):</strong> (اقدامات تکمیل‌شده ÷ کل اقدامات اصلاحی واحد) × ۱۰۰</p>
          <p>• <strong>انطباق چک‌لیست:</strong> میانگین درصد آیتم‌های منطبق از کل آیتم‌های ارزیابی‌شده در بازرسی‌های تکمیل‌شده</p>
          <p>• <strong>تکمیل آموزش‌ها:</strong> (دوره‌های آموزشی تکمیل‌شده ÷ کل آموزش‌های برنامه‌ریزی‌شده واحد) × ۱۰۰</p>
          <p>• <strong>اثربخشی کنترل ریسک:</strong> میانگین نسبت کاهش نمره ریسک اولیه به ریسک باقیمانده: (Initial − Residual) ÷ max(1, Initial − 1) × ۱۰۰</p>
          <p className="text-[#B45309] dark:text-amber-300 font-medium pt-1">
            تذکر تحلیلی: فراوانی خام حوادث به‌عنوان امتیاز مثبت یا منفی در این رادار استفاده نمی‌شود، زیرا کاهش گزارش‌دهی نباید به‌اشتباه عملکرد بهتر تلقی شود.
          </p>
        </div>
      )}

      {/* Department Multi-Selector */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        <span className="text-[11px] font-medium text-[#64748B] dark:text-slate-400 ml-1">
          انتخاب واحدها (حداکثر ۴ واحد):
        </span>
        {metrics.map((m) => {
          const idx = selectedDeptIds.indexOf(m.department.id);
          const isSelected = idx !== -1;
          const color = isSelected ? RADAR_COLORS[idx % RADAR_COLORS.length] : undefined;
          return (
            <button
              key={m.department.id}
              type="button"
              onClick={() => onToggleDepartment(m.department.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                isSelected
                  ? 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[#172033] dark:text-slate-100 shadow-xs'
                  : 'border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/50 text-[#64748B] dark:text-slate-400 hover:text-[#172033]'
              }`}
            >
              {isSelected && (
                <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: color }} />
              )}
              <span>{m.department.shortName}</span>
            </button>
          );
        })}
      </div>

      {selectedMetrics.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={Radar} title="حداقل یک واحد را برای مقایسه در رادار انتخاب کنید." />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-center">
          <div className="flex items-center justify-center">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="نمودار راداری عملکرد HSE واحدها">
              {/* Concentric pentagons */}
              {levels.map((lvl) => {
                const polyPts = RADAR_AXES.map((_, aIdx) => {
                  const pt = getAxisPoint(aIdx, lvl);
                  return `${pt.x},${pt.y}`;
                }).join(' ');
                return (
                  <polygon
                    key={lvl}
                    points={polyPts}
                    fill="none"
                    stroke="currentColor"
                    className="text-[#E2E8F0] dark:text-slate-800"
                    strokeWidth="1"
                  />
                );
              })}

              {/* Radial axis lines + labels */}
              {RADAR_AXES.map((axis, aIdx) => {
                const outer = getAxisPoint(aIdx, 100);
                const lbl = getLabelPoint(aIdx);
                return (
                  <g key={axis.key}>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={outer.x}
                      y2={outer.y}
                      stroke="currentColor"
                      className="text-[#E2E8F0] dark:text-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x={lbl.x}
                      y={lbl.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="fill-[#475569] dark:fill-slate-300 text-[10.5px] font-medium"
                    >
                      {axis.label}
                    </text>
                  </g>
                );
              })}

              {/* Ring scale labels */}
              {[40, 80, 100].map((lvl) => (
                <text
                  key={lvl}
                  x={cx + 6}
                  y={cy - (lvl / 100) * maxR + 3}
                  className="fill-[#94A3B8] text-[9px] font-mono"
                >
                  {toPersianDigits(lvl)}
                </text>
              ))}

              {/* Department Polygons */}
              {selectedMetrics.map((m, idx) => {
                const color = RADAR_COLORS[idx % RADAR_COLORS.length];
                const pts = RADAR_AXES.map((axis, aIdx) => {
                  const raw = m[axis.key];
                  const val = raw === null ? 0 : raw;
                  const p = getAxisPoint(aIdx, val);
                  return `${p.x},${p.y}`;
                }).join(' ');
                return (
                  <g key={m.department.id}>
                    <polygon
                      points={pts}
                      fill={color}
                      fillOpacity={0.14}
                      stroke={color}
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    {RADAR_AXES.map((axis, aIdx) => {
                      const raw = m[axis.key];
                      const val = raw === null ? 0 : raw;
                      const p = getAxisPoint(aIdx, val);
                      return (
                        <circle
                          key={axis.key}
                          cx={p.x}
                          cy={p.y}
                          r={3.5}
                          fill={color}
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                        />
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Numeric Comparison Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right border border-[#EDF1F5] dark:border-slate-800 rounded-lg overflow-hidden">
              <thead className="bg-[#F8FAFC] dark:bg-slate-800/70 text-[#475569] dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">واحد</th>
                  {RADAR_AXES.map((a) => (
                    <th key={a.key} className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                      {a.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                {selectedMetrics.map((m, idx) => {
                  const color = RADAR_COLORS[idx % RADAR_COLORS.length];
                  return (
                    <tr
                      key={m.department.id}
                      onClick={() => onInspectDepartment(m)}
                      className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 font-medium text-[#172033] dark:text-slate-100 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: color }} />
                          {m.department.shortName}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums">{toPersianDigits(m.inspectionCompletion)}٪</td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums">{toPersianDigits(m.actionClosure)}٪</td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums">{toPersianDigits(m.checklistCompliance)}٪</td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums">
                        {m.trainingCompletion === null ? '—' : `${toPersianDigits(m.trainingCompletion)}٪`}
                      </td>
                      <td className="py-2.5 px-2.5 font-mono tabular-nums">{toPersianDigits(m.riskControlEffectiveness)}٪</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {selectedMetrics.some((m) => m.trainingCompletion === null) && (
              <p className="text-[11px] text-[#64748B] dark:text-slate-400 mt-2">
                توضیح: علامت «—» در ستون آموزش نشان‌دهنده نبود سابقه آموزشی ثبت‌شده در منبع داده جاری است.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   6. Additional A — Risk Distribution Card (Stacked Bar / Donut View)
   ============================================================================ */
export const RiskDistributionChart: React.FC<{
  items: RiskDistributionItem[];
  onSelectRiskBand: (item: RiskDistributionItem) => void;
}> = ({ items, onSelectRiskBand }) => {
  const [viewMode, setViewMode] = useState<'stacked' | 'donut'>('stacked');
  const totalResidual = items.reduce((s, i) => s + i.residualCount, 0);
  const totalInitial = items.reduce((s, i) => s + i.initialCount, 0);

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            توزیع سطوح ریسک (ماتریس ۵×۵)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            مقایسه ریسک اولیه و باقیمانده در سطوح کم، متوسط، بالا و بحرانی
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F4F7FB] dark:bg-slate-800 rounded-lg border border-[#E2E8F0] dark:border-slate-700">
          <button
            type="button"
            onClick={() => setViewMode('stacked')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
              viewMode === 'stacked'
                ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            میله‌ای پشته‌ای
          </button>
          <button
            type="button"
            onClick={() => setViewMode('donut')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
              viewMode === 'donut'
                ? 'bg-white dark:bg-slate-900 text-[#14243A] dark:text-slate-100 shadow-xs'
                : 'text-[#64748B] dark:text-slate-400'
            }`}
          >
            فهرست تفکیکی
          </button>
        </div>
      </div>

      {totalResidual === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={ShieldAlert} title="ارزیابی ریسکی در این بازه ثبت نشده است." />
        </div>
      ) : viewMode === 'stacked' ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#172033] dark:text-slate-200">
                ریسک باقیمانده (پس از کنترل‌ها)
              </span>
              <span className="font-mono tabular-nums text-[#64748B]">
                {toPersianDigits(totalResidual)} ارزیابی
              </span>
            </div>
            <div className="h-7 w-full rounded-lg bg-[#F4F7FB] dark:bg-slate-800 overflow-hidden flex gap-px p-0.5">
              {items.map((item) => {
                if (item.residualCount === 0) return null;
                const pct = (item.residualCount / totalResidual) * 100;
                return (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => onSelectRiskBand(item)}
                    style={{ width: `${Math.max(pct, 5)}%`, backgroundColor: item.color }}
                    title={`${item.label}: ${toPersianDigits(item.residualCount)}`}
                    className="h-full rounded-[5px] text-[11px] font-mono font-semibold text-white flex items-center justify-center hover:opacity-90 cursor-pointer"
                  >
                    {pct >= 9 ? toPersianDigits(item.residualCount) : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#64748B] dark:text-slate-400">
                ریسک اولیه (پیش از کنترل‌های تکمیلی)
              </span>
              <span className="font-mono tabular-nums text-[#64748B]">
                {toPersianDigits(totalInitial)} ارزیابی
              </span>
            </div>
            <div className="h-5 w-full rounded-lg bg-[#F4F7FB] dark:bg-slate-800 overflow-hidden flex gap-px p-0.5 opacity-80">
              {items.map((item) => {
                if (item.initialCount === 0) return null;
                const pct = (item.initialCount / Math.max(1, totalInitial)) * 100;
                return (
                  <div
                    key={item.level}
                    style={{ width: `${Math.max(pct, 4)}%`, backgroundColor: item.color }}
                    title={`ریسک اولیه ${item.label}: ${toPersianDigits(item.initialCount)}`}
                    className="h-full rounded-[4px] text-[10px] font-mono font-semibold text-white flex items-center justify-center"
                  >
                    {pct >= 10 ? toPersianDigits(item.initialCount) : ''}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {items.map((item) => (
              <button
                key={item.level}
                type="button"
                onClick={() => item.residualCount > 0 && onSelectRiskBand(item)}
                disabled={item.residualCount === 0}
                className="rounded-lg border border-[#EDF1F5] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/40 p-2.5 text-right hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer disabled:cursor-default"
              >
                <div className="flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-slate-300">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: item.color }} />
                  <span className="truncate">{item.label}</span>
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-[#172033] dark:text-slate-100">
                  {toPersianDigits(item.residualCount)}
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
          {items.map((item) => {
            const pct = totalResidual > 0 ? Math.round((item.residualCount / totalResidual) * 100) : 0;
            return (
              <button
                key={item.level}
                type="button"
                onClick={() => item.residualCount > 0 && onSelectRiskBand(item)}
                disabled={item.residualCount === 0}
                className="w-full py-2.5 flex items-center justify-between text-xs gap-2 hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40 px-2 rounded-lg cursor-pointer disabled:cursor-default"
              >
                <span className="inline-flex items-center gap-2 font-medium text-[#172033] dark:text-slate-200">
                  <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
                <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-100">
                  {toPersianDigits(item.residualCount)} ({toPersianDigits(pct)}٪)
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   7. Additional C — Incident Time Heat Map (Frequency Analysis Only)
   ============================================================================ */
export const IncidentTimeHeatMap: React.FC<{
  cells: HeatmapCell[];
  maxCount: number;
  totalEvents: number;
  onCellClick: (cell: HeatmapCell) => void;
}> = ({ cells, maxCount, totalEvents, onCellClick }) => {
  const [hoveredCell, setHoveredCell] = useState<HeatmapCell | null>(null);

  const getCellStyle = (count: number) => {
    if (count === 0 || maxCount === 0) {
      return 'bg-[#F8FAFC] dark:bg-slate-800/60 text-[#94A3B8] dark:text-slate-600 border-[#EDF1F5] dark:border-slate-800';
    }
    const ratio = count / maxCount;
    if (ratio <= 0.25) {
      return 'bg-blue-100 dark:bg-blue-950/60 text-[#1E40AF] dark:text-blue-200 border-blue-200 dark:border-blue-900';
    }
    if (ratio <= 0.55) {
      return 'bg-blue-300 dark:bg-blue-800/80 text-[#0F172A] dark:text-white border-blue-400 dark:border-blue-700';
    }
    if (ratio <= 0.8) {
      return 'bg-amber-400 dark:bg-amber-600 text-[#0F172A] dark:text-white border-amber-500';
    }
    return 'bg-[#DC2626] dark:bg-red-600 text-white border-red-700';
  };

  return (
    <div className={`${UI_CARD} p-5 flex flex-col print-break-inside-avoid`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            نقشه حرارتی زمان وقوع رویدادها (روز هفته × ساعت شبانه‌روز)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
            تحلیل فراوانی زمانی (Frequency Analysis) — این نمودار صرفاً الگوی تراکم زمانی است و ارزیابی ریسک محسوب نمی‌شود.
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
          <span>کمتر</span>
          <span className="w-3.5 h-3.5 rounded-xs bg-[#F8FAFC] border border-[#E2E8F0]" />
          <span className="w-3.5 h-3.5 rounded-xs bg-blue-100 border border-blue-200" />
          <span className="w-3.5 h-3.5 rounded-xs bg-blue-300 border border-blue-400" />
          <span className="w-3.5 h-3.5 rounded-xs bg-amber-400 border border-amber-500" />
          <span className="w-3.5 h-3.5 rounded-xs bg-[#DC2626] border border-red-700" />
          <span>بیشتر</span>
        </div>
      </div>

      {totalEvents === 0 ? (
        <div className="flex-1 flex items-center justify-center py-8">
          <EmptyState icon={Clock} title="رویدادی برای ترسیم نقشه حرارتی زمانی ثبت نشده است." />
        </div>
      ) : (
        <>
          <div className="w-full min-w-0 pb-2">
            <div className="w-full min-w-0">
              {/* Hour header */}
              <div className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] sm:grid-cols-[76px_repeat(24,minmax(0,1fr))] gap-0.5 sm:gap-1 mb-1 text-[8px] sm:text-[10px] font-mono tabular-nums text-[#64748B] dark:text-slate-400 text-center">
                <div className="text-right pr-0.5 sm:pr-1 font-sans font-medium">روز/ساعت</div>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h}>{toPersianDigits(String(h).padStart(2, '0'))}</div>
                ))}
              </div>

              {/* 7 Jalali weekday rows */}
              <div className="space-y-1">
                {JALALI_WEEKDAY_LABELS.map((dayLabel, wIdx) => {
                  const rowCells = cells.filter((c) => c.weekdayIndex === wIdx);
                  return (
                    <div
                      key={dayLabel}
                      className="grid grid-cols-[42px_repeat(24,minmax(0,1fr))] sm:grid-cols-[76px_repeat(24,minmax(0,1fr))] gap-0.5 sm:gap-1 items-center"
                    >
                      <div className="text-[8px] sm:text-[11px] font-medium text-[#334155] dark:text-slate-300 truncate pr-0.5 sm:pr-1">
                        {dayLabel}
                      </div>
                      {rowCells.map((cell) => (
                        <button
                          key={`${wIdx}-${cell.hour}`}
                          type="button"
                          onMouseEnter={() => setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          onClick={() => cell.count > 0 && onCellClick(cell)}
                          disabled={cell.count === 0}
                          title={`${cell.weekdayLabel} ساعت ${toPersianDigits(String(cell.hour).padStart(2, '0'))}:۰۰ — ${toPersianDigits(cell.count)} رویداد`}
                          className={`h-5 sm:h-7 min-w-0 rounded-[3px] sm:rounded-[5px] border text-[7px] sm:text-[10px] font-mono tabular-nums font-semibold flex items-center justify-center transition-transform ${
                            cell.count > 0 ? 'hover:scale-105 cursor-pointer' : 'cursor-default'
                          } ${getCellStyle(cell.count)}`}
                        >
                          {cell.count > 0 ? toPersianDigits(cell.count) : ''}
                        </button>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-2 min-h-[34px] rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800 px-3 py-1.5 flex items-center justify-between text-xs">
            {hoveredCell ? (
              <>
                <span className="font-medium text-[#172033] dark:text-slate-100">
                  {hoveredCell.weekdayLabel} · بازه ساعتی {toPersianDigits(String(hoveredCell.hour).padStart(2, '0'))}:۰۰ تا{' '}
                  {toPersianDigits(String((hoveredCell.hour + 1) % 24).padStart(2, '0'))}:۰۰
                </span>
                <span className="font-mono tabular-nums font-semibold text-[#2563EB] dark:text-blue-400">
                  {toPersianDigits(hoveredCell.count)} رویداد ثبت‌شده
                </span>
              </>
            ) : (
              <span className="text-[#64748B] dark:text-slate-400">
                نشانگر را روی خانه‌های جدول قرار دهید یا روی خانه‌های دارای آمار کلیک کنید تا فهرست رویدادها باز شود.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
