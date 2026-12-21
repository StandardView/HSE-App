import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Download, ExternalLink, Plus, Printer, QrCode, Trash2 } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';

type InstructionType = {
  id: string;
  name: string;
  url: string;
};

const STORAGE_KEY = 'araz-extinguisher-instruction-qr-v1';
const EXTINGUISHER_TYPE_OPTIONS = [
  'کپسول آب (Water)',
  'کپسول آب و گاز (Water Mist)',
  'کپسول فوم (Foam – AFFF)',
  'کپسول پودر و گاز (ABC)',
  'کپسول پودر خشک (BC)',
  'کپسول دی‌اکسید کربن (CO₂)',
  'کپسول مواد شیمیایی تر (Wet Chemical)',
  'کپسول پودر کلاس D (فلزات قابل اشتعال)',
  'کپسول گاز پاک (Clean Agent)',
  'کپسول هالون (Halon)',
  'کپسول پودر گرافیتی (Graphite Powder)',
  'کپسول پودر سدیم کلرید (Sodium Chloride)',
] as const;

const DEFAULT_TYPES: InstructionType[] = [
  {
    id: 'abc',
    name: 'کپسول پودر و گاز (ABC)',
    url: 'https://drive.google.com/file/d/1cu0dJT3ylXkuPJWexQggOwv6UXjVk8YB/view?usp=sharing',
  },
];

const readSavedTypes = (): InstructionType[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TYPES;
    const parsed = JSON.parse(raw) as InstructionType[];
    if (!Array.isArray(parsed)) return DEFAULT_TYPES;
    const saved = parsed.filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.url === 'string'
    );
    const abc = saved.find((item) => item.id === 'abc');
    // Do not recreate ABC if the user has explicitly removed it.
    return abc ? [{ ...DEFAULT_TYPES[0], ...abc, name: DEFAULT_TYPES[0].name }, ...saved.filter((item) => item.id !== 'abc')] : saved;
  } catch {
    return DEFAULT_TYPES;
  }
};

export const ExtinguisherInstructionsModule: React.FC = () => {
  const [instructionTypes, setInstructionTypes] = useState<InstructionType[]>(readSavedTypes);
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(['abc']));
  const [quantities, setQuantities] = useState<Record<string, number>>({ abc: 12 });
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingUrl, setEditingUrl] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(instructionTypes));
    } catch {
      setError('ذخیره اطلاعات در این مرورگر ممکن نیست. فضای ذخیره‌سازی مرورگر را بررسی کنید.');
    }
  }, [instructionTypes]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      instructionTypes.map(async (item) => {
        const dataUrl = await QRCode.toDataURL(item.url, {
          width: 720,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: { dark: '#14243A', light: '#FFFFFF' },
        });
        return [item.id, dataUrl] as const;
      })
    )
      .then((entries) => {
        if (!cancelled) setQrImages(Object.fromEntries(entries));
      })
      .catch(() => {
        if (!cancelled) setError('تولید یک یا چند QR Code ناموفق بود. لینک‌ها را بررسی و صفحه را دوباره بارگذاری کنید.');
      });
    return () => {
      cancelled = true;
    };
  }, [instructionTypes]);

  const selectedTypes = useMemo(
    () => instructionTypes.filter((item) => selectedIds.has(item.id)),
    [instructionTypes, selectedIds]
  );

  const totalLabels = selectedTypes.reduce(
    (sum, item) => sum + Math.max(1, Math.min(120, quantities[item.id] || 12)),
    0
  );
  const totalPages = Math.ceil(totalLabels / 12);

  const addInstructionType = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setSuccess('');
    const name = newName.trim();
    const url = newUrl.trim();
    if (!name || !url) {
      setError('نام نوع کپسول و لینک دستورالعمل را وارد کنید.');
      return;
    }
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      setError('لینک واردشده معتبر نیست.');
      return;
    }
    if (parsedUrl.protocol !== 'https:') {
      setError('لینک باید با https:// شروع شود.');
      return;
    }
    if (instructionTypes.some((item) => item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError('این نام قبلاً ثبت شده است.');
      return;
    }
    const id = `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setInstructionTypes((prev) => [...prev, { id, name, url }]);
    setSelectedIds((prev) => new Set([...prev, id]));
    setQuantities((prev) => ({ ...prev, [id]: 12 }));
    setNewName('');
    setNewUrl('');
    setSuccess('نوع کپسول اضافه شد و QR Code آن آماده می‌شود.');
  };

  const startEditingUrl = (item: InstructionType) => {
    setEditingId(item.id);
    setEditingUrl(item.url);
    setError('');
    setSuccess('');
  };

  const saveEditedUrl = (item: InstructionType) => {
    setError('');
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(editingUrl.trim());
    } catch {
      setError('لینک واردشده معتبر نیست.');
      return;
    }
    if (parsedUrl.protocol !== 'https:') {
      setError('لینک باید با https:// شروع شود.');
      return;
    }
    setInstructionTypes((prev) => prev.map((entry) => entry.id === item.id ? { ...entry, url: parsedUrl.toString() } : entry));
    setEditingId(null);
    setEditingUrl('');
    setSuccess('لینک دستورالعمل به‌روزرسانی شد و QR Code جدید ساخته می‌شود.');
  };

  const removeInstructionType = (item: InstructionType) => {
    if (!window.confirm(`نوع «${item.name}» و QR آن حذف شود؟`)) return;
    setInstructionTypes((prev) => prev.filter((entry) => entry.id !== item.id));
    if (editingId === item.id) { setEditingId(null); setEditingUrl(''); }
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    setQrImages((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const downloadQr = async (item: InstructionType) => {
    try {
      const qr = QRCode.create(item.url, { errorCorrectionLevel: 'H' });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is unavailable');

      canvas.width = 1200;
      canvas.height = 1420;
      const qrArea = 1000;
      const quietZone = 4;
      const moduleCount = qr.modules.size;
      const moduleSize = qrArea / (moduleCount + quietZone * 2);
      const qrOffsetX = (canvas.width - qrArea) / 2;
      const qrOffsetY = 40;

      // The canvas is not filled, so its background remains transparent.
      ctx.fillStyle = '#14243A';
      for (let row = 0; row < moduleCount; row += 1) {
        for (let col = 0; col < moduleCount; col += 1) {
          if (qr.modules.get(row, col)) {
            const x = qrOffsetX + (col + quietZone) * moduleSize;
            const y = qrOffsetY + (row + quietZone) * moduleSize;
            ctx.fillRect(x, y, Math.ceil(moduleSize), Math.ceil(moduleSize));
          }
        }
      }

      if (document.fonts?.load) {
        await document.fonts.load('700 46px Vazirmatn');
        await document.fonts.load('400 32px Vazirmatn');
      }
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#14243A';
      ctx.font = '700 46px Vazirmatn, sans-serif';

      const maxTextWidth = 1120;
      const words = item.name.split(/\s+/);
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(candidate).width > maxTextWidth) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) lines.push(line);

      let textY = 1110;
      for (const nameLine of lines) {
        ctx.fillText(nameLine, canvas.width / 2, textY, maxTextWidth);
        textY += 58;
      }
      ctx.font = '400 32px Vazirmatn, sans-serif';
      ctx.fillText('برای مشاهده دستورالعمل اسکن کنید', canvas.width / 2, textY + 12, maxTextWidth);

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `${item.id}-instruction-QR.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      setError('ساخت فایل PNG ناموفق بود. صفحه را دوباره بارگذاری و مجدداً تلاش کنید.');
    }
  };

  const printSelectedLabels = () => {
    setError('');
    if (selectedTypes.length === 0) {
      setError('برای چاپ، حداقل یک نوع کپسول را انتخاب کنید.');
      return;
    }
    const missingQr = selectedTypes.find((item) => !qrImages[item.id]);
    if (missingQr) {
      setError('تولید QR Code هنوز کامل نشده است. چند لحظه دیگر دوباره تلاش کنید.');
      return;
    }

    const labels: Array<{ name: string; image: string }> = [];
    selectedTypes.forEach((item) => {
      const count = Math.max(1, Math.min(120, Math.floor(quantities[item.id] || 12)));
      for (let i = 0; i < count; i += 1) {
        labels.push({ name: item.name, image: qrImages[item.id] });
      }
    });
    const pages: typeof labels[] = [];
    for (let i = 0; i < labels.length; i += 12) pages.push(labels.slice(i, i + 12));

    const printWindow = window.open('', '_blank', 'width=1000,height=900');
    if (!printWindow) {
      setError('پنجره چاپ باز نشد. اجازه بازشدن Pop-up را برای این سایت فعال کنید.');
      return;
    }

    const pageMarkup = pages
      .map(
        (page, pageIndex) => `
          <section class="sheet">
            ${page
              .map(
                (label) => `
                  <article class="label">
                    <img src="${label.image}" alt="QR ${label.name}" />
                    <div class="label-name">${label.name}</div>
                    <div class="hint">برای مشاهده دستورالعمل اسکن کنید</div>
                  </article>
                `
              )
              .join('')}
            ${Array.from({ length: 12 - page.length }, () => '<article class="label empty"></article>').join('')}
          </section>
        `
      )
      .join('');

    printWindow.document.write(`
      <!doctype html>
      <html lang="fa" dir="rtl">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>چاپ گروهی QR دستورالعمل کپسول‌ها</title>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
          <link
            id="print-font-stylesheet"
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap"
          />
          <style>
            * { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; font-family: 'Vazirmatn', sans-serif; color: #14243A; }
            .label, .label-name, .hint { font-family: 'Vazirmatn', sans-serif; }
            .sheet {
              width: 210mm;
              height: 297mm;
              padding: 8mm;
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              grid-template-rows: repeat(4, 1fr);
              gap: 3mm;
              page-break-after: always;
              break-after: page;
              overflow: hidden;
            }
            .sheet:last-child { page-break-after: auto; break-after: auto; }
            .label {
              min-width: 0;
              min-height: 0;
              border: 0.25mm dashed #9AA7B8;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              text-align: center;
              padding: 2mm;
              overflow: hidden;
            }
            .label img { width: 31mm; height: 31mm; object-fit: contain; display: block; }
            .label-name { font-size: 10pt; font-weight: 700; line-height: 1.35; margin-top: 2mm; max-width: 100%; overflow-wrap: anywhere; }
            .hint { font-size: 7pt; color: #475569; margin-top: 1mm; }
            .empty { border-color: transparent; }
            @page { size: A4 portrait; margin: 0; }
            @media screen {
              body { background: #e5e7eb; }
              .sheet { margin: 10mm auto; background: white; box-shadow: 0 2px 12px #0002; }
            }
          </style>
        </head>
        <body>
          ${pageMarkup}
          <script>
            window.onload = async () => {
              const fontStylesheet = document.getElementById('print-font-stylesheet');
              if (fontStylesheet && !fontStylesheet.sheet) {
                await new Promise((resolve) => {
                  fontStylesheet.addEventListener('load', resolve, { once: true });
                  fontStylesheet.addEventListener('error', resolve, { once: true });
                  setTimeout(resolve, 5000);
                });
              }
              try {
                await document.fonts.load('400 10pt Vazirmatn');
                await document.fonts.load('700 10pt Vazirmatn');
                await document.fonts.ready;
              } catch (error) {}
              setTimeout(() => window.print(), 300);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="QR دستورالعمل کپسول‌ها"
        description="برای هر نوع کپسول، لینک دستورالعمل را ثبت کنید؛ QR ثابت بسازید و برچسب‌ها را به‌صورت گروهی روی کاغذ A4 چاپ کنید."
      />

      <section className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div>
          <h3 className="font-semibold text-[#172033] dark:text-slate-100">افزودن نوع کپسول جدید</h3>
          <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">نام نوع کپسول و لینک عمومی تصویر یا فایل دستورالعمل را وارد کنید.</p>
        </div>
        <form onSubmit={addInstructionType} className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label htmlFor="extinguisher-name" className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">نام نوع کپسول</label>
            <select id="extinguisher-name" value={newName} onChange={(event) => setNewName(event.target.value)} required
              className="w-full rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-[#172033] dark:text-slate-100 outline-none focus:border-[#2563EB]">
              <option value="" disabled>نوع کپسول را انتخاب کنید</option>
              {EXTINGUISHER_TYPE_OPTIONS.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="extinguisher-url" className="block text-xs font-medium text-[#475569] dark:text-slate-300 mb-1.5">لینک عمومی دستورالعمل</label>
            <input id="extinguisher-url" type="url" value={newUrl} onChange={(event) => setNewUrl(event.target.value)} placeholder="https://drive.google.com/..." required
              className="w-full rounded-lg border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-[#172033] dark:text-slate-100 outline-none focus:border-[#2563EB] text-left" dir="ltr" />
          </div>
          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">لینک باید برای افرادی که QR را اسکن می‌کنند قابل مشاهده باشد.</p>
            <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-[#14243A] hover:bg-[#203957] text-white px-4 py-2.5 text-sm font-medium">
              <Plus className="w-4 h-4" /> افزودن و ساخت QR
            </button>
          </div>
        </form>
        {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
        {success && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{success}</p>}
      </section>

      <section className="rounded-xl border border-[#E2E8F0] dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="font-semibold text-[#172033] dark:text-slate-100">فهرست QR دستورالعمل‌ها</h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-1">تعداد نسخه چاپی هر نوع را تعیین و موارد موردنظر را انتخاب کنید.</p>
          </div>
          <button type="button" onClick={printSelectedLabels} disabled={selectedTypes.length === 0 || selectedTypes.some((item) => !qrImages[item.id])}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-medium">
            <Printer className="w-4 h-4" /> چاپ گروهی A4 (۱۲ برچسب در هر صفحه)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#64748B] dark:text-slate-400">
          <span>{instructionTypes.length} نوع کپسول</span>
          <span>{totalLabels} برچسب انتخاب‌شده</span>
          <span>{totalPages} صفحه A4 موردنیاز</span>
        </div>

        <div className="space-y-3">
          {instructionTypes.map((item) => (
            <article key={item.id} className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-[auto_112px_minmax(0,1fr)] gap-4 items-center">
              <div className="flex sm:flex-col items-center justify-between sm:justify-center gap-3">
                <input type="checkbox" checked={selectedIds.has(item.id)} onChange={() => toggleSelected(item.id)} aria-label={`انتخاب ${item.name} برای چاپ`} className="w-4 h-4 accent-[#2563EB]" />
                {item.id === 'abc' && <span className="text-[10px] rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2 py-1">پیش‌فرض</span>}
              </div>
              <div className="bg-white rounded-lg border border-[#E2E8F0] p-2 flex flex-col items-center">
                {qrImages[item.id] ? <img src={qrImages[item.id]} alt={`QR ${item.name}`} className="w-24 h-24 object-contain" /> : <div className="w-24 h-24 flex items-center justify-center text-[10px] text-slate-500">در حال تولید...</div>}
                <span className="text-[10px] text-slate-600 mt-1 text-center">QR ثابت</span>
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[#172033] dark:text-slate-100">{item.name}</h4>
                  <button type="button" onClick={() => removeInstructionType(item)} className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:text-red-700">
                    <Trash2 className="w-3.5 h-3.5" /> حذف
                  </button>
                </div>
                {editingId === item.id ? (
                  <div className="space-y-2">
                    <input type="url" value={editingUrl} onChange={(event) => setEditingUrl(event.target.value)} dir="ltr" aria-label="لینک جدید دستورالعمل"
                      className="w-full rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-left text-[#172033] dark:text-slate-100" />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => saveEditedUrl(item)} className="rounded-md bg-[#2563EB] px-3 py-1.5 text-xs text-white">ذخیره لینک</button>
                      <button type="button" onClick={() => { setEditingId(null); setEditingUrl(''); }} className="rounded-md border border-[#CBD5E1] dark:border-slate-700 px-3 py-1.5 text-xs">انصراف</button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <a href={item.url} target="_blank" rel="noreferrer" className="text-xs text-[#2563EB] dark:text-blue-400 break-all hover:underline inline-flex items-center gap-1" dir="ltr">
                      <span>{item.url}</span><ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                    <button type="button" onClick={() => startEditingUrl(item)} className="block text-[11px] text-[#2563EB] dark:text-blue-400 hover:underline">تغییر لینک دستورالعمل</button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="text-xs text-[#475569] dark:text-slate-300" htmlFor={`qty-${item.id}`}>تعداد چاپ:</label>
                  <input id={`qty-${item.id}`} type="number" min={1} max={120} value={quantities[item.id] ?? 12}
                    onChange={(event) => {
                      const value = Math.max(1, Math.min(120, Number(event.target.value) || 1));
                      setQuantities((prev) => ({ ...prev, [item.id]: value }));
                    }}
                    className="w-20 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs text-center text-[#172033] dark:text-slate-100" />
                  <button type="button" onClick={() => downloadQr(item)} disabled={!qrImages[item.id]}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 px-3 py-1.5 text-xs text-[#334155] dark:text-slate-200 disabled:opacity-50">
                    <Download className="w-3.5 h-3.5" /> دریافت PNG
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        <p className="text-[11px] leading-6 text-[#64748B] dark:text-slate-400">
          برای چاپ ۱۲ برچسب از یک نوع، همان نوع را انتخاب کنید و تعداد را روی ۱۲ بگذارید. در چاپ چند نوع، تعداد هرکدام جداگانه محاسبه می‌شود؛ هر صفحه A4 شامل ۳ ستون و ۴ ردیف است. اطلاعات انواع اضافه‌شده در همین مرورگر ذخیره می‌شود.
        </p>
      </section>
    </div>
  );
};

export default ExtinguisherInstructionsModule;
