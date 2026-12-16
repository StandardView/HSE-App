// Accurate Gregorian <-> Jalali (Shamsi) Calendar Utilities (Zero external cost)

const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

const PERSIAN_WEEKDAYS = [
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
  'شنبه',
];

export function toPersianDigits(input: string | number): string {
  const map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return String(input).replace(/\d/g, (d) => map[Number(d)]);
}

export function gregorianToJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 +
    365 * gy +
    Math.floor((gy2 + 3) / 4) -
    Math.floor((gy2 + 99) / 100) +
    Math.floor((gy2 + 399) / 400) +
    gd +
    g_d_m[gm - 1];
  let jy = -1595 + 33 * Math.floor(days / 12053);
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    jy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

export function formatJalaliDate(isoOrDate: string | Date | null | undefined, includeTime = false): string {
  if (!isoOrDate) return '—';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';

  const [jy, jm, jd] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${jy}/${pad(jm)}/${pad(jd)}`;

  if (!includeTime) return toPersianDigits(base);
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  return toPersianDigits(`${base} ${hh}:${mm}`);
}

export function formatJalaliLong(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';

  const [jy, jm, jd] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  const weekday = PERSIAN_WEEKDAYS[d.getDay()];
  const monthName = PERSIAN_MONTHS[jm - 1];
  return toPersianDigits(`${weekday} ${jd} ${monthName} ${jy}`);
}

export function getJalaliMonthKey(isoDate: string): { key: string; label: string; sortValue: number } {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return { key: 'unknown', label: 'نامشخص', sortValue: 0 };
  const [jy, jm] = gregorianToJalali(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return {
    key: `${jy}-${String(jm).padStart(2, '0')}`,
    label: `${PERSIAN_MONTHS[jm - 1]} ${toPersianDigits(jy)}`,
    sortValue: jy * 100 + jm,
  };
}

export function daysBetween(aIso: string, bIso: string): number {
  const a = new Date(aIso).getTime();
  const b = new Date(bIso).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}


/** Convert a Jalali date to its Gregorian calendar equivalent. */
export function jalaliToGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd) || jm < 1 || jm > 12 || jd < 1 || jd > 31) {
    throw new RangeError('تاریخ شمسی نامعتبر است.');
  }

  // Find Nowruz for the requested Jalali year using the existing forward converter.
  const searchStart = new Date(jy + 621, 2, 19);
  let yearStart: Date | null = null;
  for (let offset = 0; offset < 16; offset++) {
    const candidate = new Date(searchStart.getFullYear(), searchStart.getMonth(), searchStart.getDate() + offset);
    const [cy, cm, cd] = gregorianToJalali(candidate.getFullYear(), candidate.getMonth() + 1, candidate.getDate());
    if (cy === jy && cm === 1 && cd === 1) {
      yearStart = candidate;
      break;
    }
  }
  if (!yearStart) throw new RangeError('سال شمسی خارج از محدوده پشتیبانی است.');

  const dayOffset = (jm - 1) <= 6 ? (jm - 1) * 31 + jd - 1 : 186 + (jm - 7) * 30 + jd - 1;
  const result = new Date(yearStart.getFullYear(), yearStart.getMonth(), yearStart.getDate() + dayOffset);
  const [checkYear, checkMonth, checkDay] = gregorianToJalali(result.getFullYear(), result.getMonth() + 1, result.getDate());
  if (checkYear !== jy || checkMonth !== jm || checkDay !== jd) throw new RangeError('روز انتخاب‌شده در تقویم شمسی وجود ندارد.');
  return [result.getFullYear(), result.getMonth() + 1, result.getDate()];
}

/** Number of days in a Jalali month, including leap-year Esfand. */
export function getJalaliMonthDays(jy: number, jm: number): number {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || jm < 1 || jm > 12) {
    throw new RangeError('ماه شمسی نامعتبر است.');
  }
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const start = jalaliToGregorian(jy, 1, 1);
  const next = jalaliToGregorian(jy + 1, 1, 1);
  const startUtc = Date.UTC(start[0], start[1] - 1, start[2]);
  const nextUtc = Date.UTC(next[0], next[1] - 1, next[2]);
  return (nextUtc - startUtc) / 86400000 === 366 ? 30 : 29;
}

/** Add Jalali calendar months while retaining local time and clamping the day. */
export function addJalaliMonths(date: Date, months: number): Date {
  if (!(date instanceof Date) || Number.isNaN(date.getTime()) || !Number.isInteger(months)) {
    throw new RangeError('تاریخ یا تعداد ماه نامعتبر است.');
  }
  const [jy, jm, jd] = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const targetIndex = jy * 12 + (jm - 1) + months;
  const targetYear = Math.floor(targetIndex / 12);
  const targetMonth = ((targetIndex % 12) + 12) % 12 + 1;
  const targetDay = Math.min(jd, getJalaliMonthDays(targetYear, targetMonth));
  const [gy, gm, gd] = jalaliToGregorian(targetYear, targetMonth, targetDay);
  return new Date(gy, gm - 1, gd, date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
}

/** Add Jalali calendar years while retaining local time and clamping leap-day dates. */
export function addJalaliYears(date: Date, years: number): Date {
  if (!(date instanceof Date) || Number.isNaN(date.getTime()) || !Number.isInteger(years)) {
    throw new RangeError('تاریخ یا تعداد سال نامعتبر است.');
  }
  const [jy, jm, jd] = gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
  const targetYear = jy + years;
  const targetDay = Math.min(jd, getJalaliMonthDays(targetYear, jm));
  const [gy, gm, gd] = jalaliToGregorian(targetYear, jm, targetDay);
  return new Date(gy, gm - 1, gd, date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
}
