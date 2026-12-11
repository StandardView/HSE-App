import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { toPersianDigits } from '../../utils/jalali';

interface PaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  pageSize,
  totalItems,
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, page * pageSize);

  return (
    <div className="px-4 py-3 border-t border-[#EDF1F5] dark:border-slate-800 bg-[#F8FAFC]/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] dark:text-slate-400">
      <div className="tabular-nums">
        نمایش <span className="font-mono font-medium text-[#172033] dark:text-slate-200">{toPersianDigits(startItem)}</span> تا{' '}
        <span className="font-mono font-medium text-[#172033] dark:text-slate-200">{toPersianDigits(endItem)}</span> از{' '}
        <span className="font-mono font-medium text-[#172033] dark:text-slate-200">{toPersianDigits(totalItems)}</span> رکورد
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="صفحه قبلی"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[34px]"
        >
          <ChevronRight className="w-3.5 h-3.5" />
          <span>قبلی</span>
        </button>

        <span className="px-2.5 font-mono tabular-nums text-[#172033] dark:text-slate-200 font-medium">
          صفحه {toPersianDigits(page)} از {toPersianDigits(totalPages)}
        </span>

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label="صفحه بعدی"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#172033] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors min-h-[34px]"
        >
          <span>بعدی</span>
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
