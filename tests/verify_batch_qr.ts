import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  buildAssetQrUrl,
  CELL_GUTTER_X_MM,
  CELL_GUTTER_Y_MM,
  chunkLabelsIntoPages,
  computePageLayoutMm,
  createQrMatrix,
  formatSheetFilename,
  generateA4BatchQrPdfBlob,
  GRID_COLS,
  GRID_ROWS,
  LABEL_HEIGHT_MM,
  LABEL_WIDTH_MM,
  LABELS_PER_PAGE,
  mapAssetsToBatchLabels,
  PNG_DPI,
  PNG_HEIGHT_PX,
  PNG_WIDTH_PX,
  PX_PER_MM,
  QR_SIZE_MM,
  wrapTextLines,
} from '../src/services/qrBatchPrint.ts';
import { buildDemoDataset } from '../src/services/demoSeed.ts';
import type { Asset, HotelLocation } from '../src/types/hse.ts';

function makeMockAssets(count: number): Asset[] {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `asset-${n}`,
      organization_id: 'org-demo',
      asset_code: `ARZ-AST-${String(n).padStart(3, '0')}`,
      qr_token: `QR-ARAZ-${String(n).padStart(3, '0')}`,
      name:
        n % 5 === 0
          ? 'کپسول آتش‌نشانی پودر و گاز ۶ کیلویی استاندارد با شلنگ فشار قوی سالن اصلی طبقه دوم'
          : `کپسول اطفای حریق ${n}`,
      asset_type: 'fire_extinguisher',
      location_id: n % 7 === 0 ? 'missing-loc' : 'loc-1',
      department_id: 'dept-1',
      manufacturer: 'آریاکوپال',
      model: 'MK-2026',
      serial_number: `SN-${1000 + n}`,
      inspection_frequency: 'monthly',
      last_inspection_date: '2026-11-01T08:00:00.000Z',
      next_inspection_date: '2026-12-01T08:00:00.000Z',
      status: 'operational',
      maintenance_history: [],
      created_at: '2026-11-01T08:00:00.000Z',
      updated_at: '2026-11-01T08:00:00.000Z',
    };
  });
}

const MOCK_LOCATIONS: HotelLocation[] = [
  {
    id: 'loc-1',
    organization_id: 'org-demo',
    code: 'LOC-01',
    name: 'ساختمان مرکزی - راهروی طبقه اول ضلع شمالی',
    floor_or_zone: 'اول',
    category: 'public',
    is_active: true,
    created_at: '2026-11-01T08:00:00.000Z',
    updated_at: '2026-11-01T08:00:00.000Z',
  },
];

function decompressPdfStreams(pdfText: string): string {
  const chunks: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(pdfText)) !== null) {
    const raw = Buffer.from(match[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(raw);
      chunks.push(inflated.toString('latin1'));
    } catch {
      chunks.push(match[1]);
    }
  }
  return chunks.join('\n');
}

async function runBatchQrVerification() {
  console.log('Running Batch QR Printing Verification Suite...');

  // 1. Exact A4 Portrait & 300 DPI Geometry Verification
  assert.equal(A4_WIDTH_MM, 210);
  assert.equal(A4_HEIGHT_MM, 297);
  assert.equal(PNG_DPI, 300);
  assert.equal(PNG_WIDTH_PX, 2480);
  assert.equal(PNG_HEIGHT_PX, 3508);
  assert.equal(GRID_COLS, 3);
  assert.equal(GRID_ROWS, 4);
  assert.equal(LABELS_PER_PAGE, 12);
  assert.equal(QR_SIZE_MM, 30);

  const qrPixelSize = Math.round(QR_SIZE_MM * PX_PER_MM);
  assert.equal(qrPixelSize, 354, '30 mm at 300 DPI must equal 354 px (1:1 aspect ratio)');
  assert.ok(Math.abs(qrPixelSize / PX_PER_MM - 30) < 0.05, '300 DPI QR pixel size maps back to ~30.0 mm');

  const cells = computePageLayoutMm();
  assert.equal(cells.length, 12);

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    assert.equal(c.qrSize, 30);
    assert.equal(c.cellWidth, LABEL_WIDTH_MM);
    assert.equal(c.cellHeight, LABEL_HEIGHT_MM);

    assert.ok(c.cellX >= 12 - 1e-6);
    assert.ok(c.cellY >= 13 - 1e-6);
    assert.ok(c.cellX + c.cellWidth <= A4_WIDTH_MM - 12 + 1e-6);
    assert.ok(c.cellY + c.cellHeight <= A4_HEIGHT_MM - 13 + 1e-6);

    const leftQuiet = c.qrX - c.cellX;
    const rightQuiet = c.cellX + c.cellWidth - (c.qrX + c.qrSize);
    const topQuiet = c.qrY - c.cellY;
    const bottomQuietBeforeText = c.textY - (c.qrY + c.qrSize);
    assert.equal(leftQuiet, 14);
    assert.equal(rightQuiet, 14);
    assert.ok(topQuiet >= 3.5);
    assert.ok(bottomQuietBeforeText >= 2.5);

    assert.ok(c.textX > c.cellX);
    assert.ok(c.textX + c.textWidth < c.cellX + c.cellWidth);
    assert.ok(c.textY + c.textHeight <= c.cellY + c.cellHeight);
  }

  for (let i = 0; i < cells.length; i++) {
    for (let j = i + 1; j < cells.length; j++) {
      const a = cells[i];
      const b = cells[j];
      const horizGap = Math.max(b.cellX - (a.cellX + a.cellWidth), a.cellX - (b.cellX + b.cellWidth));
      const vertGap = Math.max(b.cellY - (a.cellY + a.cellHeight), a.cellY - (b.cellY + b.cellHeight));
      assert.ok(
        horizGap >= CELL_GUTTER_X_MM - 1e-6 || vertGap >= CELL_GUTTER_Y_MM - 1e-6,
        `Cells ${i} and ${j} overlap or lack cutting gutter`
      );
    }
  }

  // 2. Pagination counts: 0, 1, 12, 13, 24, 25 assets
  assert.equal(chunkLabelsIntoPages(makeMockAssets(0)).length, 0);
  assert.deepEqual(
    chunkLabelsIntoPages(makeMockAssets(1)).map((p) => p.length),
    [1]
  );
  assert.deepEqual(
    chunkLabelsIntoPages(makeMockAssets(12)).map((p) => p.length),
    [12]
  );
  assert.deepEqual(
    chunkLabelsIntoPages(makeMockAssets(13)).map((p) => p.length),
    [12, 1]
  );
  assert.deepEqual(
    chunkLabelsIntoPages(makeMockAssets(24)).map((p) => p.length),
    [12, 12]
  );
  assert.deepEqual(
    chunkLabelsIntoPages(makeMockAssets(25)).map((p) => p.length),
    [12, 12, 1]
  );

  // 3. Sequential PNG naming
  assert.equal(formatSheetFilename(1), 'ARAZ_QR_Sheet_001.png');
  assert.equal(formatSheetFilename(12), 'ARAZ_QR_Sheet_012.png');

  // 4. Real snapshot QR Payload URL preservation & round-trip asset lookup
  const demoSnapshot = buildDemoDataset();
  assert.ok(demoSnapshot.assets.length > 0);
  const origin = 'https://hse.hotelaraz.ir';
  const realLabels = mapAssetsToBatchLabels(demoSnapshot.assets, demoSnapshot.locations, origin);
  for (let i = 0; i < realLabels.length; i++) {
    const label = realLabels[i];
    const asset = demoSnapshot.assets[i];
    assert.equal(label.qrUrl, buildAssetQrUrl(origin, asset.qr_token));
    const parsedUrl = new URL(label.qrUrl);
    const scannedToken = parsedUrl.searchParams.get('asset');
    const resolved = demoSnapshot.assets.find(
      (a) => a.qr_token.toLowerCase() === (scannedToken || '').toLowerCase()
    );
    assert.equal(resolved?.id, asset.id, `Scanned QR URL must resolve back to ${asset.asset_code}`);
    // Ensure label object carries ONLY QR, code, name, location — no next_inspection_date
    assert.equal('next_inspection_date' in label, false);
  }

  // Missing location/name fallback check
  const assets13 = makeMockAssets(13);
  assets13[0].name = '   ';
  const mapped13 = mapAssetsToBatchLabels(assets13, MOCK_LOCATIONS, origin);
  assert.equal(mapped13[0].assetName, 'تجهیز بدون نام');
  assert.equal(mapped13[6].locationName, 'موقعیت ثبت‌نشده');

  // Verify QR matrix generation
  const matrix = createQrMatrix(realLabels[0].qrUrl);
  assert.ok(matrix.size >= 21);

  // 5. Text Wrapping & Boundary Guard
  const measureMono = (s: string) => s.length * 6;
  const wrapped = wrapTextLines(
    'کپسول آتش‌نشانی پودر و گاز ۶ کیلویی استاندارد سالن اصلی هتل آراز طبقه دوم',
    120,
    3,
    measureMono
  );
  assert.ok(wrapped.length >= 2 && wrapped.length <= 3);
  for (const line of wrapped) {
    assert.ok(measureMono(line) <= 126, `Wrapped line overflowed width: ${line}`);
  }

  // 6. Real A4 PDF generation & physical 30x30 mm vector bounding box verification (1, 12, 13, 24, 25 assets)
  for (const count of [1, 12, 13, 24, 25]) {
    const labels = mapAssetsToBatchLabels(makeMockAssets(count), MOCK_LOCATIONS, origin);
    const pdfBlob = await generateA4BatchQrPdfBlob(labels, {
      origin,
      showCutLines: true,
      isDemo: true,
    });
    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
    const pdfText = Buffer.from(pdfBytes).toString('latin1');
    assert.ok(pdfText.startsWith('%PDF-'), `PDF header missing for count=${count}`);

    assert.match(
      pdfText,
      /\/MediaBox\s*\[\s*0\s+0\s+595\.2\d*\s+841\.8\d*\s*\]/,
      `A4 MediaBox dimensions missing in PDF for count=${count}`
    );

    const expectedPages = Math.ceil(count / 12);
    const pageMatches = pdfText.match(/\/Type\s*\/Page\b(?!s)/g) || [];
    assert.equal(pageMatches.length, expectedPages);

    if (count === 1) {
      // Decompress PDF content stream and verify exact 30.0 × 30.0 mm QR vector bounding box
      const streamContent = decompressPdfStreams(pdfText);
      const rectMatches = [
        ...streamContent.matchAll(/([\-\d.]+)\s+([\-\d.]+)\s+([\-\d.]+)\s+([\-\d.]+)\s+re\s*f/g),
      ];
      assert.ok(rectMatches.length > 20, 'Expected vector QR rectangles inside PDF stream');
      const ptToMm = 25.4 / 72;
      // Exclude full-page white background rect (210 x 297 mm) and stroked/large cell rects
      const qrRects = rectMatches
        .map((m) => {
          const x1 = parseFloat(m[1]) * ptToMm;
          const y1 = parseFloat(m[2]) * ptToMm;
          const w = parseFloat(m[3]) * ptToMm;
          const h = parseFloat(m[4]) * ptToMm;
          return {
            minX: Math.min(x1, x1 + w),
            maxX: Math.max(x1, x1 + w),
            minY: Math.min(y1, y1 + h),
            maxY: Math.max(y1, y1 + h),
            absW: Math.abs(w),
            absH: Math.abs(h),
          };
        })
        .filter((r) => r.absW > 0 && r.absW < 40 && r.absH > 0 && r.absH < 40);

      assert.ok(qrRects.length > 20, 'Expected QR module vector rects');
      const minX = Math.min(...qrRects.map((r) => r.minX));
      const maxX = Math.max(...qrRects.map((r) => r.maxX));
      const minY = Math.min(...qrRects.map((r) => r.minY));
      const maxY = Math.max(...qrRects.map((r) => r.maxY));

      const measuredQrWidthMm = maxX - minX;
      const measuredQrHeightMm = maxY - minY;
      assert.ok(
        Math.abs(measuredQrWidthMm - 30) < 0.05,
        `Expected physical QR width 30.0 mm in PDF, got ${measuredQrWidthMm.toFixed(3)} mm`
      );
      assert.ok(
        Math.abs(measuredQrHeightMm - 30) < 0.05,
        `Expected physical QR height 30.0 mm in PDF, got ${measuredQrHeightMm.toFixed(3)} mm`
      );
    }
  }

  // 7. Verify absence of "سررسید بازرسی بعدی" across ALL QR label designs & preservation of updateAsset
  const rootDir = path.resolve(import.meta.dirname, '..');
  const exportUtilsSrc = fs.readFileSync(path.join(rootDir, 'src/utils/exportUtils.ts'), 'utf8');
  const qrBatchSrc = fs.readFileSync(path.join(rootDir, 'src/services/qrBatchPrint.ts'), 'utf8');
  const batchModalSrc = fs.readFileSync(path.join(rootDir, 'src/components/BatchQrPrintModal.tsx'), 'utf8');
  const assetsModuleSrc = fs.readFileSync(path.join(rootDir, 'src/modules/AssetsModule.tsx'), 'utf8');

  // Extract printable HTML label template and qr-print-portal sections
  const labelHtmlSection = exportUtilsSrc.slice(exportUtilsSrc.indexOf('export interface PrintableQrLabelInput'));
  assert.equal(labelHtmlSection.includes('سررسید بازرسی بعدی'), false, 'PrintableQrLabelHtml must not show next inspection due date');
  const portalSection = assetsModuleSrc.slice(assetsModuleSrc.indexOf('Dedicated Single-Label Print Portal'));
  assert.equal(portalSection.includes('سررسید بازرسی بعدی'), false, 'QR print portal must not show next inspection due date');
  assert.equal(qrBatchSrc.includes('سررسید بازرسی بعدی'), false, 'Batch QR service must not show next inspection due date');
  assert.equal(batchModalSrc.includes('سررسید بازرسی بعدی'), false, 'Batch QR modal must not show next inspection due date');

  // Ensure updateAsset & Edit Modal are intact in AssetsModule
  assert.ok(assetsModuleSrc.includes('updateAsset('), 'updateAsset call must remain intact');
  assert.ok(assetsModuleSrc.includes('ویرایش شناسنامه تجهیز'), 'Asset edit modal must remain intact');

  // 8. Multi-page ZIP archive packaging verification
  const zip = new JSZip();
  zip.file(formatSheetFilename(1), new Uint8Array([137, 80, 78, 71]));
  zip.file(formatSheetFilename(2), new Uint8Array([137, 80, 78, 71]));
  const zipBuf = await zip.generateAsync({ type: 'uint8array' });
  const reopened = await JSZip.loadAsync(zipBuf);
  assert.ok(reopened.file('ARAZ_QR_Sheet_001.png'));
  assert.ok(reopened.file('ARAZ_QR_Sheet_002.png'));

  console.log('Batch QR Printing Verification PASSED (1/12/13/24/25 pages, 30x30mm PDF stream, ZIP, QR scan, edit preservation)!');
}

runBatchQrVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
