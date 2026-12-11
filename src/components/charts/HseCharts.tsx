import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { toPersianDigits } from '../../utils/jalali';
import { EmptyState } from '../ui/EmptyState';
import { UI_CARD } from '../ui/styles';

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  unit?: string;
  emptyText?: string;
}> = ({ title, subtitle, data, unit = '', emptyText = 'داده‌ای برای نمایش وجود ندارد.' }) => {
  const maxVal = Math.max(1, ...data.map((d) => d.value));

  return (
    <div className={`${UI_CARD} p-5 flex flex-col`}>
      <div className="mb-4">
        <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">{title}</h3>
        {subtitle && (
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {data.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState icon={BarChart3} title={emptyText} />
        </div>
      ) : (
        <div className="space-y-3.5">
          {data.map((item) => {
            const pct = Math.round((item.value / maxVal) * 100);
            return (
              <div key={item.label} className="space-y-1.5 group">
                <div className="flex items-center justify-between text-xs gap-2">
                  <span className="text-[#334155] dark:text-slate-300 font-medium truncate">
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#172033] dark:text-slate-100 shrink-0">
                    {toPersianDigits(item.value)}
                    {unit ? ` ${unit}` : ''}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-md bg-[#F4F7FB] dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-md transition-all duration-300 group-hover:opacity-90"
                    style={{
                      width: `${Math.max(pct, item.value > 0 ? 3 : 0)}%`,
                      backgroundColor: item.color || '#2563EB',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const TrendLineChart: React.FC<{
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
}> = ({
  title,
  subtitle,
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#2563EB',
  secondaryColor = '#D97706',
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 540;
  const h = 210;
  const padX = 34;
  const padY = 24;

  const maxVal = Math.max(
    1,
    ...data.map((d) => Math.max(d.value, d.secondaryValue ?? 0))
  );

  const getCoords = (idx: number, val: number) => {
    const x =
      data.length <= 1
        ? w / 2
        : padX + (idx / (data.length - 1)) * (w - padX * 2);
    const y = h - padY - (val / maxVal) * (h - padY * 2);
    return { x, y };
  };

  const primaryPoints = data
    .map((d, i) => {
      const { x, y } = getCoords(i, d.value);
      return `${x},${y}`;
    })
    .join(' ');

  const secondaryPoints = secondaryLabel
    ? data
        .map((d, i) => {
          const { x, y } = getCoords(i, d.secondaryValue ?? 0);
          return `${x},${y}`;
        })
        .join(' ')
    : '';

  const hoveredItem = hoverIdx !== null ? data[hoverIdx] : null;
  const hoveredCoords = hoverIdx !== null && hoveredItem ? getCoords(hoverIdx, hoveredItem.value) : null;

  return (
    <div className={`${UI_CARD} p-5 flex flex-col`}>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-[#475569] dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-[3px] rounded-full inline-block" style={{ backgroundColor: primaryColor }} />
            {primaryLabel}
          </span>
          {secondaryLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-[2px] inline-block border-t-2 border-dashed"
                style={{ borderColor: secondaryColor }}
              />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      {data.length === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState icon={BarChart3} title="داده‌ای در بازه انتخابی ثبت نشده است." />
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${w} ${h}`}
            className="w-full h-52 overflow-visible"
            role="img"
            aria-label={title}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = h - padY - step * (h - padY * 2);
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

            {/* Hover crosshair */}
            {hoveredCoords && (
              <line
                x1={hoveredCoords.x}
                y1={padY}
                x2={hoveredCoords.x}
                y2={h - padY}
                stroke="#CBD5E1"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}

            {data.length > 1 && (
              <polyline
                fill="none"
                stroke={primaryColor}
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={primaryPoints}
              />
            )}

            {secondaryLabel && data.length > 1 && (
              <polyline
                fill="none"
                stroke={secondaryColor}
                strokeWidth="2"
                strokeDasharray="5 3"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={secondaryPoints}
              />
            )}

            {data.map((d, i) => {
              const p1 = getCoords(i, d.value);
              const isHover = hoverIdx === i;
              return (
                <g
                  key={d.label}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  {/* Invisible wider hit target */}
                  <rect
                    x={p1.x - 18}
                    y={padY - 6}
                    width={36}
                    height={h - padY * 2 + 12}
                    fill="transparent"
                  />
                  <circle
                    cx={p1.x}
                    cy={p1.y}
                    r={isHover ? 5.5 : 3.5}
                    fill={primaryColor}
                    stroke="#ffffff"
                    strokeWidth="2"
                  />
                  {secondaryLabel && (
                    <circle
                      cx={p1.x}
                      cy={getCoords(i, d.secondaryValue ?? 0).y}
                      r={isHover ? 5 : 3}
                      fill={secondaryColor}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  )}
                  <text
                    x={p1.x}
                    y={h - 4}
                    textAnchor="middle"
                    className={`text-[11px] transition-colors ${
                      isHover
                        ? 'fill-[#172033] dark:fill-slate-100 font-semibold'
                        : 'fill-[#64748B] dark:fill-slate-400'
                    }`}
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Interactive Point Details */}
          <div className="mt-3 min-h-[34px] rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            {hoveredItem ? (
              <>
                <span className="font-semibold text-[#172033] dark:text-slate-100">
                  {hoveredItem.label}
                </span>
                <div className="flex items-center gap-3 font-mono tabular-nums text-[#475569] dark:text-slate-300">
                  <span>
                    {primaryLabel}:{' '}
                    <strong className="text-[#172033] dark:text-white">
                      {toPersianDigits(hoveredItem.value)}
                    </strong>
                  </span>
                  {secondaryLabel && (
                    <span>
                      {secondaryLabel}:{' '}
                      <strong className="text-[#172033] dark:text-white">
                        {toPersianDigits(hoveredItem.secondaryValue ?? 0)}
                      </strong>
                    </span>
                  )}
                </div>
              </>
            ) : (
              <span className="text-[#64748B] dark:text-slate-400">
                برای مشاهده آمار دقیق هر ماه، نشانگر را روی نقاط نمودار قرار دهید.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const BreakdownListCard: React.FC<{
  title: string;
  subtitle?: string;
  items: ChartDatum[];
}> = ({ title, subtitle, items }) => {
  const total = items.reduce((sum, i) => sum + i.value, 0);

  return (
    <div className={`${UI_CARD} p-5 flex flex-col`}>
      <div className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">{title}</h3>
          {subtitle && (
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        <span className="text-xs font-mono tabular-nums font-medium text-[#475569] dark:text-slate-300 bg-[#F4F7FB] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 rounded-md px-2 py-0.5 shrink-0">
          مجموع: {toPersianDigits(total)}
        </span>
      </div>

      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <EmptyState icon={BarChart3} title="موردی ثبت نشده است." />
        </div>
      ) : (
        <>
          <div className="h-3 w-full rounded-md overflow-hidden flex bg-[#F4F7FB] dark:bg-slate-800 mb-4 gap-px">
            {items.map((item) => {
              const pct = (item.value / total) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={item.label}
                  style={{ width: `${pct}%`, backgroundColor: item.color || '#2563EB' }}
                  title={`${item.label}: ${toPersianDigits(item.value)}`}
                  className="transition-all duration-300"
                />
              );
            })}
          </div>
          <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
            {items.map((item) => {
              const pct = total > 0 ? Math.round((item.value / total) * 100) : 0;
              return (
                <div key={item.label} className="py-2.5 flex items-center justify-between text-xs gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: item.color || '#2563EB' }}
                    />
                    <span className="text-[#334155] dark:text-slate-300 font-medium truncate">
                      {item.label}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-[#172033] dark:text-slate-100 font-semibold shrink-0">
                    {toPersianDigits(item.value)}{' '}
                    <span className="text-[#64748B] dark:text-slate-400 font-normal">
                      ({toPersianDigits(pct)}٪)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
