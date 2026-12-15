import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from 'lucide-react';
import { formatJalaliDate, gregorianToJalali, jalaliToGregorian, toPersianDigits } from '../../utils/jalali';
import { UI_BTN_PRIMARY, UI_BTN_SECONDARY, UI_INPUT_CLASS } from './styles';
import { toLocalDateTimeInput } from '../../utils/permitDateTime';

interface JalaliDateTimePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

const MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
  'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند',
];
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

const parseLocalValue = (value: string): Date => {
  if (!value) return new Date();
  const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2})$/.exec(value);
  if (!match) return new Date();
  const [, y, m, d, h, min] = match;
  return new Date(Number(y), Number(m) - 1, Number(d), Number(h), Number(min));
};

export const JalaliDateTimePicker: React.FC<JalaliDateTimePickerProps> = ({ label, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => parseLocalValue(value));
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const [year, month] = gregorianToJalali(parseLocalValue(value).getFullYear(), parseLocalValue(value).getMonth() + 1, parseLocalValue(value).getDate());
    return { year, month };
  });

  const days = useMemo(() => {
    const [gy, gm, gd] = jalaliToGregorian(visibleMonth.year, visibleMonth.month, 1);
    const first = new Date(gy, gm - 1, gd);
    const leading = (first.getDay() + 1) % 7; // Saturday is the first day of the Persian week.
    const [nextYear, nextMonth, nextDay] = visibleMonth.month === 12
      ? jalaliToGregorian(visibleMonth.year + 1, 1, 1)
      : jalaliToGregorian(visibleMonth.year, visibleMonth.month + 1, 1);
    const nextMonthStart = new Date(nextYear, nextMonth - 1, nextDay);
    const monthLength = Math.round((nextMonthStart.getTime() - first.getTime()) / 86400000);
    return Array.from({ length: 42 }, (_, index) => {
      const day = index - leading + 1;
      if (day < 1 || day > monthLength) return { date: null, day: null, index };
      const [year, month, dayOfMonth] = jalaliToGregorian(visibleMonth.year, visibleMonth.month, day);
      return { date: new Date(year, month - 1, dayOfMonth), day, index };
    });
  }, [visibleMonth]);

  const openPicker = () => {
    const next = parseLocalValue(value);
    setDraft(next);
    const [year, month] = gregorianToJalali(next.getFullYear(), next.getMonth() + 1, next.getDate());
    setVisibleMonth({ year, month });
    setOpen(true);
  };

  const changeMonth = (delta: number) => {
    const total = visibleMonth.year * 12 + visibleMonth.month - 1 + delta;
    setVisibleMonth({ year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 + 1 });
  };

  const chooseDay = (date: Date) => {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate(), draft.getHours(), draft.getMinutes());
    setDraft(next);
  };

  const selected = toLocalDateTimeInput(draft).slice(0, 10);

  return (
    <div className="relative min-w-0">
      <label className="block text-xs font-medium text-[#172033] dark:text-slate-300 mb-1.5">{label}</label>
      <button type="button" onClick={openPicker} className={`${UI_INPUT_CLASS} flex items-center justify-between gap-2 text-right`} aria-haspopup="dialog" aria-expanded={open}>
        <span className={value ? 'text-[#172033] dark:text-slate-100' : 'text-slate-400'}>
          {value ? formatJalaliDate(parseLocalValue(value), true) : 'انتخاب تاریخ و ساعت'}
        </span>
        <CalendarDays className="w-4 h-4 shrink-0 text-slate-500" />
      </button>
      {open && (
        <div role="dialog" aria-label={`انتخاب ${label}`} className="absolute z-50 top-full mt-2 right-0 w-[min(19rem,calc(100vw-3rem))] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl">
          <div className="flex items-center justify-between mb-3">
            <button type="button" onClick={() => changeMonth(-1)} aria-label="ماه قبل" className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><ChevronRight className="w-4 h-4" /></button>
            <strong className="text-sm">{MONTHS[visibleMonth.month - 1]} {toPersianDigits(visibleMonth.year)}</strong>
            <button type="button" onClick={() => changeMonth(1)} aria-label="ماه بعد" className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><ChevronLeft className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {WEEKDAYS.map((day) => <span key={day} className="text-[10px] text-slate-500 py-1">{day.slice(0, 1)}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map(({ date, day, index }) => {
              if (!date || day === null) return <span key={index} className="h-8" />;
              const isSelected = toLocalDateTimeInput(date).slice(0, 10) === selected;
              return <button key={index} type="button" onClick={() => chooseDay(date)} className={`h-8 rounded-md text-xs ${isSelected ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'}`}>{toPersianDigits(day)}</button>;
            })}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700">
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mb-1.5"><Clock3 className="w-3.5 h-3.5" /> ساعت</label>
            <input type="time" value={`${String(draft.getHours()).padStart(2, '0')}:${String(draft.getMinutes()).padStart(2, '0')}`} onChange={(event) => {
              const [hours, minutes] = event.target.value.split(':').map(Number);
              if (Number.isFinite(hours) && Number.isFinite(minutes)) {
                const next = new Date(draft);
                next.setHours(hours, minutes, 0, 0);
                setDraft(next);
              }
            }} className={`${UI_INPUT_CLASS} text-left`} dir="ltr" />
          </div>
          <div className="flex justify-end gap-2 mt-3">
            <button type="button" onClick={() => setOpen(false)} className={UI_BTN_SECONDARY}>انصراف</button>
            <button type="button" onClick={() => { onChange(toLocalDateTimeInput(draft)); setOpen(false); }} className={UI_BTN_PRIMARY}>تأیید</button>
          </div>
        </div>
      )}
    </div>
  );
};
