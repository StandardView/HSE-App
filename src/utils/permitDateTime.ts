/** Convert local datetime input values to/from UTC ISO strings safely. */
export function toLocalDateTimeInput(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localDateTimeToIso(value: string): string {
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) throw new RangeError('تاریخ و ساعت را کامل وارد کنید.');
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const [year, month, day, hour, minute] = [yearText, monthText, dayText, hourText, minuteText].map(Number);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute) {
    throw new RangeError('تاریخ یا ساعت انتخاب‌شده معتبر نیست.');
  }
  return date.toISOString();
}

export function validatePermitDateRange(startValue: string, endValue: string): { startTime: string; endTime: string } {
  const startTime = localDateTimeToIso(startValue);
  const endTime = localDateTimeToIso(endValue);
  if (new Date(endTime).getTime() <= new Date(startTime).getTime()) throw new RangeError('زمان پایان باید بعد از زمان شروع باشد.');
  return { startTime, endTime };
}
