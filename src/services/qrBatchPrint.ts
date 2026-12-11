import QRCode from 'qrcode';
import type { Asset, HotelLocation } from '../types/hse';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const PNG_DPI = 300;
export const PNG_WIDTH_PX = 2480;
export const PNG_HEIGHT_PX = 3508;
export const PX_PER_MM = PNG_WIDTH_PX / A4_WIDTH_MM; // ~11.8110236 px/mm (300 DPI)

export const GRID_COLS = 3;
export const GRID_ROWS = 4;
export const LABELS_PER_PAGE = GRID_COLS * GRID_ROWS; // 12

export const QR_SIZE_MM = 30;
export const PAGE_MARGIN_X_MM = 12;
export const PAGE_MARGIN_Y_MM = 13;
export const CELL_GUTTER_X_MM = 6;
export const CELL_GUTTER_Y_MM = 5;

export const LABEL_WIDTH_MM =
  (A4_WIDTH_MM - 2 * PAGE_MARGIN_X_MM - (GRID_COLS - 1) * CELL_GUTTER_X_MM) / GRID_COLS; // 58 mm
export const LABEL_HEIGHT_MM =
  (A4_HEIGHT_MM - 2 * PAGE_MARGIN_Y_MM - (GRID_ROWS - 1) * CELL_GUTTER_Y_MM) / GRID_ROWS; // 64 mm

export interface QrBatchLabelItem {
  assetId: string;
  assetCode: string;
  qrToken: string;
  assetName: string;
  locationName: string;
  qrUrl: string;
}

export interface LabelCellGeometryMm {
  indexInPage: number;
  row: number;
  col: number;
  cellX: number;
  cellY: number;
  cellWidth: number;
  cellHeight: number;
  qrX: number;
  qrY: number;
  qrSize: number;
  textX: number;
  textY: number;
  textWidth: number;
  textHeight: number;
}

export interface BatchExportOptions {
  origin?: string;
  showCutLines: boolean;
  isDemo: boolean;
  onProgress?: (current: number, total: number) => void;
}

export function buildAssetQrUrl(origin: string, qrToken: string): string {
  const normalizedOrigin = (origin || '').replace(/\/+$/, '');
  return `${normalizedOrigin}/?asset=${encodeURIComponent(qrToken)}`;
}

export function mapAssetsToBatchLabels(
  assets: Asset[],
  locations: HotelLocation[],
  origin: string
): QrBatchLabelItem[] {
  const locMap = new Map<string, string>();
  for (const loc of locations) {
    locMap.set(loc.id, loc.name);
  }

  return assets.map((asset) => {
    const rawLocation = locMap.get(asset.location_id)?.trim() || '';
    const rawName = asset.name?.trim() || '';
    const rawCode = asset.asset_code?.trim() || asset.qr_token;
    return {
      assetId: asset.id,
      assetCode: rawCode,
      qrToken: asset.qr_token,
      assetName: rawName || 'تجهیز بدون نام',
      locationName: rawLocation || 'موقعیت ثبت‌نشده',
      qrUrl: buildAssetQrUrl(origin, asset.qr_token),
    };
  });
}

export function chunkLabelsIntoPages<T>(items: T[], perPage: number = LABELS_PER_PAGE): T[][] {
  if (items.length === 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push(items.slice(i, i + perPage));
  }
  return pages;
}

export function formatSheetFilename(pageNumber1Based: number): string {
  return `ARAZ_QR_Sheet_${String(pageNumber1Based).padStart(3, '0')}.png`;
}

/**
 * Computes exact A4 portrait (210 × 297 mm) coordinates for all 12 slots (3 cols × 4 rows).
 * Note: Grid runs left-to-right across columns so RTL/LTR physical label sheets remain symmetrical.
 */
export function computePageLayoutMm(): LabelCellGeometryMm[] {
  const cells: LabelCellGeometryMm[] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const indexInPage = row * GRID_COLS + col;
      const cellX = PAGE_MARGIN_X_MM + col * (LABEL_WIDTH_MM + CELL_GUTTER_X_MM);
      const cellY = PAGE_MARGIN_Y_MM + row * (LABEL_HEIGHT_MM + CELL_GUTTER_Y_MM);

      // Center the exact 30×30 mm QR code horizontally with >= 3.5 mm top quiet zone
      const qrX = cellX + (LABEL_WIDTH_MM - QR_SIZE_MM) / 2;
      const qrY = cellY + 3.5;

      // Text region sits cleanly below QR quiet zone (3.5 + 30 + 2.5 = 36 mm)
      const textPaddingX = 3;
      const textTopOffset = 36;
      const textBottomPadding = 2.5;

      cells.push({
        indexInPage,
        row,
        col,
        cellX,
        cellY,
        cellWidth: LABEL_WIDTH_MM,
        cellHeight: LABEL_HEIGHT_MM,
        qrX,
        qrY,
        qrSize: QR_SIZE_MM,
        textX: cellX + textPaddingX,
        textY: cellY + textTopOffset,
        textWidth: LABEL_WIDTH_MM - 2 * textPaddingX,
        textHeight: LABEL_HEIGHT_MM - textTopOffset - textBottomPadding,
      });
    }
  }
  return cells;
}

export interface QrMatrixData {
  size: number;
  isDark: (row: number, col: number) => boolean;
}

export function createQrMatrix(payloadUrl: string): QrMatrixData {
  const qr = QRCode.create(payloadUrl, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  return {
    size,
    isDark: (r: number, c: number) => Boolean(qr.modules.get(r, c)),
  };
}

/**
 * Word-wraps text cleanly inside `maxWidth` using a caller-supplied text measurer.
 * Breaks overlong tokens by character when a single word exceeds `maxWidth`.
 */
export function wrapTextLines(
  text: string,
  maxWidth: number,
  maxLines: number,
  measureText: (candidate: string) => number
): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized || maxLines <= 0) return [];

  const words = normalized.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  const pushWithEllipsis = (targetLines: string[]) => {
    if (targetLines.length === 0) return;
    const lastIdx = targetLines.length - 1;
    let base = targetLines[lastIdx];
    while (base.length > 1 && measureText(`${base}…`) > maxWidth) {
      base = base.slice(0, -1).trimEnd();
    }
    targetLines[lastIdx] = `${base}…`;
  };

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = currentLine ? `${currentLine} ${word}` : word;

    if (measureText(candidate) <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = '';
      if (lines.length === maxLines) {
        pushWithEllipsis(lines);
        return lines;
      }
    }

    // Handle single word wider than maxWidth by splitting characters
    if (measureText(word) > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        const nextChunk = chunk + ch;
        if (measureText(nextChunk) <= maxWidth || chunk.length === 0) {
          chunk = nextChunk;
        } else {
          lines.push(chunk);
          chunk = ch;
          if (lines.length === maxLines) {
            pushWithEllipsis(lines);
            return lines;
          }
        }
      }
      currentLine = chunk;
    } else {
      currentLine = word;
    }
  }

  if (currentLine) {
    if (lines.length < maxLines) {
      lines.push(currentLine);
    } else {
      pushWithEllipsis(lines);
    }
  }

  return lines;
}

async function ensureFontsReady(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading errors
    }
  }
}

function drawQrMatrixOnCanvas(
  ctx: CanvasRenderingContext2D,
  matrix: QrMatrixData,
  leftPx: number,
  topPx: number,
  sizePx: number
): void {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(leftPx, topPx, sizePx, sizePx);

  ctx.fillStyle = '#0F172A';
  const modPx = sizePx / matrix.size;

  for (let r = 0; r < matrix.size; r++) {
    const y1 = Math.round(topPx + r * modPx);
    const y2 = Math.round(topPx + (r + 1) * modPx);
    const h = Math.max(1, y2 - y1);

    let c = 0;
    while (c < matrix.size) {
      if (!matrix.isDark(r, c)) {
        c++;
        continue;
      }
      const startCol = c;
      while (c < matrix.size && matrix.isDark(r, c)) {
        c++;
      }
      const x1 = Math.round(leftPx + startCol * modPx);
      const x2 = Math.round(leftPx + c * modPx);
      const w = Math.max(1, x2 - x1);
      ctx.fillRect(x1, y1, w, h);
    }
  }
}

interface TextBlockRenderSpec {
  widthPx: number;
  heightPx: number;
  scaleFactor: number; // px per mm
}

function drawLabelTextOnCanvas(
  ctx: CanvasRenderingContext2D,
  label: QrBatchLabelItem,
  originXPx: number,
  originYPx: number,
  spec: TextBlockRenderSpec
): void {
  const s = spec.scaleFactor;
  const centerX = originXPx + spec.widthPx / 2;
  const maxTextWidth = spec.widthPx;

  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'center';

  // 1. Asset Code (Bold, monospace / tabular)
  const codeFontSize = Math.round(3.3 * s);
  ctx.font = `700 ${codeFontSize}px "Vazirmatn", ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = '#0F172A';
  ctx.direction = 'ltr';
  const codeLines = wrapTextLines(label.assetCode, maxTextWidth, 1, (t) => ctx.measureText(t).width);
  const codeY = originYPx + Math.round(0.4 * s);
  if (codeLines[0]) {
    ctx.fillText(codeLines[0], centerX, codeY);
  }

  // 2. Asset Name (Multi-line Persian RTL, up to 3 lines)
  const nameFontSize = Math.round(2.7 * s);
  const nameLineHeight = Math.round(3.75 * s);
  ctx.font = `600 ${nameFontSize}px "Vazirmatn", Tahoma, sans-serif`;
  ctx.fillStyle = '#172033';
  ctx.direction = 'rtl';
  const nameLines = wrapTextLines(label.assetName, maxTextWidth, 3, (t) => ctx.measureText(t).width);
  let cursorY = originYPx + Math.round(5.1 * s);
  for (const line of nameLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += nameLineHeight;
  }

  // 3. Location at bottom of label (up to 2 lines, muted slate)
  const locFontSize = Math.round(2.35 * s);
  const locLineHeight = Math.round(3.2 * s);
  ctx.font = `500 ${locFontSize}px "Vazirmatn", Tahoma, sans-serif`;
  ctx.fillStyle = '#475569';
  ctx.direction = 'rtl';
  const locLines = wrapTextLines(label.locationName, maxTextWidth, 2, (t) => ctx.measureText(t).width);
  const totalLocHeight = locLines.length * locLineHeight;
  const bottomLimit = originYPx + spec.heightPx - Math.round(0.4 * s);
  let locY = Math.max(cursorY + Math.round(0.6 * s), bottomLimit - totalLocHeight);

  for (const line of locLines) {
    if (locY + locLineHeight <= originYPx + spec.heightPx + 2) {
      ctx.fillText(line, centerX, locY);
    }
    locY += locLineHeight;
  }

  ctx.restore();
}

function drawCutLinesOnCanvas(
  ctx: CanvasRenderingContext2D,
  cells: LabelCellGeometryMm[],
  pxPerMm: number,
  itemCountOnPage: number
): void {
  ctx.save();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = Math.max(1.5, Math.round(0.22 * pxPerMm));
  ctx.setLineDash([Math.round(2.2 * pxPerMm), Math.round(1.8 * pxPerMm)]);

  const count = Math.min(cells.length, itemCountOnPage);
  for (let i = 0; i < count; i++) {
    const cell = cells[i];
    const x = Math.round(cell.cellX * pxPerMm);
    const y = Math.round(cell.cellY * pxPerMm);
    const w = Math.round(cell.cellWidth * pxPerMm);
    const h = Math.round(cell.cellHeight * pxPerMm);
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

/**
 * Renders a single A4 portrait sheet (2480 × 3508 px @ 300 DPI) containing up to 12 labels.
 */
export async function renderA4SheetPngBlob(
  pageLabels: QrBatchLabelItem[],
  pageIndex1Based: number,
  totalPages: number,
  options: BatchExportOptions
): Promise<Blob> {
  await ensureFontsReady();

  const canvas = document.createElement('canvas');
  canvas.width = PNG_WIDTH_PX;
  canvas.height = PNG_HEIGHT_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('مرورگر امکان ایجاد بوم گرافیکی را ندارد.');
  }

  // Crisp white A4 background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, PNG_WIDTH_PX, PNG_HEIGHT_PX);
  ctx.imageSmoothingEnabled = false;

  const cells = computePageLayoutMm();

  if (options.showCutLines) {
    drawCutLinesOnCanvas(ctx, cells, PX_PER_MM, pageLabels.length);
  }

  for (let i = 0; i < pageLabels.length && i < cells.length; i++) {
    const item = pageLabels[i];
    const cell = cells[i];
    const matrix = createQrMatrix(item.qrUrl);

    const qrLeftPx = Math.round(cell.qrX * PX_PER_MM);
    const qrTopPx = Math.round(cell.qrY * PX_PER_MM);
    const qrSizePx = Math.round(cell.qrSize * PX_PER_MM); // exact 354×354 px (= 30×30 mm at 300 DPI)

    drawQrMatrixOnCanvas(ctx, matrix, qrLeftPx, qrTopPx, qrSizePx);

    drawLabelTextOnCanvas(
      ctx,
      item,
      Math.round(cell.textX * PX_PER_MM),
      Math.round(cell.textY * PX_PER_MM),
      {
        widthPx: Math.round(cell.textWidth * PX_PER_MM),
        heightPx: Math.round(cell.textHeight * PX_PER_MM),
        scaleFactor: PX_PER_MM,
      }
    );
  }

  // Non-intrusive sheet footer inside the bottom 13 mm margin
  ctx.save();
  ctx.font = `500 ${Math.round(2.4 * PX_PER_MM)}px "Vazirmatn", Tahoma, sans-serif`;
  ctx.fillStyle = '#94A3B8';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  const footerText = options.isDemo
    ? `DEMO DATA — برچسب تجهیزات ایمنی هتل آراز · صفحه ${pageIndex1Based} از ${totalPages}`
    : `سامانه HSE هتل آراز نوشهر · صفحه ${pageIndex1Based} از ${totalPages}`;
  ctx.fillText(footerText, PNG_WIDTH_PX / 2, Math.round((A4_HEIGHT_MM - 5.5) * PX_PER_MM));
  ctx.restore();

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('تولید تصویر PNG با خطا مواجه شد.'));
          return;
        }
        resolve(blob);
      },
      'image/png',
      1.0
    );
  });
}

function renderTextStripDataUrl(
  label: QrBatchLabelItem,
  widthMm: number,
  heightMm: number
): string | null {
  if (typeof document === 'undefined') return null;
  // 600 DPI high-resolution raster text block with native HarfBuzz/Vazirmatn RTL shaping
  const pxPerMm = 600 / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthMm * pxPerMm);
  canvas.height = Math.round(heightMm * pxPerMm);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  drawLabelTextOnCanvas(ctx, label, 0, 0, {
    widthPx: canvas.width,
    heightPx: canvas.height,
    scaleFactor: pxPerMm,
  });

  return canvas.toDataURL('image/png');
}

function renderFooterStripDataUrl(text: string, widthMm: number, heightMm: number): string | null {
  if (typeof document === 'undefined') return null;
  const pxPerMm = 300 / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthMm * pxPerMm);
  canvas.height = Math.round(heightMm * pxPerMm);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `500 ${Math.round(2.4 * pxPerMm)}px "Vazirmatn", Tahoma, sans-serif`;
  ctx.fillStyle = '#94A3B8';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  return canvas.toDataURL('image/png');
}

/**
 * Generates a real A4 portrait PDF (210 × 297 mm) with pure vector QR codes (exact 30 × 30 mm),
 * optional vector cut lines, and crisp 600-DPI RTL Persian label text.
 */
export async function generateA4BatchQrPdfBlob(
  labels: QrBatchLabelItem[],
  options: BatchExportOptions
): Promise<Blob> {
  await ensureFontsReady();
  const { jsPDF } = await import('jspdf');

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pages = chunkLabelsIntoPages(labels, LABELS_PER_PAGE);
  const cells = computePageLayoutMm();

  for (let pIdx = 0; pIdx < pages.length; pIdx++) {
    if (pIdx > 0) {
      doc.addPage('a4', 'portrait');
    }
    const pageItems = pages[pIdx];

    // White sheet background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, 'F');

    for (let i = 0; i < pageItems.length && i < cells.length; i++) {
      const item = pageItems[i];
      const cell = cells[i];

      // Optional subtle dashed cut lines around each 58×64 mm label
      if (options.showCutLines) {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.22);
        doc.setLineDashPattern([2, 1.8], 0);
        doc.rect(cell.cellX, cell.cellY, cell.cellWidth, cell.cellHeight, 'S');
        doc.setLineDashPattern([], 0);
      }

      // Pure PDF Vector QR Code at exact 30.0 × 30.0 mm
      const matrix = createQrMatrix(item.qrUrl);
      const modMm = cell.qrSize / matrix.size;
      doc.setFillColor(15, 23, 42);

      for (let r = 0; r < matrix.size; r++) {
        let c = 0;
        while (c < matrix.size) {
          if (!matrix.isDark(r, c)) {
            c++;
            continue;
          }
          const startCol = c;
          while (c < matrix.size && matrix.isDark(r, c)) {
            c++;
          }
          const runWidth = (c - startCol) * modMm;
          doc.rect(
            cell.qrX + startCol * modMm,
            cell.qrY + r * modMm,
            runWidth + 0.004,
            modMm + 0.004,
            'F'
          );
        }
      }

      // Crisp 600 DPI RTL Persian text strip (code, name, location)
      const textImg = renderTextStripDataUrl(item, cell.textWidth, cell.textHeight);
      if (textImg) {
        doc.addImage(textImg, 'PNG', cell.textX, cell.textY, cell.textWidth, cell.textHeight, undefined, 'FAST');
      } else {
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text(item.assetCode, cell.textX + cell.textWidth / 2, cell.textY + 4, { align: 'center' });
      }
    }

    // Subtle non-intrusive page footer in bottom margin
    const footerText = options.isDemo
      ? `DEMO DATA — برچسب تجهیزات ایمنی هتل آراز · صفحه ${pIdx + 1} از ${pages.length}`
      : `سامانه HSE هتل آراز نوشهر · صفحه ${pIdx + 1} از ${pages.length}`;
    const footerImg = renderFooterStripDataUrl(footerText, 160, 6);
    if (footerImg) {
      doc.addImage(footerImg, 'PNG', (A4_WIDTH_MM - 160) / 2, A4_HEIGHT_MM - 8.5, 160, 6, undefined, 'FAST');
    }

    options.onProgress?.(pIdx + 1, pages.length);
  }

  return doc.output('blob');
}

export interface PngBatchExportResult {
  mode: 'single_png' | 'zip';
  filename: string;
  blob: Blob;
  sheetFilenames: string[];
  pageCount: number;
}

export async function generateA4BatchQrPngOrZip(
  labels: QrBatchLabelItem[],
  options: BatchExportOptions & { forceZip?: boolean }
): Promise<PngBatchExportResult> {
  const pages = chunkLabelsIntoPages(labels, LABELS_PER_PAGE);
  if (pages.length === 0) {
    throw new Error('هیچ تجهیزی برای تولید خروجی انتخاب نشده است.');
  }

  const sheetFiles: { filename: string; blob: Blob }[] = [];
  for (let i = 0; i < pages.length; i++) {
    const filename = formatSheetFilename(i + 1);
    const blob = await renderA4SheetPngBlob(pages[i], i + 1, pages.length, options);
    sheetFiles.push({ filename, blob });
    options.onProgress?.(i + 1, pages.length);
  }

  if (sheetFiles.length === 1 && !options.forceZip) {
    return {
      mode: 'single_png',
      filename: sheetFiles[0].filename,
      blob: sheetFiles[0].blob,
      sheetFilenames: [sheetFiles[0].filename],
      pageCount: 1,
    };
  }

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const file of sheetFiles) {
    zip.file(file.filename, file.blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    mode: 'zip',
    filename: 'ARAZ_QR_Sheets.zip',
    blob: zipBlob,
    sheetFilenames: sheetFiles.map((f) => f.filename),
    pageCount: sheetFiles.length,
  };
}
