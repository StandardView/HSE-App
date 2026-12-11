import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Download,
  Pencil,
  Package,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  Upload,
  Wrench,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import type { Asset, AssetInspection, AssetStatus, AssetType } from '../types/hse';
import {
  ASSET_STATUS_LABELS,
  ASSET_TYPE_LABELS,
  canManageAssetsAndRisks,
} from '../services/permissions';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { exportToCsv, parseCsvText, printOrDownloadQrLabel, triggerDownload } from '../utils/exportUtils';

const BatchQrPrintModal = lazy(() => import('../components/BatchQrPrintModal'));
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Pagination } from '../components/ui/Pagination';
import { getAssetStatusBadgeMeta, StatusBadge } from '../components/ui/StatusBadge';
import { Tooltip } from '../components/ui/Tooltip';
import {
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_INPUT_CLASS,
  UI_LABEL_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

const PAGE_SIZE = 15;

export const AssetsModule: React.FC = () => {
  const {
    snapshot,
    currentUser,
    selectedAssetQrTarget,
    setSelectedAssetQrTarget,
    registerAsset,
    updateAsset,
    importAssetsBulk,
    recordAssetInspection,
    showToast,
  } = useHse();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [qrInput, setQrInput] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showBatchQrModal, setShowBatchQrModal] = useState(false);
  const [isPrintingLabel, setIsPrintingLabel] = useState(false);
  const [eName, setEName] = useState('');
  const [eType, setEType] = useState<AssetType>('fire_extinguisher');
  const [eLoc, setELoc] = useState('');
  const [eDept, setEDept] = useState('');
  const [eMfg, setEMfg] = useState('');
  const [eModel, setEModel] = useState('');
  const [eSerial, setESerial] = useState('');
  const [eFreq, setEFreq] = useState<Asset['inspection_frequency']>('monthly');

  // Asset inspection form inside modal
  const [inspCond, setInspCond] = useState<AssetInspection['condition_result']>('operational');
  const [inspNotes, setInspNotes] = useState('');
  const [inspNextDue, setInspNextDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });

  // New asset form
  const [aName, setAName] = useState('');
  const [aType, setAType] = useState<AssetType>('fire_extinguisher');
  const [aLoc, setALoc] = useState(snapshot.locations[0]?.id || '');
  const [aDept, setADept] = useState(snapshot.departments[0]?.id || '');
  const [aMfg, setAMfg] = useState('آریاکوپال');
  const [aModel, setAModel] = useState('MK-2026');
  const [aSerial, setASerial] = useState('');
  const [aFreq, setAFreq] = useState<Asset['inspection_frequency']>('monthly');

  // Auto-open asset when navigated via QR link (?asset=QR-ARAZ-001)
  useEffect(() => {
    if (!selectedAssetQrTarget || !currentUser) return;
    const match = snapshot.assets.find(
      (a) =>
        a.qr_token.toLowerCase() === selectedAssetQrTarget.toLowerCase() ||
        a.asset_code.toLowerCase() === selectedAssetQrTarget.toLowerCase()
    );
    if (match) {
      setSelectedAsset(match);
    } else {
      showToast('warning', `تجهیزی با شناسه QR «${selectedAssetQrTarget}» در این سازمان یافت نشد.`);
    }
    setSelectedAssetQrTarget(null);
  }, [selectedAssetQrTarget, snapshot.assets, currentUser, setSelectedAssetQrTarget, showToast]);

  const activeAsset = useMemo(
    () => (selectedAsset ? snapshot.assets.find((a) => a.id === selectedAsset.id) || null : null),
    [selectedAsset, snapshot.assets]
  );

  // Generate QR locally in browser whenever activeAsset changes
  useEffect(() => {
    if (!activeAsset) {
      setQrDataUrl('');
      return;
    }
    const targetUrl = `${window.location.origin}/?asset=${encodeURIComponent(activeAsset.qr_token)}`;
    QRCode.toDataURL(targetUrl, { width: 220, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [activeAsset]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.assets.filter((a) => {
      if (typeFilter !== 'all' && a.asset_type !== typeFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (
        q &&
        !a.asset_code.toLowerCase().includes(q) &&
        !a.qr_token.toLowerCase().includes(q) &&
        !a.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [snapshot.assets, search, typeFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, statusFilter]);

  const paginatedAssets = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredAssets.slice(start, start + PAGE_SIZE);
  }, [filteredAssets, page]);

  const hasFilters = search.trim() !== '' || typeFilter !== 'all' || statusFilter !== 'all';
  const resetFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setStatusFilter('all');
  };

  const handleQrLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = qrInput.trim();
    if (!raw) return;
    let token = raw;
    try {
      if (raw.includes('asset=')) {
        const u = new URL(raw);
        token = u.searchParams.get('asset') || raw;
      }
    } catch {
      // plain token
    }
    const found = snapshot.assets.find(
      (a) =>
        a.qr_token.toLowerCase() === token.toLowerCase() ||
        a.asset_code.toLowerCase() === token.toLowerCase()
    );
    if (!found) {
      showToast('error', `تجهیز با کد یا QR «${token}» یافت نشد.`);
      return;
    }
    setSelectedAsset(found);
    setQrInput('');
  };

  const openEditAsset = (asset: Asset) => {
    setEName(asset.name);
    setEType(asset.asset_type);
    setELoc(asset.location_id);
    setEDept(asset.department_id);
    setEMfg(asset.manufacturer || '');
    setEModel(asset.model || '');
    setESerial(asset.serial_number || '');
    setEFreq(asset.inspection_frequency);
    setShowEditModal(true);
  };

  const handleUpdateAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAsset) return;
    try {
      await updateAsset(activeAsset.id, {
        name: eName,
        asset_type: eType,
        location_id: eLoc,
        department_id: eDept,
        manufacturer: eMfg,
        model: eModel,
        serial_number: eSerial,
        inspection_frequency: eFreq,
      });
      setShowEditModal(false);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ویرایش شناسنامه تجهیز');
    }
  };

  const handleRegisterAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = snapshot.assets.length + 1;
    const code = `ARZ-AST-${String(num).padStart(3, '0')}`;
    const qrToken = `QR-ARAZ-${String(num).padStart(3, '0')}`;
    const now = new Date();
    const next = new Date();
    next.setDate(next.getDate() + 30);
    try {
      const created = await registerAsset({
        asset_code: code,
        qr_token: qrToken,
        name: aName,
        asset_type: aType,
        location_id: aLoc,
        department_id: aDept,
        manufacturer: aMfg,
        model: aModel,
        serial_number: aSerial || `SN-${Date.now().toString().slice(-6)}`,
        inspection_frequency: aFreq,
        last_inspection_date: now.toISOString(),
        next_inspection_date: next.toISOString(),
        status: 'operational',
      });
      setAName('');
      setASerial('');
      setShowNewModal(false);
      setSelectedAsset(created);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در ثبت تجهیز');
    }
  };

  const handleRecordAssetInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAsset) return;
    try {
      await recordAssetInspection({
        assetId: activeAsset.id,
        conditionResult: inspCond,
        notes: inspNotes,
        nextDueDate: new Date(inspNextDue).toISOString(),
      });
      setInspNotes('');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا');
    }
  };

  const handleCsvImport = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const rows = parseCsvText(text);
      if (rows.length < 2) throw new Error('فایل CSV باید حداقل دارای سطر سرستون و یک ردیف داده باشد.');
      const header = rows[0];
      const dataRows = rows.slice(1).filter((r) => r.length >= 2);
      const defaultLoc = snapshot.locations[0]?.id || '';
      const defaultDept = snapshot.departments[0]?.id || '';
      const now = new Date().toISOString();
      const next = new Date(Date.now() + 30 * 86400000).toISOString();

      const startIdx = header[0]?.includes('DEMO DATA') ? 2 : 1;
      const validRows = rows.slice(startIdx);
      const mapped = validRows.map((cols, idx) => {
        const code = cols[0] || `ARZ-IMP-${Date.now()}-${idx}`;
        return {
          asset_code: code,
          qr_token: `QR-${code}`,
          name: cols[1] || `تجهیز واردشده ${idx + 1}`,
          asset_type: (Object.keys(ASSET_TYPE_LABELS).includes(cols[2]) ? cols[2] : 'other_safety') as AssetType,
          location_id: snapshot.locations.find((l) => l.name === cols[3] || l.code === cols[3])?.id || defaultLoc,
          department_id: snapshot.departments.find((d) => d.name === cols[4] || d.code === cols[4])?.id || defaultDept,
          manufacturer: cols[5] || 'نامشخص',
          model: cols[6] || 'Standard',
          serial_number: cols[7] || `IMP-${idx + 1}`,
          inspection_frequency: 'monthly' as const,
          last_inspection_date: now,
          next_inspection_date: next,
          status: (Object.keys(ASSET_STATUS_LABELS).includes(cols[8]) ? cols[8] : 'operational') as AssetStatus,
        };
      });
      if (mapped.length === 0 && dataRows.length > 0) throw new Error('ردیف معتبری برای ورود یافت نشد.');
      await importAssetsBulk(mapped);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در خواندن فایل CSV');
    }
  };

  const handleExportAssets = () => {
    exportToCsv(
      'hotel-araz-assets.csv',
      ['کد تجهیز', 'نام', 'نوع', 'موقعیت', 'واحد', 'سازنده', 'مدل', 'سریال', 'وضعیت', 'توکن QR', 'بازرسی بعدی'],
      filteredAssets.map((a) => [
        a.asset_code,
        a.name,
        ASSET_TYPE_LABELS[a.asset_type],
        snapshot.locations.find((l) => l.id === a.location_id)?.name || '',
        snapshot.departments.find((d) => d.id === a.department_id)?.name || '',
        a.manufacturer,
        a.model,
        a.serial_number,
        ASSET_STATUS_LABELS[a.status],
        a.qr_token,
        formatJalaliDate(a.next_inspection_date),
      ]),
      snapshot.organization.is_demo
    );
  };

  const handlePrintQrLabel = async () => {
    if (!activeAsset || isPrintingLabel) return;
    setIsPrintingLabel(true);
    try {
      const locName = snapshot.locations.find((l) => l.id === activeAsset.location_id)?.name || 'موقعیت ثبت‌نشده';
      const outcome = await printOrDownloadQrLabel({
        assetCode: activeAsset.asset_code,
        qrToken: activeAsset.qr_token,
        assetName: activeAsset.name,
        locationName: locName,
        qrDataUrl,
      });
      if (outcome === 'downloaded') {
        showToast('success', 'نسخه چاپی برچسب QR آماده و دانلود شد.');
      }
    } finally {
      setIsPrintingLabel(false);
    }
  };

  const handleSingleAssetExport = async (format: 'png' | 'pdf') => {
    if (!activeAsset || isPrintingLabel) return;
    setIsPrintingLabel(true);
    try {
      const {
        mapAssetsToBatchLabels,
        generateA4BatchQrPngOrZip,
        generateA4BatchQrPdfBlob,
      } = await import('../services/qrBatchPrint');
      const labels = mapAssetsToBatchLabels(
        [activeAsset],
        snapshot.locations,
        window.location.origin
      );
      if (format === 'png') {
        const res = await generateA4BatchQrPngOrZip(labels, {
          origin: window.location.origin,
          showCutLines: true,
          isDemo: snapshot.organization.is_demo,
        });
        triggerDownload(res.blob, res.filename);
        showToast('success', `تصویر PNG با کیفیت ۳۰۰ DPI (${res.filename}) دانلود شد.`);
      } else {
        const blob = await generateA4BatchQrPdfBlob(labels, {
          origin: window.location.origin,
          showCutLines: true,
          isDemo: snapshot.organization.is_demo,
        });
        triggerDownload(blob, `${activeAsset.asset_code}-QR-A4.pdf`);
        showToast('success', 'فایل PDF استاندارد A4 با QR ۳۰×۳۰ میلی‌متر دانلود شد.');
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در تولید خروجی برچسب');
    } finally {
      setIsPrintingLabel(false);
    }
  };

  const canEdit = currentUser ? canManageAssetsAndRisks(currentUser.role) : false;

  return (
    <div className="space-y-5">
      <PageHeader
        title="تجهیزات ایمنی و کدهای QR"
        description="شناسنامه تجهیزات اطفای حریق، کمک‌های اولیه و ایمنی هتل به همراه تولید و چاپ برچسب QR Code"
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowBatchQrModal(true)}
              className={UI_BTN_NAVY}
            >
              <Printer className="w-4 h-4" />
              <span>چاپ گروهی QR Code</span>
            </button>
            <button type="button" onClick={handleExportAssets} className={UI_BTN_SECONDARY}>
              <Download className="w-4 h-4" />
              <span>خروجی CSV</span>
            </button>
            {canEdit && (
              <>
                <label className={`${UI_BTN_SECONDARY} cursor-pointer`}>
                  <Upload className="w-4 h-4" />
                  <span>ورود گروهی CSV</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => handleCsvImport(e.target.files?.[0] || null)}
                  />
                </label>
                <button type="button" onClick={() => setShowNewModal(true)} className={UI_BTN_PRIMARY}>
                  <Plus className="w-4 h-4" />
                  <span>ثبت تجهیز جدید</span>
                </button>
              </>
            )}
          </>
        }
      />

      {/* QR Quick Lookup + Filters */}
      <div className={`${UI_CARD} p-4 space-y-4`}>
        <form onSubmit={handleQrLookup} className="flex flex-wrap items-end gap-3 pb-4 border-b border-[#EDF1F5] dark:border-slate-800">
          <div className="flex-1 min-w-[240px]">
            <label className={UI_LABEL_CLASS}>جستجوی سریع با کد یا اسکن QR Code</label>
            <div className="relative">
              <QrCode className="w-4 h-4 text-[#2563EB] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="مثال: QR-ARAZ-002 یا ARZ-AST-002 یا لینک QR"
                className={`${UI_FILTER_INPUT_CLASS} pr-9`}
              />
            </div>
          </div>
          <button type="submit" className={UI_BTN_NAVY}>
            <QrCode className="w-4 h-4" />
            <span>باز کردن پرونده QR</span>
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={UI_LABEL_CLASS}>جستجو در فهرست</label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#64748B] absolute right-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="نام، کد تجهیز یا توکن QR..."
                className={`${UI_FILTER_INPUT_CLASS} pr-9`}
              />
            </div>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>نوع تجهیز</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={UI_FILTER_INPUT_CLASS}
            >
              <option value="all">همه انواع تجهیزات ({toPersianDigits(snapshot.assets.length)})</option>
              {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={UI_LABEL_CLASS}>وضعیت</label>
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className={UI_FILTER_INPUT_CLASS}
              >
                <option value="all">همه وضعیت‌ها</option>
                {Object.entries(ASSET_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
              {hasFilters && (
                <Tooltip label="حذف فیلترها" position="top">
                  <button
                    type="button"
                    onClick={resetFilters}
                    aria-label="حذف فیلترها"
                    className="p-2 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#64748B] hover:text-[#172033] min-w-[38px] min-h-[38px] flex items-center justify-center shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Assets Table */}
      <div className={UI_TABLE_CONTAINER}>
        {filteredAssets.length === 0 ? (
          <EmptyState
            icon={Package}
            title="تجهیزی با این فیلتر یافت نشد"
            description="معیارهای جستجو را تغییر دهید یا تجهیز جدید ثبت کنید."
            action={
              hasFilters ? (
                <button type="button" onClick={resetFilters} className={UI_BTN_SECONDARY}>
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>حذف فیلترها</span>
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-[13px] text-right">
                <thead className={UI_TABLE_THEAD}>
                  <tr>
                    <th className={UI_TABLE_TH}>کد تجهیز</th>
                    <th className={UI_TABLE_TH}>نام تجهیز</th>
                    <th className={UI_TABLE_TH}>نوع</th>
                    <th className={UI_TABLE_TH}>موقعیت</th>
                    <th className={UI_TABLE_TH}>بازرسی بعدی</th>
                    <th className={UI_TABLE_TH}>وضعیت</th>
                    <th className={`${UI_TABLE_TH} text-center`}>کد QR و سوابق</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                  {paginatedAssets.map((ast) => {
                    const loc = snapshot.locations.find((l) => l.id === ast.location_id);
                    const badgeMeta = getAssetStatusBadgeMeta(ast.status);
                    return (
                      <tr key={ast.id} className={UI_TABLE_ROW}>
                        <td className="py-3.5 px-4 font-mono tabular-nums font-semibold text-[#14243A] dark:text-blue-300 whitespace-nowrap">
                          {ast.asset_code}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#172033] dark:text-slate-100">
                          {ast.name}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300">
                          {ASSET_TYPE_LABELS[ast.asset_type]}
                        </td>
                        <td className="py-3.5 px-4 text-[#475569] dark:text-slate-300">
                          {loc?.name || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-[#475569] dark:text-slate-300 whitespace-nowrap">
                          {formatJalaliDate(ast.next_inspection_date)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusBadge
                            tone={badgeMeta.tone}
                            icon={badgeMeta.icon}
                            label={ASSET_STATUS_LABELS[ast.status]}
                          />
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setSelectedAsset(ast)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-[#EFF6FF] hover:border-blue-300 hover:text-[#2563EB] dark:hover:bg-slate-800 px-3 py-1.5 text-xs font-medium text-[#172033] dark:text-slate-200 transition-colors min-h-[34px] cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>پرونده و QR</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#EDF1F5] dark:divide-slate-800">
              {paginatedAssets.map((ast) => {
                const loc = snapshot.locations.find((l) => l.id === ast.location_id);
                const badgeMeta = getAssetStatusBadgeMeta(ast.status);
                return (
                  <div key={ast.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-mono font-semibold text-[#2563EB]">
                          {ast.asset_code} · {ast.qr_token}
                        </div>
                        <h3 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                          {ast.name}
                        </h3>
                      </div>
                      <StatusBadge
                        tone={badgeMeta.tone}
                        icon={badgeMeta.icon}
                        label={ASSET_STATUS_LABELS[ast.status]}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span>{ASSET_TYPE_LABELS[ast.asset_type]} · {loc?.name || '—'}</span>
                      <span className="font-mono tabular-nums">{formatJalaliDate(ast.next_inspection_date)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedAsset(ast)}
                      className={`w-full ${UI_BTN_SECONDARY}`}
                    >
                      <QrCode className="w-4 h-4" />
                      <span>پرونده و برچسب QR</span>
                    </button>
                  </div>
                );
              })}
            </div>

            <Pagination
              page={page}
              pageSize={PAGE_SIZE}
              totalItems={filteredAssets.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Asset Detail + Local QR Code + Inspection Modal */}
      <Modal
        open={Boolean(activeAsset)}
        onClose={() => setSelectedAsset(null)}
        title={activeAsset?.name || ''}
        subtitle={activeAsset ? `${activeAsset.asset_code} · ${activeAsset.qr_token}` : ''}
        maxWidthClass="max-w-2xl"
        footer={
          <button type="button" onClick={() => setSelectedAsset(null)} className={UI_BTN_SECONDARY}>
            بستن
          </button>
        }
      >
        {activeAsset && (
          <div className="space-y-5 text-xs">
            {canEdit && (
              <div className="flex justify-end">
                <button type="button" onClick={() => openEditAsset(activeAsset)} className={UI_BTN_SECONDARY}>
                  <Pencil className="w-4 h-4" />
                  <span>ویرایش شناسنامه</span>
                </button>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center border-b border-[#EDF1F5] dark:border-slate-800 pb-5">
              <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">نوع تجهیز:</span>
                  <div className="font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                    {ASSET_TYPE_LABELS[activeAsset.asset_type]}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">موقعیت:</span>
                  <div className="font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                    {snapshot.locations.find((l) => l.id === activeAsset.location_id)?.name}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">سازنده / مدل:</span>
                  <div className="font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                    {activeAsset.manufacturer} · {activeAsset.model}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">شماره سریال:</span>
                  <div className="font-mono font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                    {activeAsset.serial_number}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">آخرین بازرسی:</span>
                  <div className="font-mono font-semibold text-[#172033] dark:text-slate-100 mt-0.5">
                    {formatJalaliDate(activeAsset.last_inspection_date)}
                  </div>
                </div>
                <div className="print:hidden p-2.5 rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#EDF1F5] dark:border-slate-800">
                  <span className="text-[#64748B]">سررسید بعدی:</span>
                  <div className="font-mono font-semibold text-[#2563EB] mt-0.5">
                    {formatJalaliDate(activeAsset.next_inspection_date)}
                  </div>
                </div>
              </div>

              {/* Locally Generated QR Code */}
              <div className="flex flex-col items-center justify-center p-3 rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white text-[#172033]">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt={`QR ${activeAsset.asset_code}`} className="w-36 h-36" />
                ) : (
                  <div className="w-36 h-36 flex items-center justify-center text-slate-400">در حال تولید QR...</div>
                )}
                <div className="font-mono text-[11px] font-bold mt-1">{activeAsset.asset_code}</div>
                <div className="no-print mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSingleAssetExport('png')}
                    disabled={isPrintingLabel}
                    className="px-2.5 py-1 rounded-md border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#EFF6FF] hover:border-[#2563EB] text-[11px] font-medium text-[#172033] disabled:opacity-50 cursor-pointer"
                  >
                    دریافت PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSingleAssetExport('pdf')}
                    disabled={isPrintingLabel}
                    className="px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-[11px] font-medium text-white disabled:opacity-50 cursor-pointer"
                  >
                    دریافت PDF
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handlePrintQrLabel}
                  disabled={isPrintingLabel || !qrDataUrl}
                  className="no-print mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] hover:text-[#2563EB] hover:underline disabled:opacity-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{isPrintingLabel ? 'در حال آماده‌سازی...' : 'چاپ برچسب QR'}</span>
                </button>
              </div>
            </div>

            {/* Record Asset Inspection */}
            {canEdit && (
              <form
                onSubmit={handleRecordAssetInspection}
                className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/50 border border-[#E2E8F0] dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center gap-1.5 font-semibold text-[#172033] dark:text-slate-100">
                  <Wrench className="w-4 h-4 text-[#2563EB]" />
                  <span>ثبت بازرسی جدید تجهیز</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={UI_LABEL_CLASS}>نتیجه بازرسی</label>
                    <select
                      value={inspCond}
                      onChange={(e) => setInspCond(e.target.value as AssetInspection['condition_result'])}
                      className={UI_INPUT_CLASS}
                    >
                      <option value="operational">سالم و عملیاتی</option>
                      <option value="needs_maintenance">نیازمند سرویس دوره‌ای</option>
                      <option value="defective">معیوب / خارج از سرویس</option>
                    </select>
                  </div>
                  <div>
                    <label className={UI_LABEL_CLASS}>تاریخ سررسید بعدی</label>
                    <input
                      type="date"
                      value={inspNextDue}
                      onChange={(e) => setInspNextDue(e.target.value)}
                      className={UI_INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    required
                    value={inspNotes}
                    onChange={(e) => setInspNotes(e.target.value)}
                    placeholder="شرح وضعیت فنی یا سرویس انجام‌شده..."
                    className={`${UI_INPUT_CLASS} flex-1 min-w-[200px]`}
                  />
                  <button type="submit" className={UI_BTN_PRIMARY}>
                    ثبت بازرسی
                  </button>
                </div>
              </form>
            )}

            {/* Maintenance History */}
            <div>
              <h4 className="text-sm font-semibold text-[#172033] dark:text-slate-100 mb-2">
                سوابق نگهداری و بازرسی تجهیز
              </h4>
              <div className="divide-y divide-[#EDF1F5] dark:divide-slate-800 border border-[#E2E8F0] dark:border-slate-800 rounded-xl overflow-hidden">
                {activeAsset.maintenance_history.map((m, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between gap-2 bg-white dark:bg-slate-900">
                    <div>
                      <span className="font-semibold text-[#172033] dark:text-slate-100">{m.technician}</span>: {m.summary}
                    </div>
                    <span className="font-mono text-[#64748B] shrink-0">{formatJalaliDate(m.date)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Asset Master Data Modal */}
      <Modal
        open={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="ویرایش شناسنامه تجهیز"
        subtitle={activeAsset ? `${activeAsset.asset_code} · ${activeAsset.qr_token}` : ''}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleUpdateAsset} className="space-y-4">
          <div>
            <label className={UI_LABEL_CLASS}>نام تجهیز <span className="text-[#DC2626]">*</span></label>
            <input type="text" required value={eName} onChange={(e) => setEName(e.target.value)} className={UI_INPUT_CLASS} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>نوع تجهیز</label>
              <select value={eType} onChange={(e) => setEType(e.target.value as AssetType)} className={UI_INPUT_CLASS}>
                {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>دوره بازرسی</label>
              <select value={eFreq} onChange={(e) => setEFreq(e.target.value as Asset['inspection_frequency'])} className={UI_INPUT_CLASS}>
                <option value="daily">روزانه</option>
                <option value="weekly">هفتگی</option>
                <option value="monthly">ماهانه</option>
                <option value="quarterly">فصلی</option>
                <option value="annual">سالانه</option>
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>موقعیت مکانی</label>
              <select value={eLoc} onChange={(e) => setELoc(e.target.value)} className={UI_INPUT_CLASS}>
                {snapshot.locations.filter((l) => l.is_active || l.id === eLoc).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>واحد بهره‌بردار</label>
              <select value={eDept} onChange={(e) => setEDept(e.target.value)} className={UI_INPUT_CLASS}>
                {snapshot.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>سازنده</label>
              <input type="text" value={eMfg} onChange={(e) => setEMfg(e.target.value)} className={UI_INPUT_CLASS} />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>مدل</label>
              <input type="text" value={eModel} onChange={(e) => setEModel(e.target.value)} className={UI_INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label className={UI_LABEL_CLASS}>شماره سریال</label>
              <input type="text" value={eSerial} onChange={(e) => setESerial(e.target.value)} className={UI_INPUT_CLASS} />
            </div>
          </div>
          <p className="text-[11px] text-[#64748B]">
            کد تجهیز، شناسه QR، وضعیت عملیاتی و تاریخچه بازرسی در این فرم تغییر نمی‌کنند.
          </p>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => setShowEditModal(false)} className={UI_BTN_SECONDARY}>انصراف</button>
            <button type="submit" className={UI_BTN_PRIMARY}>ذخیره تغییرات</button>
          </div>
        </form>
      </Modal>

      {/* New Asset Modal */}
      <Modal
        open={showNewModal}
        onClose={() => setShowNewModal(false)}
        title="ثبت تجهیز ایمنی جدید"
        subtitle="همراه با تولید خودکار شناسه و برچسب QR Code"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleRegisterAsset} className="space-y-4">
          <div>
            <label className={UI_LABEL_CLASS}>
              نام تجهیز <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              className={UI_INPUT_CLASS}
              placeholder="مثلاً: کپسول پودری ۶ کیلویی راهروی طبقه ۵"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={UI_LABEL_CLASS}>نوع تجهیز</label>
              <select
                value={aType}
                onChange={(e) => setAType(e.target.value as AssetType)}
                className={UI_INPUT_CLASS}
              >
                {Object.entries(ASSET_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>دوره بازرسی</label>
              <select
                value={aFreq}
                onChange={(e) => setAFreq(e.target.value as Asset['inspection_frequency'])}
                className={UI_INPUT_CLASS}
              >
                <option value="daily">روزانه</option>
                <option value="weekly">هفتگی</option>
                <option value="monthly">ماهانه</option>
                <option value="quarterly">فصلی</option>
                <option value="annual">سالانه</option>
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>موقعیت مکانی</label>
              <select
                value={aLoc}
                onChange={(e) => setALoc(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.locations.filter((l) => l.is_active).map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>واحد بهره‌بردار</label>
              <select
                value={aDept}
                onChange={(e) => setADept(e.target.value)}
                className={UI_INPUT_CLASS}
              >
                {snapshot.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>سازنده</label>
              <input
                type="text"
                value={aMfg}
                onChange={(e) => setAMfg(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
            <div>
              <label className={UI_LABEL_CLASS}>شماره سریال / مدل</label>
              <input
                type="text"
                value={aSerial || aModel}
                onChange={(e) => setASerial(e.target.value)}
                className={UI_INPUT_CLASS}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#EDF1F5] dark:border-slate-800">
            <button type="button" onClick={() => setShowNewModal(false)} className={UI_BTN_SECONDARY}>
              انصراف
            </button>
            <button type="submit" className={UI_BTN_PRIMARY}>
              ثبت تجهیز و ساخت QR
            </button>
          </div>
        </form>
      </Modal>

      {/* Batch QR Code Print Modal (lazy-loaded) */}
      {showBatchQrModal && (
        <Suspense fallback={null}>
          <BatchQrPrintModal
            open={showBatchQrModal}
            onClose={() => setShowBatchQrModal(false)}
            allAssets={snapshot.assets}
            filteredAssets={filteredAssets}
            locations={snapshot.locations}
            isDemo={snapshot.organization.is_demo}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* Dedicated Single-Label Print Portal */}
      {activeAsset &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="qr-print-portal hidden print:flex flex-col items-center justify-center p-6 bg-white text-[#172033]">
            <div className="w-[58mm] min-h-[64mm] border border-dashed border-[#CBD5E1] p-[4mm] text-center flex flex-col items-center justify-between bg-white">
              {qrDataUrl && (
                <img src={qrDataUrl} alt={`QR ${activeAsset.asset_code}`} className="w-[30mm] h-[30mm] mx-auto" />
              )}
              <div className="font-mono text-xs font-bold text-[#0F172A] mt-2">
                {activeAsset.asset_code}
              </div>
              <div className="text-[11px] font-semibold text-[#172033] leading-snug mt-1">
                {activeAsset.name}
              </div>
              <div className="text-[10px] text-[#475569] mt-1">
                {snapshot.locations.find((l) => l.id === activeAsset.location_id)?.name || 'موقعیت ثبت‌نشده'}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
