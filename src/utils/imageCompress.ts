// Client-side image compression for HSE evidence.
export interface CompressedImageResult {
  dataUrl: string;
  sizeKb: number;
  originalSizeKb: number;
  width: number;
  height: number;
  mimeType: string;
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/webp', 'image/png']);

export async function compressImageFile(
  file: File,
  maxSizeKb = 2048,
  maxDimension = 1920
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

  const mimeType = 'image/webp';
  let actualMime = mimeType;
  let quality = 0.88;
  let dataUrl = canvas.toDataURL(mimeType, quality);

  if (!dataUrl.startsWith('data:image/webp')) {
    actualMime = 'image/jpeg';
    dataUrl = canvas.toDataURL(actualMime, quality);
  }

  const getSizeKb = (value: string) => Math.round((value.length * 3) / 4 / 1024);
  let sizeKb = getSizeKb(dataUrl);

  while (sizeKb > maxSizeKb && quality > 0.75) {
    quality = Math.max(0.75, quality - 0.05);
    dataUrl = canvas.toDataURL(actualMime, quality);
    sizeKb = getSizeKb(dataUrl);
  }

  if (sizeKb > maxSizeKb) {
    throw new Error(`حجم تصویر پس از فشرده‌سازی (${sizeKb} کیلوبایت) از حد مجاز (${maxSizeKb} کیلوبایت) بیشتر است. لطفاً تصویر را با وضوح یا حجم کمتر انتخاب کنید.`);
  }

  return {
    dataUrl,
    sizeKb,
    originalSizeKb: Math.round(file.size / 1024),
    width: targetW,
    height: targetH,
    mimeType: actualMime,
  };
}
