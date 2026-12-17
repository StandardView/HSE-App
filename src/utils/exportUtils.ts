import { formatJalaliDate } from './jalali';
import type { HseDatabaseSnapshot } from '../types/hse';

// Trigger local browser download with zero server dependency
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Excel-compatible CSV export with UTF-8 BOM (\uFEFF) for flawless Persian text in Excel
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
  isDemo: boolean
): void {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    const sanitized = /^[=+\-@]/.test(str) ? `'${str}` : str; // CSV formula-injection guard
    return `"${sanitized.replace(/"/g, '""')}"`;
  };

  const lines: string[] = [];
  if (isDemo) {
    lines.push(escapeCell('DEMO DATA — FICTIONAL RECORDS | داده‌های آزمایشی هتل آراز (غیرواقعی)'));
  }
  lines.push(headers.map(escapeCell).join(','));
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

// Excel-compatible SpreadsheetML (.xls) with RTL direction
export function exportToExcelHtml(
  filename: string,
  title: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
  isDemo: boolean
): void {
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const demoBanner = isDemo
    ? `<p style="color:#b45309;font-weight:bold;">DEMO DATA — FICTIONAL RECORDS | گزارش آزمایشی محیط دمو هتل آراز</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>body,table,th,td,h2,p{font-family:'Vazirmatn',sans-serif;}</style>
</head>
<body style="font-family:'Vazirmatn',sans-serif;direction:rtl;">
  <h2>${esc(title)}</h2>
  ${demoBanner}
  <p>تاریخ خروجی: ${esc(formatJalaliDate(new Date(), true))}</p>
  <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;">
    <thead>
      <tr style="background:#0f172a;color:#ffffff;">
        ${headers.map((h) => `<th>${esc(h)}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows
        .map(
          (r) =>
            `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`
        )
        .join('')}
    </tbody>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], {
    type: 'application/vnd.ms-excel;charset=utf-8',
  });
  triggerDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`);
}

// Full Database JSON Backup Export (timestamped, non-overwriting)
export function exportFullBackupJson(snapshot: HseDatabaseSnapshot): {
  filename: string;
  generatedAt: string;
  sizeKb: number;
} {
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const envTag = snapshot.organization.is_demo ? 'DEMO' : 'PRODUCTION';
  const filename = `hotel-araz-hse-backup-${envTag}-${stamp}.json`;

  const backupSnapshot: HseDatabaseSnapshot = {
    ...snapshot,
    // Medical notes live in a separately protected table and are intentionally
    // excluded from portable JSON exports, even when the exporter is HSE staff.
    incidents: snapshot.incidents.map((incident) => ({
      ...incident,
      sensitive_notes_restricted: '',
    })),
  };

  const payload = {
    backup_version: '1.1',
    backup_type: 'application_snapshot_not_full_database_backup',
    system: 'Hotel Araz HSE Management System',
    environment: envTag,
    demo_notice: snapshot.organization.is_demo
      ? 'DEMO DATA — FICTIONAL RECORDS'
      : 'PRODUCTION OPERATIONAL DATA',
    generated_at_iso: now.toISOString(),
    generated_at_jalali: formatJalaliDate(now, true),
    backup_scope: {
      included_snapshot_collections: [
        'organization', 'departments', 'users', 'locations', 'templates',
        'inspections', 'inspectionResponses', 'findings', 'correctiveActions',
        'assets', 'assetInspections', 'riskAssessments', 'permits', 'incidents',
        'notifications', 'auditEvents', 'riskConfig',
      ],
      excluded_data: [
        'Supabase Auth credentials, sessions and invitation state',
        'Emergency drill tables and their related records',
        'Restricted incident medical notes stored separately from incidents',
        'Supabase database schema, RLS policies, SQL functions and Edge Function secrets',
      ],
    },
    attachment_policy: {
      inline_data_urls: 'Included only when already present in the exported application snapshot.',
      storage_objects: 'Binary objects in Supabase Storage are not downloaded or embedded; any stored paths or references are not a recoverable copy of the file.',
      restore_requirement: 'Restore referenced Storage objects separately from a separately maintained file backup.',
    },
    restore_limitations: [
      'This JSON is an application-data snapshot, not a complete PostgreSQL or Supabase project backup.',
      'Importing this file does not recreate Auth users, Storage binaries, emergency drills, restricted incident medical notes, database policies, functions or secrets.',
      'Validate organization and user mappings before restoring production data.',
    ],
    data: backupSnapshot,
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerDownload(blob, filename);

  return {
    filename,
    generatedAt: now.toISOString(),
    sizeKb: Math.round(blob.size / 1024),
  };
}

// Validate uploaded JSON backup before restore
export function parseBackupJson(rawText: string): HseDatabaseSnapshot {
  const parsed = JSON.parse(rawText);
  const data = parsed?.data ?? parsed;
  if (
    !data ||
    !data.organization ||
    !Array.isArray(data.departments) ||
    !Array.isArray(data.locations) ||
    !Array.isArray(data.assets) ||
    !Array.isArray(data.inspections) ||
    !Array.isArray(data.findings)
  ) {
    throw new Error('ساختار فایل پشتیبان معتبر نیست یا جدول‌های اصلی را ندارد.');
  }
  return data as HseDatabaseSnapshot;
}

// Parse CSV lines safely for Asset Bulk Import
export function parseCsvText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field.trim());
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && clean[i + 1] === '\n') i++;
        row.push(field.trim());
        if (row.some((cell) => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += c;
      }
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  return rows;
}

export interface PrintableQrLabelInput {
  assetCode: string;
  qrToken: string;
  assetName: string;
  locationName: string;
  qrDataUrl: string;
}

export function downloadPrintableQrLabelHtml(input: PrintableQrLabelInput): void {
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const safeImgSrc = input.qrDataUrl.startsWith('data:image/') ? input.qrDataUrl : '';

  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>برچسب QR تجهیز ${esc(input.assetCode)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: auto; margin: 10mm; }
    * { box-sizing: border-box; font-family: 'Vazirmatn', Tahoma, sans-serif; }
    body {
      margin: 0;
      padding: 24px;
      background: #f8fafc;
      color: #172033;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      gap: 16px;
    }
    .card {
      width: 58mm;
      min-height: 64mm;
      background: #ffffff;
      border: 1px dashed #cbd5e1;
      padding: 4mm 3mm;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
    }
    .qr {
      width: 30mm;
      height: 30mm;
      display: block;
      margin: 0 auto 2.5mm;
    }
    .code {
      font-family: monospace;
      font-size: 10pt;
      font-weight: 700;
      color: #0f172a;
      letter-spacing: 0.4px;
    }
    .name {
      font-size: 8.5pt;
      font-weight: 600;
      margin-top: 1.5mm;
      line-height: 1.4;
      color: #172033;
      word-break: break-word;
    }
    .location {
      font-size: 7.5pt;
      color: #475569;
      margin-top: 1.5mm;
      line-height: 1.35;
      word-break: break-word;
    }
    .print-btn {
      background: #2563eb;
      color: #ffffff;
      border: none;
      border-radius: 9px;
      padding: 10px 20px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    @media print {
      body { background: #ffffff; padding: 0; min-height: auto; }
      .print-btn { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="card">
    ${safeImgSrc ? `<img class="qr" src="${safeImgSrc}" alt="QR ${esc(input.assetCode)}" />` : ''}
    <div class="code">${esc(input.assetCode)}</div>
    <div class="name">${esc(input.assetName)}</div>
    <div class="location">${esc(input.locationName || 'موقعیت ثبت‌نشده')}</div>
  </div>
  <button class="print-btn" onclick="window.print()">چاپ برچسب</button>
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        try { window.print(); } catch (e) {}
      }, 200);
    });
  </script>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], { type: 'text/html;charset=utf-8' });
  triggerDownload(blob, `${input.assetCode || 'asset'}-QR-label.html`);
}

export function printOrDownloadQrLabel(
  input: PrintableQrLabelInput
): Promise<'printed' | 'downloaded'> {
  return new Promise((resolve) => {
    let printTriggered = false;
    let settled = false;

    const cleanup = () => {
      document.body.classList.remove('printing-qr-label');
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };

    const onBeforePrint = () => {
      printTriggered = true;
    };

    const onAfterPrint = () => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve('printed');
      }
    };

    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    document.body.classList.add('printing-qr-label');

    requestAnimationFrame(() => {
      try {
        window.print();
      } catch {
        // Sandboxed or unsupported print
      }

      setTimeout(() => {
        if (settled) return;
        settled = true;
        if (printTriggered) {
          cleanup();
          resolve('printed');
        } else {
          cleanup();
          downloadPrintableQrLabelHtml(input);
          resolve('downloaded');
        }
      }, 350);
    });
  });
}
