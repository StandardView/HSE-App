import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Modal } from './ui/Modal';
import { UI_BTN_PRIMARY, UI_BTN_SECONDARY } from './ui/styles';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`${UI_BTN_PRIMARY} !px-3 !py-1.5 !text-xs`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">نصب اپلیکیشن (PWA)</span>
        <span className="sm:hidden">نصب</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${UI_BTN_SECONDARY} !px-3 !py-1.5 !text-xs`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>نصب در آیفون</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="نصب وب‌اپلیکیشن در iOS"
          maxWidthClass="max-w-sm"
          footer={
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className={`w-full ${UI_BTN_PRIMARY}`}
            >
              متوجه شدم
            </button>
          }
        >
          <ol className="space-y-2.5 text-sm text-[#475569] dark:text-slate-300 list-decimal list-inside leading-relaxed">
            <li>دکمه <strong>Share</strong> در نوار پایین مرورگر Safari را لمس کنید.</li>
            <li>گزینه <strong>Add to Home Screen</strong> را انتخاب نمایید.</li>
          </ol>
        </Modal>
      </>
    );
  }

  return null;
};
