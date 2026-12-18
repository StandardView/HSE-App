import React from 'react';

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ title, description, actions }) => {
  return (
    <div className="flex flex-wrap items-start sm:items-center justify-between gap-4 pb-1">
      <div className="min-w-0">
        <h2 className="text-xl sm:text-2xl font-semibold text-[#172033] dark:text-slate-100 tracking-tight">
          {title}
        </h2>
        {description && (
          <p className="text-[13px] sm:text-sm text-[#64748B] dark:text-slate-400 mt-1 leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-2.5 sm:w-auto sm:shrink-0 sm:justify-end">{actions}</div>}
    </div>
  );
};
