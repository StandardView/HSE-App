import QRCode from 'qrcode';
import type { Asset, HotelLocation } from '../types/hse';

const PAGE_WIDTH = 2480;
const PAGE_HEIGHT = 3508;
const MARGIN = 80;
const GAP = 30;
const COLUMNS = 3;
const ROWS = 4;
const QR_SIZE = Math.round((30 / 25.4) * 300);
const CELL_WIDTH = (PAGE_WIDTH - MARGIN * 2 - GAP * (COLUMNS - 1)) / COLUMNS;
const CELL_HEIGHT = (PAGE_HEIGHT - MARGIN * 2 - GAP * (ROWS - 1)) / ROWS;

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('ساخت تصویر ناموفق بود.')), type, quality));
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

async function renderSheets(assets: Asset[], locations: HotelLocation[]): Promise<HTMLCanvasElement[]> {
  const pages: HTMLCanvasElement[] = [];
  for (let letIndex = 0; letIndex < assets.length; letIndex += 12) {
    const canvas = document.createElement('canvas');
    canvas.width = PAGE_WIDTH;
    canvas.height = PAGE_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas در مرورگر در دسترس نیست.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    const pageAssets = assets.slice(letIndex, letIndex + 12);
    for (let i = 0; i < pageAssets.length; i++) {
      const asset = pageAssets[i];
      const col = i % COLUMNS;
      const row = Math.floor(i / COLUMNS);
      const x = MARGIN + col * (CELL_WIDTH + GAP);
      const y = MARGIN + row * (CELL_HEIGHT + GAP);
      const location = locations.find((item) => item.id === asset.location_id)?.name || '—';
      ctx.strokeStyle = '#d1d5db';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.strokeRect(x + 1, y + 1, CELL_WIDTH - 2, CELL_HEIGHT - 2);
      ctx.setLineDash([]);
      const targetUrl = `${window.location.origin}/?asset=${encodeURIComponent(asset.qr_token)}`;
      const qrData = await QRCode.toDataURL(targetUrl, { width: QR_SIZE, margin: 2, errorCorrectionLevel: 'Q', color: { dark: '#000000', light: '#ffffff' } });
      const qrImage = new Image();
      qrImage.src = qrData;
      await new Promise<void>((resolve, reject) => { qrImage.onload = () => resolve(); qrImage.onerror = () => reject(new Error('بارگذاری QR ناموفق بود.')); });
      const qrX = x + (CELL_WIDTH - QR_SIZE) / 2;
      const qrY = y + 48;
      ctx.drawImage(qrImage, qrX, qrY, QR_SIZE, QR_SIZE);
      const textMax = CELL_WIDTH - 48;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 38px Arial, sans-serif';
      const codeLines = wrapText(ctx, asset.asset_code, textMax);
      let textY = qrY + QR_SIZE + 24;
      codeLines.slice(0, 1).forEach((line) => { ctx.fillText(line, x + CELL_WIDTH / 2, textY); textY += 48; });
      ctx.font = '32px Arial, sans-serif';
      for (const line of wrapText(ctx, asset.name || '', textMax).slice(0, 2)) { ctx.fillText(line, x + CELL_WIDTH / 2, textY); textY += 42; }
      for (const line of wrapText(ctx, location, textMax).slice(0, 2)) { ctx.fillText(line, x + CELL_WIDTH / 2, textY); textY += 42; }
    }
    pages.push(canvas);
  }
  return pages;
}

function bytesFromString(value: string): Uint8Array { return new TextEncoder().encode(value); }
function asArrayBuffer(bytes: Uint8Array): ArrayBuffer { const copy = new Uint8Array(bytes.length); copy.set(bytes); return copy.buffer; }
function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function makePdf(jpegs: Uint8Array[]): Blob {
  const objects: Uint8Array[] = [];
  const pageRefs = jpegs.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  objects[1] = bytesFromString('<< /Type /Catalog /Pages 2 0 R >>');
  objects[2] = bytesFromString(`<< /Type /Pages /Kids [${pageRefs}] /Count ${jpegs.length} >>`);
  jpegs.forEach((jpeg, i) => {
    const pageId = 3 + i * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    objects[pageId] = bytesFromString(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    const stream = bytesFromString('q 595.28 0 0 841.89 0 0 cm /Im0 Do Q');
    objects[contentId] = concatBytes([bytesFromString(`<< /Length ${stream.length} >>\nstream\n`), stream, bytesFromString('\nendstream')]);
    objects[imageId] = concatBytes([
      bytesFromString(`<< /Type /XObject /Subtype /Image /Width ${PAGE_WIDTH} /Height ${PAGE_HEIGHT} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`),
      jpeg,
      bytesFromString('\nendstream'),
    ]);
  });
  const parts: Uint8Array[] = [bytesFromString('%PDF-1.4\n%âãÏÓ\n')];
  const offsets = [0];
  let offset = parts[0].length;
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = offset;
    const wrapped = concatBytes([bytesFromString(`${i} 0 obj\n`), objects[i], bytesFromString('\nendobj\n')]);
    parts.push(wrapped);
    offset += wrapped.length;
  }
  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  parts.push(bytesFromString(xref));
  return new Blob(parts.map(asArrayBuffer), { type: 'application/pdf' });
}

function crc32(data: Uint8Array): number {
  let crc = -1;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

function makeZip(files: { name: string; data: Uint8Array }[]): Blob {
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const file of files) {
    const name = bytesFromString(file.name);
    const crc = crc32(file.data);
    const header = new Uint8Array(30 + name.length);
    const v = viewOf(header);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
    v.setUint16(8, 0, true); v.setUint32(14, crc, true); v.setUint32(18, file.data.length, true);
    v.setUint32(22, file.data.length, true); v.setUint16(26, name.length, true); header.set(name, 30);
    local.push(header, file.data);
    const c = new Uint8Array(46 + name.length);
    const cv = viewOf(c);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, file.data.length, true); cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); c.set(name, 46);
    central.push(c);
    offset += header.length + file.data.length;
  }
  const centralBytes = concatBytes(central);
  const end = new Uint8Array(22);
  const ev = viewOf(end);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralBytes.length, true); ev.setUint32(16, offset, true);
  return new Blob([...local, centralBytes, end].map(asArrayBuffer), { type: 'application/zip' });
}

export async function downloadQrSheetPngZip(assets: Asset[], locations: HotelLocation[]): Promise<void> {
  const pages = await renderSheets(assets, locations);
  const files: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < pages.length; i++) {
    const blob = await canvasBlob(pages[i], 'image/png');
    files.push({ name: `ARAZ_QR_Sheet_${String(i + 1).padStart(3, '0')}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
  }
  downloadBlob(makeZip(files), 'ARAZ_QR_Sheets_PNG.zip');
}

export async function downloadQrSheetPdf(assets: Asset[], locations: HotelLocation[]): Promise<void> {
  const pages = await renderSheets(assets, locations);
  const jpegs: Uint8Array[] = [];
  for (const page of pages) {
    const blob = await canvasBlob(page, 'image/jpeg', 0.98);
    jpegs.push(new Uint8Array(await blob.arrayBuffer()));
  }
  downloadBlob(makePdf(jpegs), 'ARAZ_QR_Sheets_A4.pdf');
}
