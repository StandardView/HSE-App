import React from 'react';

interface TooltipProps {
  label: string;
  children: React.ReactNode;
  position?: 'top' | 'bottom' | 'left' | 'right';
}

export const Tooltip: React.FC<TooltipProps> = ({ label, children, position = 'bottom' }) => {
  const posClasses =
    position === 'top'
      ? 'bottom-full mb-2 left-1/2 -translate-x-1/2'
      : position === 'left'
      ? 'right-full mr-2 top-1/2 -translate-y-1/2'
      : position === 'right'
      ? 'left-full ml-2 top-1/2 -translate-y-1/2'
      : 'top-full mt-2 left-1/2 -translate-x-1/2';

  return (
    <span className="relative inline-flex group/tooltip">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none opacity-0 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 transition-opacity duration-150 absolute z-50 ${posClasses} whitespace-nowrap rounded-lg bg-[#14243A] dark:bg-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-white shadow-md`}
      >
        {label}
      </span>
    </span>
  );
};
