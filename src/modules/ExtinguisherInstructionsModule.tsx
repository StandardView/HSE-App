import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, QrCode, ExternalLink } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';

const ABC_INSTRUCTION_URL = 'https://drive.google.com/file/d/1cu0dJT3ylXkuPJWexQggOwv6UXjVk8YB/view?usp=sharing';

export const ExtinguisherInstructionsModule: React.FC = () => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(ABC_INSTRUCTION_URL, {
      width: 720,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#14243A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setError('تولید QR Code انجام نشد. صفحه را دوباره بارگذاری کنید.');
      });
    return () => {
      active = false;
    };
  }, []);

  const downloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'ABC-fire-extinguisher-instructions-QR.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const printQr = () => {
    if (!qrDataUrl) return;
    const printWindow = window.open('', '_blank', 'width=720,height=820');
    if (!printWindow) {
      setError('پنجره چاپ باز نشد. اجازه بازشدن Pop-up را برای این سایت فعال کنید.');
      return;
    }
    printWindow.document.write(`
      <!doctype html>
      <html lang="fa" dir="rtl">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>QR دستورالعمل کپسول ABC</title>
          <style>
            * { box-sizing: border-box; }
            body { margin: 0; padding: 32px; font-family: Arial, sans-serif; color: #14243A; text-align: center; }
            h1 { font-size: 24px; margin: 0 0 8px; }
            p { font-size: 14px; margin: 0 0 20px; }
            img { display: block; width: min(78vw, 420px); height: auto; margin: 0 auto; }
            @page { size: A5 portrait; margin: 12mm; }
          </style>
        </head>
        <body>
          <h1>دستورالعمل استفاده از کپسول آتش‌نشانی ABC</h1>
          <p>برای مشاهده راهنمای تصویری، QR Code را اسکن کنید.</p>
          <img src="${qrDataUrl}" alt="QR دستورالعمل کپسول ABC" />
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="QR دستورالعمل کپسول‌ها"
        description="تولید و چاپ QR Code ثابت برای دسترسی مستقیم به دستورالعمل تصویری هر نوع کپسول آتش‌نشانی."
      />

      <section className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-400 flex items-center justify-center">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-[#172033] dark:text-slate-100">کپسول آتش‌نشانی ABC</h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">دستورالعمل تصویری استفاده</p>
            </div>
          </div>
          <span className="text-[11px] rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1">
            QR ثابت
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] gap-6 items-center">
          <div className="space-y-3 min-w-0">
            <p className="text-sm text-[#475569] dark:text-slate-300 leading-7">
              با اسکن این کد، لینک عمومی فایل دستورالعمل در Google Drive باز می‌شود. برای نمایش فایل، اتصال به اینترنت لازم است.
            </p>
            <div className="rounded-lg bg-[#F8FAFC] dark:bg-slate-800/60 border border-[#E2E8F0] dark:border-slate-700 p-3">
              <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400 mb-1">لینک مقصد QR</div>
              <a
                href={ABC_INSTRUCTION_URL}
                target="_blank"
                rel="noreferrer"
                className="text-xs text-[#2563EB] dark:text-blue-400 break-all hover:underline inline-flex items-center gap-1"
              >
                <span>{ABC_INSTRUCTION_URL}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>
            {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex flex-wrap gap-2 pt-1 no-print">
              <button
                type="button"
                onClick={downloadQr}
                disabled={!qrDataUrl}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#14243A] hover:bg-[#203957] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-medium"
              >
                <Download className="w-4 h-4" />
                دریافت QR به‌صورت PNG
              </button>
              <button
                type="button"
                onClick={printQr}
                disabled={!qrDataUrl}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#334155] dark:text-slate-200 px-4 py-2.5 text-sm font-medium disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                چاپ QR
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white p-4 flex flex-col items-center">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="QR دستورالعمل کپسول ABC" className="w-full max-w-[220px] aspect-square object-contain" />
            ) : (
              <div className="w-full max-w-[220px] aspect-square flex items-center justify-center text-xs text-[#64748B]">
                {error || 'در حال تولید QR Code...'}
              </div>
            )}
            <div className="text-sm font-bold text-[#14243A] mt-2">ABC</div>
            <div className="text-[11px] text-[#64748B] mt-1">اسکن برای مشاهده دستورالعمل</div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default ExtinguisherInstructionsModule;
