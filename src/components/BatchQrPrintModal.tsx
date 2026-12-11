import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileText,
  Image as ImageIcon,
  Layers,
  Scissors,
  Search,
} from 'lucide-react';
import type { Asset, HotelLocation } from '../types/hse';
import { ASSET_STATUS_LABELS, ASSET_TYPE_LABELS } from '../services/permissions';
import { toPersianDigits } from '../utils/jalali';
import { triggerDownload } from '../utils/exportUtils';
import {
  chunkLabelsIntoPages,
  generateA4BatchQrPdfBlob,
  generateA4BatchQrPngOrZip,
  LABELS_PER_PAGE,
  mapAssetsToBatchLabels,
  type QrBatchLabelItem,
} from '../services/qrBatchPrint';
import { Modal } from './ui/Modal';
import {
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_FILTER_INPUT_CLASS,
  UI_LABEL_CLASS,
} from './ui/styles';

export interface BatchQrPrintModalProps {
  open: boolean;
  onClose: () => void;
  allAssets: Asset[];
  filteredAssets: Asset[];
  locations: HotelLocation[];
  isDemo: boolean;
  initialSelectedIds?: string[];
  showToast: (type: 'success' | 'error' | 'warning', message: string) => void;
}

type PrintScope = 'selected' | 'all';

export const BatchQrPrintModal: React.FC<BatchQrPrintModalProps> = ({
  open,
  onClose,
  allAssets,
  filteredAssets,
  locations,
  isDemo,
  initialSelectedIds,
  showToast,
}) => {
  const hasTableFilter = filteredAssets.length !== allAssets.length;

  const [scope, setScope] = useState<PrintScope>('selected');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      return new Set(initialSelectedIds);
    }
    return new Set(allAssets.map((a) => a.id));
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showCutLines, setShowCutLines] = useState(true);
  const [previewPage, setPreviewPage] = useState(1);
  const [previewQrs, setPreviewQrs] = useState<Record<string, string>>({});
  const [exportingType, setExportingType] = useState<'png' | 'pdf' | null>(null);
  const [progressInfo, setProgressInfo] = useState<{ current: number; total: number } | null>(null);

  // Sync when modal opens or underlying asset list changes
  useEffect(() => {
    if (!open) return;
    setPreviewPage(1);
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      setScope('selected');
      setSelectedIds(new Set(initialSelectedIds));
      return;
    }
    setSelectedIds((prev) => {
      const valid = new Set(allAssets.map((a) => a.id));
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
      });
      if (next.size === 0 && prev.size === 0 && allAssets.length > 0) {
        return new Set(allAssets.map((a) => a.id));
      }
      return next;
    });
  }, [open, allAssets, initialSelectedIds]);

  const locationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const loc of locations) {
      map.set(loc.id, loc.name);
    }
    return map;
  }, [locations]);

  const visibleChecklistAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allAssets.filter((a) => {
      if (typeFilter !== 'all' && a.asset_type !== typeFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (q) {
        const locName = (locationMap.get(a.location_id) || '').toLowerCase();
        if (
          !a.asset_code.toLowerCase().includes(q) &&
          !a.qr_token.toLowerCase().includes(q) &&
          !a.name.toLowerCase().includes(q) &&
          !locName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [allAssets, searchQuery, typeFilter, statusFilter, locationMap]);

  const targetAssets = useMemo(() => {
    if (scope === 'all') return allAssets;
    return allAssets.filter((a) => selectedIds.has(a.id));
  }, [scope, allAssets, selectedIds]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const targetLabels = useMemo<QrBatchLabelItem[]>(
    () => mapAssetsToBatchLabels(targetAssets, locations, origin),
    [targetAssets, locations, origin]
  );

  const pages = useMemo(() => chunkLabelsIntoPages(targetLabels, LABELS_PER_PAGE), [targetLabels]);
  const totalPages = pages.length;

  useEffect(() => {
    if (totalPages === 0) {
      setPreviewPage(1);
    } else if (previewPage > totalPages) {
      setPreviewPage(totalPages);
    }
  }, [totalPages, previewPage]);

  const currentPreviewItems = useMemo(
    () => (totalPages > 0 ? pages[Math.min(previewPage, totalPages) - 1] || [] : []),
    [pages, previewPage, totalPages]
  );

  useEffect(() => {
    if (!open || currentPreviewItems.length === 0) return;
    let cancelled = false;

    Promise.all(
      currentPreviewItems.map(async (item) => {
        const url = await QRCode.toDataURL(item.qrUrl, {
          width: 180,
          margin: 0,
          errorCorrectionLevel: 'M',
          color: { dark: '#0F172A', light: '#FFFFFF' },
        });
        return [item.assetId, url] as const;
      })
    )
      .then((entries) => {
        if (cancelled) return;
        setPreviewQrs((prev) => {
          const next = { ...prev };
          for (const [id, dataUrl] of entries) {
            next[id] = dataUrl;
          }
          return next;
        });
      })
      .catch(() => {
        // ignore preview failure
      });

    return () => {
      cancelled = true;
    };
  }, [open, currentPreviewItems]);

  const toggleAssetSelection = (assetId: string) => {
    setScope('selected');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(assetId)) {
        next.delete(assetId);
      } else {
        next.add(assetId);
      }
      return next;
    });
  };

  const selectAllVisible = () => {
    setScope('selected');
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const a of visibleChecklistAssets) next.add(a.id);
      return next;
    });
  };

  const deselectAll = () => {
    setScope('selected');
    setSelectedIds(new Set());
  };

  const selectTableFiltered = () => {
    setScope('selected');
    setSelectedIds(new Set(filteredAssets.map((a) => a.id)));
  };

  const handleExportPng = async () => {
    if (targetLabels.length === 0) {
      showToast('warning', 'حداقل یک تجهیز را برای دریافت خروجی PNG انتخاب کنید.');
      return;
    }
    setExportingType('png');
    setProgressInfo({ current: 0, total: totalPages });
    try {
      const result = await generateA4BatchQrPngOrZip(targetLabels, {
        origin,
        showCutLines,
        isDemo,
        onProgress: (current, total) => setProgressInfo({ current, total }),
      });
      triggerDownload(result.blob, result.filename);
      if (result.mode === 'single_png') {
        showToast('success', `فایل PNG با کیفیت ۳۰۰ DPI (${result.filename}) آماده و دانلود شد.`);
      } else {
        showToast(
          'success',
          `فایل ZIP (${result.filename}) شامل ${toPersianDigits(result.pageCount)} تصویر PNG ۳۰۰ DPI دانلود شد.`
        );
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در تولید خروجی PNG');
    } finally {
      setExportingType(null);
      setProgressInfo(null);
    }
  };

  const handleExportPdf = async () => {
    if (targetLabels.length === 0) {
      showToast('warning', 'حداقل یک تجهیز را برای دریافت خروجی PDF انتخاب کنید.');
      return;
    }
    setExportingType('pdf');
    setProgressInfo({ current: 0, total: totalPages });
    try {
      const blob = await generateA4BatchQrPdfBlob(targetLabels, {
        origin,
        showCutLines,
        isDemo,
        onProgress: (current, total) => setProgressInfo({ current, total }),
      });
      triggerDownload(blob, 'ARAZ_QR_Labels_A4.pdf');
      showToast(
        'success',
        `فایل PDF استاندارد A4 شامل ${toPersianDigits(totalPages)} صفحه و ${toPersianDigits(
          targetLabels.length
        )} برچسب دانلود شد.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در تولید خروجی PDF');
    } finally {
      setExportingType(null);
      setProgressInfo(null);
    }
  };

  const isBusy = exportingType !== null;

  return (
    <Modal
      open={open}
      onClose={isBusy ? () => undefined : onClose}
      title="چاپ گروهی برچسب QR Code تجهیزات"
      subtitle="صفحه‌بندی A4 عمودی (۱۲ برچسب · ۳×۴ · QR دقیقاً ۳۰×۳۰ میلی‌متر · خروجی ۳۰۰ DPI PNG و PDF واقعی)"
      maxWidthClass="max-w-5xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <div className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums">
            {isBusy && progressInfo
              ? `در حال آماده‌سازی صفحه ${toPersianDigits(progressInfo.current)} از ${toPersianDigits(
                  progressInfo.total
                )}...`
              : `${toPersianDigits(targetLabels.length)} تجهیز برای چاپ · ${toPersianDigits(totalPages)} صفحه A4`}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onClose} disabled={isBusy} className={UI_BTN_SECONDARY}>
              بستن
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              disabled={isBusy || targetLabels.length === 0}
              className={UI_BTN_NAVY}
              title={totalPages > 1 ? 'دانلود فایل ZIP شامل صفحات PNG ۳۰۰ DPI' : 'دانلود تصویر PNG ۳۰۰ DPI'}
            >
              {totalPages > 1 ? <FileArchive className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
              <span>
                {exportingType === 'png'
                  ? 'در حال تولید PNG...'
                  : totalPages > 1
                  ? `دریافت PNG (ZIP · ${toPersianDigits(totalPages)} صفحه)`
                  : 'دریافت PNG'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={isBusy || targetLabels.length === 0}
              className={UI_BTN_PRIMARY}
            >
              {exportingType === 'pdf' ? <Download className="w-4 h-4 animate-pulse" /> : <FileText className="w-4 h-4" />}
              <span>{exportingType === 'pdf' ? 'در حال ساخت PDF...' : 'دریافت PDF'}</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Right Column (RTL first): Multi-Select Checklist & Settings */}
        <div className="lg:col-span-5 space-y-3.5">
          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800">
              <div className="text-[11px] text-[#64748B]">تجهیزات انتخاب‌شده</div>
              <div className="text-lg font-bold text-[#14243A] dark:text-slate-100 tabular-nums mt-0.5">
                {toPersianDigits(targetLabels.length)}
                <span className="text-[11px] font-normal text-[#64748B] mr-1">
                  از {toPersianDigits(allAssets.length)}
                </span>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800">
              <div className="text-[11px] text-[#64748B]">تعداد صفحات A4</div>
              <div className="text-lg font-bold text-[#2563EB] dark:text-blue-400 tabular-nums mt-0.5">
                {toPersianDigits(totalPages)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800">
              <div className="text-[11px] text-[#64748B]">اندازه QR روی کاغذ</div>
              <div className="text-xs font-bold text-[#172033] dark:text-slate-200 tabular-nums mt-1.5">
                ۳۰ × ۳۰ mm
              </div>
            </div>
          </div>

          {/* Scope Toggle + Cut Lines */}
          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#172033] dark:text-slate-100">
              <Layers className="w-4 h-4 text-[#2563EB]" />
              <span>محدوده چاپ</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('selected')}
                className={`px-3 py-2 rounded-lg border text-xs transition-colors text-center cursor-pointer ${
                  scope === 'selected'
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-300 font-semibold'
                    : 'border-[#E2E8F0] dark:border-slate-700 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                }`}
              >
                فقط انتخاب‌شده‌ها ({toPersianDigits(selectedIds.size)})
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-2 rounded-lg border text-xs transition-colors text-center cursor-pointer ${
                  scope === 'all'
                    ? 'border-[#2563EB] bg-[#EFF6FF] dark:bg-blue-950/40 text-[#1D4ED8] dark:text-blue-300 font-semibold'
                    : 'border-[#E2E8F0] dark:border-slate-700 text-[#475569] dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800'
                }`}
              >
                تمام تجهیزات ({toPersianDigits(allAssets.length)})
              </button>
            </div>

            <label className="flex items-center justify-between gap-2 pt-2 border-t border-[#EDF1F5] dark:border-slate-800 cursor-pointer select-none">
              <span className="inline-flex items-center gap-1.5 text-xs text-[#334155] dark:text-slate-300">
                <Scissors className="w-3.5 h-3.5 text-[#64748B]" />
                <span>خطوط برش ظریف اطراف برچسب‌ها</span>
              </span>
              <input
                type="checkbox"
                checked={showCutLines}
                onChange={(e) => setShowCutLines(e.target.checked)}
                className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Always-Visible Multi-Select Equipment List */}
          <div className="p-3.5 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#172033] dark:text-slate-100">
                انتخاب تجهیزات ({toPersianDigits(visibleChecklistAssets.length)})
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectAllVisible}
                  className="text-[#2563EB] hover:underline font-medium cursor-pointer"
                >
                  انتخاب همه
                </button>
                <span className="text-[#CBD5E1]">|</span>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-[#64748B] hover:text-[#DC2626] hover:underline font-medium cursor-pointer"
                >
                  لغو انتخاب همه
                </button>
                {hasTableFilter && (
                  <>
                    <span className="text-[#CBD5E1]">|</span>
                    <button
                      type="button"
                      onClick={selectTableFiltered}
                      className="text-[#0F766E] hover:underline font-medium cursor-pointer"
                    >
                      نتایج فیلتر جدول ({toPersianDigits(filteredAssets.length)})
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute right-2.5 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو بر اساس نام یا کد تجهیز..."
                className={`${UI_FILTER_INPUT_CLASS} pr-8 text-xs`}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={UI_LABEL_CLASS}>نوع تجهیز</label>
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className={`${UI_FILTER_INPUT_CLASS} text-xs`}
                >
                  <option value="all">همه انواع</option>
                  {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_LABEL_CLASS}>وضعیت</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`${UI_FILTER_INPUT_CLASS} text-xs`}
                >
                  <option value="all">همه وضعیت‌ها</option>
                  {Object.entries(ASSET_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#EDF1F5] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-lg">
              {visibleChecklistAssets.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#64748B]">تجهیزی با این فیلتر یافت نشد.</div>
              ) : (
                visibleChecklistAssets.map((ast) => {
                  const isChecked = scope === 'all' ? true : selectedIds.has(ast.id);
                  const locName = locationMap.get(ast.location_id) || 'موقعیت ثبت‌نشده';
                  return (
                    <label
                      key={ast.id}
                      className={`w-full text-right px-3 py-2 flex items-start gap-2.5 text-xs transition-colors cursor-pointer select-none ${
                        isChecked
                          ? 'bg-[#EFF6FF]/60 dark:bg-blue-950/20'
                          : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggleAssetSelection(ast.id)}
                        className="w-4 h-4 accent-[#2563EB] rounded shrink-0 mt-0.5 cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#172033] dark:text-slate-100 truncate">
                            {ast.name}
                          </span>
                          <span className="font-mono text-[11px] text-[#2563EB] shrink-0">
                            {ast.asset_code}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                          {locName} · {ASSET_TYPE_LABELS[ast.asset_type]}
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Print Specs */}
          <div className="p-3 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 text-[11px] text-[#475569] dark:text-slate-300 space-y-1 leading-relaxed">
            <div className="font-semibold text-[#172033] dark:text-slate-100">مشخصات فنی چاپ استاندارد</div>
            <div>• فایل PDF: کاغذ A4 واقعی (۲۱۰×۲۹۷ mm) با QR برداری ۳۰×۳۰ mm (چاپ در مقیاس ۱۰۰٪)</div>
            <div>• فایل PNG: رزولوشن ۳۰۰ DPI (۲۴۸۰×۳۵۰۸ px) — صفحات متعدد در قالب فایل ZIP</div>
            <div>• محتوای هر برچسب: QR Code، کد تجهیز، نام تجهیز و موقعیت مکانی</div>
          </div>
        </div>

        {/* Left Column (RTL second): Live A4 Page Preview */}
        <div className="lg:col-span-7 flex flex-col space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#172033] dark:text-slate-100">
              پیش‌نمایش برگه A4 (شبکه ۳×۴ · ۱۲ برچسب در صفحه)
            </div>
            {totalPages > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={previewPage <= 1}
                  onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
                  aria-label="صفحه قبلی"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="text-xs font-medium text-[#334155] dark:text-slate-300 px-2 tabular-nums">
                  صفحه {toPersianDigits(previewPage)} از {toPersianDigits(totalPages)}
                </span>
                <button
                  type="button"
                  disabled={previewPage >= totalPages}
                  onClick={() => setPreviewPage((p) => Math.min(totalPages, p + 1))}
                  className="p-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40 cursor-pointer"
                  aria-label="صفحه بعدی"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {totalPages === 0 ? (
            <div className="flex-1 min-h-[400px] rounded-xl border border-dashed border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900/40 flex flex-col items-center justify-center p-6 text-center text-xs text-[#64748B]">
              هیچ تجهیزی انتخاب نشده است. از فهرست سمت راست حداقل یک تجهیز را تیک بزنید یا گزینه «تمام تجهیزات» را انتخاب کنید.
            </div>
          ) : (
            <div className="p-3 sm:p-4 rounded-xl bg-[#EEF2F7] dark:bg-slate-950 border border-[#E2E8F0] dark:border-slate-800 flex justify-center overflow-hidden">
              {/* True A4 Aspect Ratio Sheet (210:297) */}
              <div
                dir="ltr"
                className="w-full max-w-[440px] aspect-[210/297] bg-white text-[#0F172A] shadow-md border border-[#CBD5E1] flex flex-col justify-between relative px-[5.71%] pt-[4.38%] pb-[2.5%]"
              >
                <div className="grid grid-cols-3 grid-rows-4 flex-1 gap-x-[3.22%] gap-y-[1.85%]">
                  {Array.from({ length: LABELS_PER_PAGE }).map((_, idx) => {
                    const item = currentPreviewItems[idx];
                    if (!item) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className={`rounded-[2px] ${
                            showCutLines ? 'border border-dashed border-slate-200/70' : ''
                          }`}
                        />
                      );
                    }
                    const qrSrc = previewQrs[item.assetId];
                    return (
                      <div
                        key={item.assetId}
                        className={`flex flex-col items-center justify-between px-[5%] pt-[5.5%] pb-[4%] overflow-hidden bg-white ${
                          showCutLines ? 'border border-dashed border-[#CBD5E1]' : ''
                        }`}
                      >
                        <div className="w-[52%] aspect-square bg-white flex items-center justify-center shrink-0">
                          {qrSrc ? (
                            <img
                              src={qrSrc}
                              alt={`QR ${item.assetCode}`}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <div className="w-full h-full bg-slate-100 animate-pulse" />
                          )}
                        </div>

                        <div className="w-full text-center space-y-0.5 mt-1 overflow-hidden">
                          <div className="font-mono font-bold text-[8.5px] sm:text-[9.5px] leading-tight text-[#0F172A] truncate">
                            {item.assetCode}
                          </div>
                          <div
                            dir="rtl"
                            className="font-semibold text-[7.5px] sm:text-[8.5px] leading-[1.25] text-[#172033] line-clamp-2 break-words"
                          >
                            {item.assetName}
                          </div>
                          <div
                            dir="rtl"
                            className="text-[6.5px] sm:text-[7.5px] leading-[1.2] text-[#475569] line-clamp-2 break-words"
                          >
                            {item.locationName}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div
                  dir="rtl"
                  className="text-center text-[7px] sm:text-[8px] text-[#94A3B8] pt-1 truncate"
                >
                  {isDemo
                    ? `DEMO DATA — برچسب تجهیزات ایمنی هتل آراز · صفحه ${toPersianDigits(
                        previewPage
                      )} از ${toPersianDigits(totalPages)}`
                    : `سامانه HSE هتل آراز نوشهر · صفحه ${toPersianDigits(previewPage)} از ${toPersianDigits(
                        totalPages
                      )}`}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default BatchQrPrintModal;
