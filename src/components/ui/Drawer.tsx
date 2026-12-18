import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  side?: 'right' | 'left';
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  side = 'left',
  maxWidthClass = 'max-w-md',
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const isRight = side === 'right';

  return createPortal(
    <div
      className={`hse-drawer-viewport fixed inset-0 z-50 flex ${isRight ? 'justify-start' : 'justify-end'} hse-fade-enter`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#14243A]/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} bg-white dark:bg-slate-900 hse-drawer-panel min-h-0 ${
          isRight
            ? 'border-l border-[#E2E8F0] dark:border-slate-800 hse-drawer-enter-right'
            : 'border-r border-[#E2E8F0] dark:border-slate-800 hse-drawer-enter-left'
        } shadow-[0_20px_44px_rgba(20,36,58,0.18)] flex flex-col`}
      >
        <div className="px-4 sm:px-5 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-4 border-b border-[#EDF1F5] dark:border-slate-800 flex items-center justify-between gap-3 bg-[#F8FAFC]/80 dark:bg-slate-900 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#172033] dark:text-slate-100 truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنل"
            title="بستن"
            className="p-2 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{children}</div>

        {footer && (
          <div className="px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-[#EDF1F5] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
