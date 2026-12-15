import React, { useEffect, useState } from 'react';

interface EvidenceImagePreviewProps {
  src: string;
  alt: string;
  className?: string;
}

export const EvidenceImagePreview: React.FC<EvidenceImagePreviewProps> = ({
  src,
  alt,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="نمایش تصویر در اندازه بزرگ"
        title="برای بزرگ‌نمایی کلیک کنید"
        className="inline-block cursor-zoom-in rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        <img
          src={src}
          alt={alt}
          className={className}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="نمایش بزرگ تصویر"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          onClick={() => setIsOpen(false)}
        >
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="بستن تصویر"
            className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-3xl leading-none text-white hover:bg-white/25"
          >
            ×
          </button>
          <img
            src={src}
            alt={alt}
            className="max-h-[90vh] max-w-[95vw] object-contain"
            onClick={(event) => event.stopPropagation()}
          />
        </div>
      )}
    </>
  );
};
