import { formatJalaliDate } from './jalali';
import type { HseDatabaseSnapshot } from '../types/hse';

// Trigger local browser download with zero server dependency
function triggerDownload(blob: Blob, filename: string): void {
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

  const payload = {
    backup_version: '1.0',
    system: 'Hotel Araz HSE Management System',
    environment: envTag,
    demo_notice: snapshot.organization.is_demo
      ? 'DEMO DATA — FICTIONAL RECORDS'
      : 'PRODUCTION OPERATIONAL DATA',
    generated_at_iso: now.toISOString(),
    generated_at_jalali: formatJalaliDate(now, true),
    data: snapshot,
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
