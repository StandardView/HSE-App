import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-2xl',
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

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 hse-fade-enter"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#14243A]/55 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 w-full ${maxWidthClass} max-h-[90vh] max-h-[90dvh] rounded-2xl bg-white dark:bg-slate-900 border border-[#E2E8F0] dark:border-slate-800 shadow-[0_20px_44px_rgba(20,36,58,0.18)] flex flex-col overflow-hidden hse-modal-enter`}
      >
        <div className="px-5 py-4 border-b border-[#EDF1F5] dark:border-slate-800 flex items-start justify-between gap-4 bg-[#F8FAFC]/70 dark:bg-slate-900 shrink-0">
          <div className="min-w-0">
            {subtitle && (
              <div className="text-xs font-mono text-[#64748B] dark:text-slate-400 mb-0.5 truncate">
                {subtitle}
              </div>
            )}
            <h3 className="text-base font-semibold text-[#172033] dark:text-slate-100 leading-snug">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            title="بستن (Esc)"
            className="p-2 -m-1 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-slate-200/70 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 border-t border-[#EDF1F5] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900/80 flex items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
