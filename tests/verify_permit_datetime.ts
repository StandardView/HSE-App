import assert from 'node:assert/strict';
import { gregorianToJalali, jalaliToGregorian } from '../src/utils/jalali.ts';
import { localDateTimeToIso, toLocalDateTimeInput, validatePermitDateRange } from '../src/utils/permitDateTime.ts';

const originalTz = process.env.TZ;
try {
  for (const timezone of ['Asia/Tehran', 'Europe/Berlin', 'UTC']) {
    process.env.TZ = timezone;
    const source = new Date(2026, 11, 15, 9, 45, 0, 0);
    const localValue = toLocalDateTimeInput(source);
    assert.equal(localValue, '2026-12-15T09:45', `Local display must not shift in ${timezone}`);
    const restored = new Date(localDateTimeToIso(localValue));
    assert.equal(restored.getTime(), source.getTime(), `UTC persistence roundtrip failed in ${timezone}`);
  }

  process.env.TZ = 'Europe/Berlin';
  assert.throws(() => localDateTimeToIso('2026-03-29T02:30'), /معتبر نیست/, 'DST gap must be rejected');
  assert.deepEqual(validatePermitDateRange('2026-12-15T09:00', '2026-12-15T10:00'), {
    startTime: localDateTimeToIso('2026-12-15T09:00'),
    endTime: localDateTimeToIso('2026-12-15T10:00'),
  });
  assert.throws(() => validatePermitDateRange('2026-12-15T10:00', '2026-12-15T10:00'), /بعد از زمان شروع/);
  assert.throws(() => validatePermitDateRange('2026-12-15T11:00', '2026-12-15T10:00'), /بعد از زمان شروع/);
  assert.throws(() => localDateTimeToIso(''), /کامل وارد کنید/);

  for (const jalaliDate of [[1405, 1, 1], [1405, 6, 31], [1405, 12, 29], [1404, 12, 30]] as const) {
    const gregorian = jalaliToGregorian(...jalaliDate);
    assert.deepEqual(gregorianToJalali(...gregorian), [...jalaliDate]);
  }
  assert.throws(() => jalaliToGregorian(1405, 12, 30), /وجود ندارد/);
  console.log('PERMIT DATE/TIME TESTS PASSED');
} finally {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
}
