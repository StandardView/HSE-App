// Client-side Image Compression & Resize to protect Supabase Free Plan 1 GB Storage Quota

export interface CompressedImageResult {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
  mimeType: string;
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/webp', 'image/png']);

export async function compressImageFile(
  file: File,
  maxSizeKb = 1024,
  maxDimension = 1280
): Promise<CompressedImageResult> {
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error('فرمت فایل مجاز نیست. فقط تصاویر JPEG، WebP یا PNG مجاز هستند.');
  }

  const imageBitmap = await createImageBitmap(file);
  let targetW = imageBitmap.width;
  let targetH = imageBitmap.height;

  if (targetW > maxDimension || targetH > maxDimension) {
    const ratio = Math.min(maxDimension / targetW, maxDimension / targetH);
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    imageBitmap.close();
    throw new Error('مرورگر امکان پردازش تصویر را ندارد.');
  }

  ctx.drawImage(imageBitmap, 0, 0, targetW, targetH);
  imageBitmap.close();

  // Prefer WebP or JPEG for optimal compression on free tier
  const mimeType = 'image/webp';
  let quality = 0.82;
  let dataUrl = canvas.toDataURL(mimeType, quality);

  // If browser falls back to PNG or exceeds maxSizeKb, iteratively reduce quality with JPEG
  let actualMime = dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';
  if (actualMime !== 'image/webp') {
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  let sizeKb = Math.round((dataUrl.length * 3) / 4 / 1024);
  while (sizeKb > maxSizeKb && quality > 0.35) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL(actualMime, quality);
    sizeKb = Math.round((dataUrl.length * 3) / 4 / 1024);
  }

  if (sizeKb > maxSizeKb) {
    throw new Error(`حجم تصویر پس از فشرده‌سازی (${sizeKb} کیلوبایت) از حد مجاز (${maxSizeKb} کیلوبایت) بیشتر است.`);
  }

  return {
    dataUrl,
    sizeKb,
    width: targetW,
    height: targetH,
    mimeType: actualMime,
  };
}
