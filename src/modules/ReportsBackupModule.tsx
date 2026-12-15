import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useHse } from '../context/HseContext';
import {
  ASSET_STATUS_LABELS,
  ASSET_TYPE_LABELS,
  FINDING_STATUS_LABELS,
  INCIDENT_TYPE_LABELS,
  INSPECTION_STATUS_LABELS,
  PERMIT_STATUS_LABELS,
  PERMIT_TYPE_LABELS,
  RISK_LEVEL_LABELS,
  SCHEDULE_LABELS,
} from '../services/permissions';
import {
  exportFullBackupJson,
  exportToCsv,
  exportToExcelHtml,
  parseBackupJson,
} from '../utils/exportUtils';
import { formatJalaliDate, toPersianDigits } from '../utils/jalali';
import { PageHeader } from '../components/ui/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import {
  UI_BTN_NAVY,
  UI_BTN_PRIMARY,
  UI_BTN_SECONDARY,
  UI_CARD,
  UI_FILTER_INPUT_CLASS,
  UI_TABLE_CONTAINER,
  UI_TABLE_ROW,
  UI_TABLE_TH,
  UI_TABLE_THEAD,
} from '../components/ui/styles';

type ReportKind =
  | 'daily_inspection'
  | 'monthly_hse'
  | 'open_findings'
  | 'overdue_actions'
  | 'asset_inspection'
  | 'incidents'
  | 'risk_assessment'
  | 'permits';

const REPORT_LABELS: Record<ReportKind, string> = {
  daily_inspection: 'گزارش بازرسی روزانه',
  monthly_hse: 'گزارش جامع ماهانه HSE',
  open_findings: 'گزارش یافته‌های باز',
  overdue_actions: 'گزارش اقدامات اصلاحی معوقه',
  asset_inspection: 'گزارش بازرسی تجهیزات ایمنی',
  incidents: 'گزارش حوادث و شبه‌حوادث',
  risk_assessment: 'گزارش ارزیابی ریسک (۵×۵)',
  permits: 'گزارش مجوزهای کار (PTW)',
};

export const ReportsBackupModule: React.FC = () => {
  const { snapshot, restoreFromBackupSnapshot, quotaStats, showToast } = useHse();
  const [reportKind, setReportKind] = useState<ReportKind>('open_findings');
  const [lastManualBackup, setLastManualBackup] = useState<{
    filename: string;
    generatedAt: string;
    sizeKb: number;
  } | null>(null);

  const reportData = useMemo(() => {
    const isDemo = snapshot.organization.is_demo;
    const deptName = (id: string) => snapshot.departments.find((d) => d.id === id)?.name || '—';
    const locName = (id: string) => snapshot.locations.find((l) => l.id === id)?.name || '—';

    switch (reportKind) {
      case 'daily_inspection': {
        const list = snapshot.inspections.filter((i) => i.schedule_type === 'daily');
        return {
          title: REPORT_LABELS.daily_inspection,
          headers: ['کد', 'عنوان', 'واحد', 'موقعیت', 'تاریخ', 'وضعیت'],
          rows: list.map((i) => [
            i.code,
            i.title,
            deptName(i.department_id),
            locName(i.location_id),
            formatJalaliDate(i.scheduled_date),
            INSPECTION_STATUS_LABELS[i.status],
          ]),
          isDemo,
        };
      }
      case 'monthly_hse': {
        return {
          title: REPORT_LABELS.monthly_hse,
          headers: ['واحد', 'کل بازرسی‌ها', 'تکمیل‌شده', 'یافته‌های باز', 'اقدامات معوقه', 'حوادث'],
          rows: snapshot.departments.map((d) => {
            const insps = snapshot.inspections.filter((i) => i.department_id === d.id);
            const comp = insps.filter((i) => i.status === 'completed').length;
            const openF = snapshot.findings.filter((f) => f.department_id === d.id && f.status !== 'closed').length;
            const overA = snapshot.correctiveActions.filter(
              (a) => a.department_id === d.id && a.status !== 'closed' && new Date(a.due_date).getTime() < Date.now()
            ).length;
            const incC = snapshot.incidents.filter((inc) => inc.department_id === d.id).length;
            return [d.name, insps.length, comp, openF, overA, incC];
          }),
          isDemo,
        };
      }
      case 'open_findings': {
        const list = snapshot.findings.filter((f) => !['closed', 'rejected'].includes(f.status));
        return {
          title: REPORT_LABELS.open_findings,
          headers: ['کد', 'عنوان یافته', 'ریسک', 'واحد', 'موقعیت', 'سررسید', 'وضعیت'],
          rows: list.map((f) => [
            f.code,
            f.title,
            RISK_LEVEL_LABELS[f.risk_level],
            deptName(f.department_id),
            locName(f.location_id),
            formatJalaliDate(f.due_date),
            FINDING_STATUS_LABELS[f.status],
          ]),
          isDemo,
        };
      }
      case 'overdue_actions': {
        const list = snapshot.correctiveActions.filter(
          (a) => a.status !== 'closed' && (a.status === 'overdue' || new Date(a.due_date).getTime() < Date.now())
        );
        return {
          title: REPORT_LABELS.overdue_actions,
          headers: ['کد CAPA', 'شرح اقدام', 'واحد', 'سررسید', 'وضعیت'],
          rows: list.map((a) => [
            a.code,
            a.description,
            deptName(a.department_id),
            formatJalaliDate(a.due_date),
            a.status,
          ]),
          isDemo,
        };
      }
      case 'asset_inspection': {
        return {
          title: REPORT_LABELS.asset_inspection,
          headers: ['کد تجهیز', 'نام', 'نوع', 'موقعیت', 'آخرین بازرسی', 'بازرسی بعدی', 'وضعیت'],
          rows: snapshot.assets.map((a) => [
            a.asset_code,
            a.name,
            ASSET_TYPE_LABELS[a.asset_type],
            locName(a.location_id),
            formatJalaliDate(a.last_inspection_date),
            formatJalaliDate(a.next_inspection_date),
            ASSET_STATUS_LABELS[a.status],
          ]),
          isDemo,
        };
      }
      case 'incidents': {
        return {
          title: REPORT_LABELS.incidents,
          headers: ['کد', 'نوع', 'عنوان', 'تاریخ وقوع', 'واحد', 'موقعیت', 'علت ریشه‌ای'],
          rows: snapshot.incidents.map((inc) => [
            inc.code,
            INCIDENT_TYPE_LABELS[inc.incident_type],
            inc.title,
            formatJalaliDate(inc.occurred_at, true),
            deptName(inc.department_id),
            locName(inc.location_id),
            inc.root_cause || '—',
          ]),
          isDemo,
        };
      }
      case 'risk_assessment': {
        return {
          title: REPORT_LABELS.risk_assessment,
          headers: ['کد', 'فعالیت', 'خطر', 'واحد', 'ریسک اولیه', 'ریسک باقیمانده', 'تاریخ بازنگری'],
          rows: snapshot.riskAssessments.map((r) => [
            r.code,
            r.activity,
            r.hazard,
            deptName(r.department_id),
            r.initial_score,
            r.residual_score,
            formatJalaliDate(r.review_date),
          ]),
          isDemo,
        };
      }
      case 'permits': {
        return {
          title: REPORT_LABELS.permits,
          headers: ['کد', 'نوع مجوز', 'شرح کار', 'موقعیت', 'شروع', 'پایان', 'وضعیت'],
          rows: snapshot.permits.map((p) => [
            p.code,
            PERMIT_TYPE_LABELS[p.permit_type],
            p.work_description,
            locName(p.location_id),
            formatJalaliDate(p.start_time, true),
            formatJalaliDate(p.end_time, true),
            PERMIT_STATUS_LABELS[p.status],
          ]),
          isDemo,
        };
      }
    }
  }, [reportKind, snapshot]);

  const handleDownloadBackup = () => {
    const meta = exportFullBackupJson(snapshot);
    setLastManualBackup(meta);
    showToast('success', `فایل پشتیبان ${meta.filename} دانلود شد.`);
  };

  const handleRestoreUpload = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      await restoreFromBackupSnapshot(parsed);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'خطا در بازیابی بکاپ');
    }
  };

  const handleAttachmentInventoryExport = () => {
    const attachmentRows = [
      ...snapshot.inspectionResponses
        .filter((r) => r.photo_data_url)
        .map((r) => ['پاسخ بازرسی', r.inspection_id, `${r.photo_size_kb || 0} KB`, formatJalaliDate(r.created_at)]),
      ...snapshot.findings
        .filter((f) => f.photo_data_url)
        .map((f) => ['یافته ایمنی', f.code, `${f.photo_size_kb || 0} KB`, formatJalaliDate(f.created_at)]),
    ];
    exportToCsv(
      'hotel-araz-attachment-inventory.csv',
      ['نوع رکورد', 'شناسه / کد', 'حجم تصویر', 'تاریخ ثبت'],
      attachmentRows,
      snapshot.organization.is_demo
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print">
        <PageHeader
          title="گزارش‌ها و پشتیبان‌گیری (Reports & Backup)"
          description="تولید خروجی‌های PDF، Excel و CSV کاملاً محلی و مدیریت بکاپ دستی و بازیابی پایگاه داده"
        />
      </div>

      {/* Reports Section */}
      <section className={`${UI_CARD} p-5 space-y-5`}>
        <div className="no-print flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
              گزارش‌ساز محلی (PDF / CSV / Excel-Compatible)
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              تمامی خروجی‌ها به‌صورت ۱۰۰٪ محلی در مرورگر بدون استفاده از سرویس‌های پولی تولید می‌شوند.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportKind}
              onChange={(e) => setReportKind(e.target.value as ReportKind)}
              aria-label="انتخاب نوع گزارش"
              className={`${UI_FILTER_INPUT_CLASS} w-auto min-w-[210px]`}
            >
              {Object.entries(REPORT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                exportToCsv(`hotel-araz-${reportKind}.csv`, reportData.headers, reportData.rows, reportData.isDemo)
              }
              className={UI_BTN_SECONDARY}
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportToExcelHtml(
                  `hotel-araz-${reportKind}.xls`,
                  reportData.title,
                  reportData.headers,
                  reportData.rows,
                  reportData.isDemo
                )
              }
              className={UI_BTN_SECONDARY}
            >
              <FileSpreadsheet className="w-4 h-4 text-[#16A34A]" />
              <span>Excel (.xls)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={UI_BTN_PRIMARY}
            >
              <Printer className="w-4 h-4" />
              <span>چاپ / ذخیره PDF فارسی</span>
            </button>
          </div>
        </div>

        {/* Printable Report Header */}
        <div className="border-t border-[#EDF1F5] dark:border-slate-800 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="text-base font-semibold text-[#172033] dark:text-slate-100">
                {reportData.title} — هتل آراز نوشهر
              </h4>
              {reportData.isDemo && (
                <p className="text-xs font-semibold text-[#D97706] dark:text-amber-400 mt-0.5">
                  DEMO DATA — FICTIONAL RECORDS | این گزارش حاوی داده‌های آزمایشی محیط دمو است
                </p>
              )}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#64748B] dark:text-slate-400">
              تاریخ تهیه: {formatJalaliDate(new Date(), true)} · تعداد ردیف: {toPersianDigits(reportData.rows.length)}
            </div>
          </div>

          <div className={UI_TABLE_CONTAINER}>
            {reportData.rows.length === 0 ? (
              <EmptyState
                icon={FileText}
                title="در این گزارش رکوردی یافت نشد"
                description="برای مشاهده اطلاعات، نوع دیگری از گزارش را انتخاب کنید."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-right">
                  <thead className={UI_TABLE_THEAD}>
                    <tr>
                      {reportData.headers.map((h) => (
                        <th key={h} className={UI_TABLE_TH}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF1F5] dark:divide-slate-800">
                    {reportData.rows.map((r, idx) => (
                      <tr key={idx} className={UI_TABLE_ROW}>
                        {r.map((cell, cIdx) => (
                          <td key={cIdx} className="py-3 px-4 text-[#172033] dark:text-slate-200">
                            {typeof cell === 'number' ? toPersianDigits(cell) : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Manual Backup & Recovery Section */}
      <section className={`no-print ${UI_CARD} p-5 space-y-5`}>
        <div>
          <h3 className="text-[15px] font-semibold text-[#172033] dark:text-slate-100">
            پشتیبان‌گیری دستی و بازیابی (مخصوص پلن رایگان Supabase)
          </h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1 leading-relaxed">
            پلن رایگان Supabase فاقد بکاپ خودکار روزانه است. سامانه هیچ بکاپ خودکاری را ادعا نمی‌کند؛ مدیر سامانه باید به‌صورت دوره‌ای فایل کامل JSON/CSV را دانلود کرده و در Google Drive شخصی یا حافظه آفلاین بایگانی نماید.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC]/60 dark:bg-slate-800/30 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                ۱. بکاپ کامل پایگاه داده (JSON)
              </div>
              <p className="text-[#64748B] dark:text-slate-400 leading-relaxed">
                نام‌گذاری با تاریخ و ساعت دقیق بدون بازنویسی فایل‌های قبلی.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadBackup}
              className={`w-full ${UI_BTN_NAVY}`}
            >
              <Archive className="w-4 h-4" />
              <span>تولید و دانلود بکاپ کامل</span>
            </button>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC]/60 dark:bg-slate-800/30 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                ۲. فهرست تجهیزات و پیوست‌ها (CSV)
              </div>
              <p className="text-[#64748B] dark:text-slate-400 leading-relaxed tabular-nums">
                مصرف فعلی تصاویر: {toPersianDigits(quotaStats.attachmentKb)} KB از ۱ GB · تخمین دیتابیس: {toPersianDigits(quotaStats.estimatedDbKb)} KB از ۵۰۰ MB
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAttachmentInventoryExport}
                className={`flex-1 ${UI_BTN_SECONDARY}`}
              >
                فهرست پیوست‌ها
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'hotel-araz-templates.csv',
                    ['عنوان قالب', 'دوره', 'تعداد آیتم'],
                    snapshot.templates.map((t) => [t.title, SCHEDULE_LABELS[t.schedule_type], t.items.length]),
                    snapshot.organization.is_demo
                  )
                }
                className={`flex-1 ${UI_BTN_SECONDARY}`}
              >
                قالب چک‌لیست‌ها
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC]/60 dark:bg-slate-800/30 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="font-semibold text-[#172033] dark:text-slate-100">
                ۳. بازیابی از فایل پشتیبان
              </div>
              <p className="text-[#64748B] dark:text-slate-400 leading-relaxed">
                بازیابی محلی فقط برای محیط دمو فعال است. بازیابی Production تا زمان آماده شدن مسیر تراکنشی و آزمون‌شده در سرور غیرفعال است.
              </p>
            </div>
            <label className={`w-full ${snapshot.organization.is_demo ? "cursor-pointer" : "cursor-not-allowed opacity-50"} ${UI_BTN_SECONDARY}`}>
              <Upload className="w-4 h-4 text-[#2563EB]" />
              <span>انتخاب فایل بکاپ JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                disabled={!snapshot.organization.is_demo}
                onChange={(e) => handleRestoreUpload(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        </div>

        {lastManualBackup ? (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#16A34A]" />
            <span>
              آخرین فایل پشتیبان دانلودشده در این نشست:{' '}
              <strong className="font-mono">{lastManualBackup.filename}</strong> ({toPersianDigits(lastManualBackup.sizeKb)} KB) — زمان: {formatJalaliDate(lastManualBackup.generatedAt, true)}
            </span>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-800 text-xs text-[#64748B] dark:text-slate-300">
            در این نشست هنوز بکاپی تولید و دانلود نشده است.
          </div>
        )}

        <div className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-slate-800/40 border border-[#E2E8F0] dark:border-slate-800 text-xs space-y-1.5 text-[#475569] dark:text-slate-300">
          <div className="font-semibold text-[#172033] dark:text-slate-100 flex items-center gap-1.5">
            <RotateCcw className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>راهنمای بایگانی دستی در Google Drive (بدون نیاز به API پولی):</span>
          </div>
          <p>۱. دکمه «تولید و دانلود بکاپ کامل» را بزنید تا فایل JSON با برچسب تاریخ دانلود شود.</p>
          <p>۲. وارد Google Drive حساب کاربری مدیر هتل شده و پوشه «Hotel-Araz-HSE-Backups» را باز کنید.</p>
          <p>۳. فایل دانلودشده را مستقیماً در این پوشه آپلود کنید (نسخه قبلی را حذف نکنید).</p>
          <p>۴. برای تست دوره‌ای، هر ماه یک‌بار فایل بکاپ را در محیط آزمایشی بارگذاری و صحت جداول را بررسی کنید.</p>
        </div>
      </section>
    </div>
  );
};
