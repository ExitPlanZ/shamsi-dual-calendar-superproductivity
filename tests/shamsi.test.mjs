import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BIDI_LRI,
  BIDI_PDI,
  BIDI_RLI,
  addDaysToIso,
  formatDualHeaderLabel,
  formatGregorianDayHeader,
  formatGregorianShortRange,
  formatIsoDate,
  getGregorianShortMonth,
  getGregorianShortWeekday,
  getGregorianSpanForShamsiMonth,
  getIsoWeekNumber,
  getShamsiMonthLength,
  getShamsiRangeLabel,
  getShamsiSpanForGregorianMonth,
  gregorianToShamsi,
  isShamsiLeapYear,
  parseIsoDate,
  parseShamsiInput,
  shamsiToGregorian,
  toLocalIsoDate,
} from '../plugins/shamsi-dual-calendar/shamsi.js';

test('Nowruz boundaries (2025 and 2026)', () => {
  const esfand30_1403 = gregorianToShamsi('2025-03-20');
  assert.equal(esfand30_1403.shamsiIso, '1403-12-30');
  assert.equal(esfand30_1403.formatted, '۳۰ اسفند ۱۴۰۳');
  assert.equal(esfand30_1403.isLeapYear, true);

  const nowruz1404 = gregorianToShamsi('2025-03-21');
  assert.equal(nowruz1404.shamsiIso, '1404-01-01');
  assert.equal(nowruz1404.formatted, '۱ فروردین ۱۴۰۴');
  assert.equal(nowruz1404.isLeapYear, false);

  const esfand29_1404 = gregorianToShamsi('2026-03-20');
  assert.equal(esfand29_1404.shamsiIso, '1404-12-29');
  assert.equal(esfand29_1404.formatted, '۲۹ اسفند ۱۴۰۴');
  assert.equal(esfand29_1404.isLeapYear, false);

  const nowruz1405 = gregorianToShamsi('2026-03-21');
  assert.equal(nowruz1405.shamsiIso, '1405-01-01');
  assert.equal(nowruz1405.formatted, '۱ فروردین ۱۴۰۵');
  assert.equal(nowruz1405.isLeapYear, false);
});

test('Shamsi leap years (سال کبیسه) detection and Esfand length', () => {
  // Known leap years (including 5-year leap cycle 1403 -> 1408)
  assert.equal(isShamsiLeapYear(1399), true);
  assert.equal(isShamsiLeapYear(1403), true);
  assert.equal(isShamsiLeapYear(1408), true);

  // Known non-leap years
  assert.equal(isShamsiLeapYear(1402), false);
  assert.equal(isShamsiLeapYear(1404), false);
  assert.equal(isShamsiLeapYear(1405), false);
  assert.equal(isShamsiLeapYear(1407), false);

  assert.equal(getShamsiMonthLength(1403, 12), 30);
  assert.equal(getShamsiMonthLength(1404, 12), 29);
  assert.equal(getShamsiMonthLength(1408, 12), 30);
  assert.equal(getShamsiMonthLength(1405, 1), 31);
  assert.equal(getShamsiMonthLength(1405, 7), 30);

  // Valid Esfand 30 in leap years
  assert.equal(shamsiToGregorian(1403, 12, 30).iso, '2025-03-20');
  assert.equal(shamsiToGregorian(1408, 12, 30).iso, '2030-03-20');

  // Invalid Esfand 30 in non-leap year 1404
  const invalidLeap = shamsiToGregorian(1404, 12, 30);
  assert.equal(invalidLeap.valid, false);
  assert.match(invalidLeap.error, /کبیسه/);
});

test('Standard mid-year dates and reference date 2026-12-16', () => {
  const ref = gregorianToShamsi('2026-12-16');
  assert.equal(ref.shamsiIso, '1405-09-25');
  assert.equal(ref.formatted, '۲۵ آذر ۱۴۰۵');

  const summer = gregorianToShamsi('2024-07-15');
  assert.equal(summer.shamsiIso, '1403-04-25');
  assert.equal(summer.formatted, '۲۵ تیر ۱۴۰۳');
  assert.equal(summer.isLeapYear, true);
});

test('Reverse conversion, Persian digit input, and full-year round-trip parity', () => {
  const parsedFa = parseShamsiInput('۱۴۰۵/۰۹/۲۵');
  assert.deepEqual(parsedFa, { jy: 1405, jm: 9, jd: 25 });
  const conv = shamsiToGregorian(parsedFa.jy, parsedFa.jm, parsedFa.jd);
  assert.equal(conv.valid, true);
  assert.equal(conv.iso, '2026-12-16');

  // Round-trip every single day across 2025 and 2026 (covers leap Esfand 30 & non-leap Esfand 29)
  let ms = Date.UTC(2025, 0, 1, 12, 0, 0);
  const endMs = Date.UTC(2026, 11, 31, 12, 0, 0);
  while (ms <= endMs) {
    const dt = new Date(ms);
    const iso = formatIsoDate(
      dt.getUTCFullYear(),
      dt.getUTCMonth() + 1,
      dt.getUTCDate()
    );
    const s = gregorianToShamsi(iso);
    const back = shamsiToGregorian(s.jy, s.jm, s.jd);
    assert.equal(back.valid, true, `Failed round-trip for ${iso}`);
    assert.equal(back.iso, iso, `Round-trip mismatch for ${iso}`);
    ms += 86400000;
  }
});

test('Strict ISO date validation rejects impossible dates', () => {
  assert.equal(parseIsoDate('2025-02-29'), null);
  assert.equal(parseIsoDate('2024-02-29')?.day, 29);
  assert.equal(parseIsoDate('2026-13-01'), null);
  assert.throws(() => gregorianToShamsi('2025-02-29'));
});

test('BiDi isolation in dual header label', () => {
  const label = formatDualHeaderLabel('2026-12-16');
  assert.equal(label, `${BIDI_LRI}2026-12-16${BIDI_PDI} | ${BIDI_RLI}۲۵ آذر ۱۴۰۵${BIDI_PDI}`);
});

test('Gregorian month overlapping Shamsi span and leap year flag', () => {
  const march2025 = getShamsiSpanForGregorianMonth(2025, 3);
  assert.equal(march2025.label, 'اسفند ۱۴۰۳ – فروردین ۱۴۰۴');
  assert.equal(march2025.hasLeapYear, true);
  assert.deepEqual(march2025.leapYears, [1403]);

  const dec2026 = getShamsiSpanForGregorianMonth(2026, 12);
  assert.equal(dec2026.label, 'آذر – دی ۱۴۰۵');
  assert.equal(dec2026.hasLeapYear, false);
});

test('Device local timezone (Asia/Tehran +03:30) and startOfNextDayDiffMs handling', () => {
  // This assertion runs when TZ=Asia/Tehran (verified explicitly in npm run test:tehran)
  const resolvedTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (resolvedTz === 'Asia/Tehran') {
    // 2026-12-15 21:00:00 UTC === 2026-12-16 00:30:00 Asia/Tehran (+03:30)
    const tehranAfterMidnight = Date.UTC(2026, 11, 15, 21, 0, 0);
    assert.equal(toLocalIsoDate(tehranAfterMidnight, 0), '2026-12-16');

    // With Super Productivity "start of next day" = 04:00 (4h offset):
    // 01:30 Tehran time (22:00 UTC prev day) still belongs to logical day 2026-12-15
    const fourHoursMs = 4 * 60 * 60 * 1000;
    const tehran0130 = Date.UTC(2026, 11, 15, 22, 0, 0);
    assert.equal(toLocalIsoDate(tehran0130, fourHoursMs), '2026-12-15');

    // 04:30 Tehran time (01:00 UTC) rolls over to logical day 2026-12-16
    const tehran0430 = Date.UTC(2026, 11, 16, 1, 0, 0);
    assert.equal(toLocalIsoDate(tehran0430, fourHoursMs), '2026-12-16');
  } else {
    // Even in other timezones, verify toLocalIsoDate returns a valid ISO date
    const iso = toLocalIsoDate(Date.now(), 0);
    assert.ok(parseIsoDate(iso));
  }
});

test('Week number, day/range headers, and Shamsi range labels', () => {
  assert.equal(addDaysToIso('2026-12-16', 6), '2026-12-22');
  assert.equal(getIsoWeekNumber('2026-12-16'), 51);
  assert.equal(getGregorianShortWeekday('2026-12-16'), 'Wed');
  assert.equal(formatGregorianDayHeader('2026-12-16'), 'Wed, 16 Dec 2026');
  assert.equal(formatGregorianShortRange('2026-12-16', '2026-12-22'), 'Dec 16 – 22');
  assert.equal(formatGregorianShortRange('2026-12-28', '2027-01-03'), 'Dec 28 – Jan 3');

  const decWeek = getShamsiRangeLabel('2026-12-16', '2026-12-22');
  assert.equal(decWeek.label, '۲۵ آذر – ۱ دی ۱۴۰۵');
  assert.equal(decWeek.hasLeapYear, false);

  const nowruzLeapWeek = getShamsiRangeLabel('2025-03-19', '2025-03-25');
  assert.equal(nowruzLeapWeek.label, '۲۹ اسفند ۱۴۰۳ – ۵ فروردین ۱۴۰۴');
  assert.equal(nowruzLeapWeek.hasLeapYear, true);
  assert.deepEqual(nowruzLeapWeek.leapYears, [1403]);
});

test('Shamsi-primary month span and Gregorian short month', () => {
  assert.equal(getGregorianShortMonth('2026-12-16'), 'Dec');

  const esfandLeap = getGregorianSpanForShamsiMonth(1403, 12);
  assert.equal(esfandLeap.daysInMonth, 30);
  assert.equal(esfandLeap.startIso, '2025-02-19');
  assert.equal(esfandLeap.endIso, '2025-03-20');
  assert.equal(esfandLeap.isLeapYear, true);
  assert.equal(esfandLeap.gregorianLabel, 'Feb – Mar 2025');

  const esfandRegular = getGregorianSpanForShamsiMonth(1404, 12);
  assert.equal(esfandRegular.daysInMonth, 29);
  assert.equal(esfandRegular.isLeapYear, false);

  const dey1405 = getGregorianSpanForShamsiMonth(1405, 10);
  assert.equal(dey1405.daysInMonth, 30);
  assert.equal(dey1405.gregorianLabel, 'Dec 2026 – Jan 2027');
});
