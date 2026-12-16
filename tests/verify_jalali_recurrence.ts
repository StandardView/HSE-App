import assert from 'node:assert/strict';
import { addJalaliMonths, addJalaliYears, getJalaliMonthDays, gregorianToJalali, jalaliToGregorian } from '../src/utils/jalali';

function dateOf(jy: number, jm: number, jd: number, hour = 14, minute = 35): Date {
  const [gy, gm, gd] = jalaliToGregorian(jy, jm, jd);
  return new Date(gy, gm - 1, gd, hour, minute, 12, 345);
}
function jalaliParts(date: Date): number[] {
  return gregorianToJalali(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

assert.deepEqual(jalaliParts(addJalaliMonths(dateOf(1402, 6, 31), 1)), [1402, 7, 30]);
assert.equal(getJalaliMonthDays(1399, 12), 30);
assert.equal(getJalaliMonthDays(1400, 12), 29);
assert.deepEqual(jalaliParts(addJalaliMonths(dateOf(1402, 1, 31), 3)), [1402, 4, 31]);
assert.deepEqual(jalaliParts(addJalaliYears(dateOf(1399, 12, 30), 1)), [1400, 12, 29]);
const timePreserved = addJalaliMonths(dateOf(1402, 6, 31), 1);
assert.deepEqual([timePreserved.getHours(), timePreserved.getMinutes(), timePreserved.getSeconds(), timePreserved.getMilliseconds()], [14, 35, 12, 345]);
console.log('Jalali recurrence and month-end clamping verification passed.');
