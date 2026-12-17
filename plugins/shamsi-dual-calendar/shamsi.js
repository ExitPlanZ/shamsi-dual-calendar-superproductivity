/**
 * Pure zero-dependency Gregorian <-> Shamsi (Jalali) calendar conversion
 * using native Intl.DateTimeFormat('fa-IR-u-ca-persian') and device-local
 * timezone helpers.
 */

const DAY_MS = 86400000;

// Unicode Bidirectional Isolate characters for plain-text contexts (header labels, tooltips)
export const BIDI_LRI = '\u2066'; // Left-to-Right Isolate
export const BIDI_RLI = '\u2067'; // Right-to-Left Isolate
export const BIDI_FSI = '\u2068'; // First Strong Isolate
export const BIDI_PDI = '\u2069'; // Pop Directional Isolate

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

// Cached Intl formatters (UTC avoids timezone/DST shifts on pure YYYY-MM-DD calendar dates)
const shamsiNumericFmt = new Intl.DateTimeFormat('en-US-u-ca-persian', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

const shamsiPersianFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'long',
});

const gregorianMonthFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
});

const gregorianShortMonthFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
});

const gregorianShortWeekdayFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
});

const leapYearCache = new Map();

/**
 * Convert ASCII digits to Persian digits (۰-۹).
 */
export function toPersianDigits(value) {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/**
 * Convert Persian (۰-۹) and Arabic-Indic (٠-٩) digits to ASCII digits (0-9).
 */
export function toLatinDigits(value) {
  return String(value)
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

/**
 * Zero-pad an integer to width digits.
 */
function pad2(n) {
  return String(n).padStart(2, '0');
}

function pad4(n) {
  return String(n).padStart(4, '0');
}

/**
 * Format numeric Gregorian year, month (1-12), day (1-31) as YYYY-MM-DD.
 */
export function formatIsoDate(year, month, day) {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Strictly parse and validate a Gregorian ISO date string (YYYY-MM-DD).
 * Returns { year, month, day } or null if invalid.
 */
export function parseIsoDate(isoStr) {
  if (typeof isoStr !== 'string') return null;
  const trimmed = toLatinDigits(isoStr).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Convert a Date instance or epoch ms timestamp to YYYY-MM-DD in the device's
 * local timezone (e.g. Asia/Tehran +03:30), respecting Super Productivity's
 * optional startOfNextDayDiffMs offset.
 */
export function toLocalIsoDate(dateOrMs = new Date(), startOfNextDayDiffMs = 0) {
  const rawMs = dateOrMs instanceof Date ? dateOrMs.getTime() : Number(dateOrMs);
  if (!Number.isFinite(rawMs)) {
    throw new RangeError(`Invalid timestamp: ${dateOrMs}`);
  }
  const offset = Number.isFinite(Number(startOfNextDayDiffMs))
    ? Number(startOfNextDayDiffMs)
    : 0;
  const shifted = new Date(rawMs - offset);
  return formatIsoDate(
    shifted.getFullYear(),
    shifted.getMonth() + 1,
    shifted.getDate()
  );
}

/**
 * Internal helper: extract raw Shamsi fields from a UTC-noon Date.
 */
function extractShamsiPartsFromUtcDate(utcDate) {
  const numParts = shamsiNumericFmt.formatToParts(utcDate);
  let jy = 0;
  let jm = 0;
  let jd = 0;
  for (const part of numParts) {
    if (part.type === 'year') jy = Number(part.value);
    else if (part.type === 'month') jm = Number(part.value);
    else if (part.type === 'day') jd = Number(part.value);
  }

  const faParts = shamsiPersianFmt.formatToParts(utcDate);
  let yearFa = '';
  let monthName = '';
  let dayFa = '';
  let weekdayFa = '';
  for (const part of faParts) {
    if (part.type === 'year') yearFa = part.value;
    else if (part.type === 'month') monthName = part.value;
    else if (part.type === 'day') dayFa = part.value;
    else if (part.type === 'weekday') weekdayFa = part.value;
  }

  return { jy, jm, jd, yearFa, monthName, dayFa, weekdayFa };
}

/**
 * Determine whether a Shamsi (Jalali) year is a leap year (سال کبیسه, 30 days in Esfand)
 * directly from the runtime's Intl Persian calendar engine.
 */
export function isShamsiLeapYear(jy) {
  const yearInt = Number(jy);
  if (!Number.isInteger(yearInt) || yearInt < 1 || yearInt > 3000) {
    return false;
  }
  if (leapYearCache.has(yearInt)) {
    return leapYearCache.get(yearInt);
  }

  // Esfand 29 of jy always falls around March 18-21 of Gregorian year (jy + 622).
  // Locate (jy, 12, 29), step forward 1 UTC day, and check if it is (jy, 12, 30).
  const approxEsfand29 = Date.UTC(yearInt + 622, 2, 19, 12, 0, 0);
  let esfand29Ms = approxEsfand29;
  for (let delta = -4; delta <= 4; delta++) {
    const candidate = approxEsfand29 + delta * DAY_MS;
    const p = extractShamsiPartsFromUtcDate(new Date(candidate));
    if (p.jy === yearInt && p.jm === 12 && p.jd === 29) {
      esfand29Ms = candidate;
      break;
    }
  }
  const nextDay = extractShamsiPartsFromUtcDate(new Date(esfand29Ms + DAY_MS));
  const isLeap = nextDay.jy === yearInt && nextDay.jm === 12 && nextDay.jd === 30;
  leapYearCache.set(yearInt, isLeap);
  return isLeap;
}

/**
 * Return the number of days in a Shamsi month (1-12) for year jy.
 */
export function getShamsiMonthLength(jy, jm) {
  if (jm >= 1 && jm <= 6) return 31;
  if (jm >= 7 && jm <= 11) return 30;
  if (jm === 12) return isShamsiLeapYear(jy) ? 30 : 29;
  return 0;
}

/**
 * Convert a Gregorian ISO date string (YYYY-MM-DD) to its exact Shamsi equivalent.
 */
export function gregorianToShamsi(isoStr) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) {
    throw new RangeError(`Invalid Gregorian ISO date: "${isoStr}"`);
  }
  const utcDate = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0)
  );
  const { jy, jm, jd, yearFa, monthName, dayFa, weekdayFa } =
    extractShamsiPartsFromUtcDate(utcDate);

  const formatted = `${dayFa} ${monthName} ${yearFa}`;
  const fullFormatted = `${weekdayFa}، ${formatted}`;
  const shamsiIso = formatIsoDate(jy, jm, jd);

  return {
    iso: formatIsoDate(parsed.year, parsed.month, parsed.day),
    jy,
    jm,
    jd,
    shamsiIso,
    yearFa,
    monthName,
    dayFa,
    weekdayFa,
    formatted,
    fullFormatted,
    isLeapYear: isShamsiLeapYear(jy),
  };
}

/**
 * Compute approximate Shamsi day-of-year (1-based) for convergence step calculation.
 */
function shamsiDayOfYear(jm, jd) {
  return (jm <= 6 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) + jd;
}

/**
 * Parse a Shamsi date string such as "1405-09-25", "1405/09/25", or "۱۴۰۵/۰۹/۲۵".
 * Returns { jy, jm, jd } or null.
 */
export function parseShamsiInput(input) {
  if (typeof input !== 'string') return null;
  const normalized = toLatinDigits(input).trim();
  const match = /^(\d{3,4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(normalized);
  if (!match) return null;
  return {
    jy: Number(match[1]),
    jm: Number(match[2]),
    jd: Number(match[3]),
  };
}

/**
 * Convert a Shamsi date (jy, jm, jd) to its exact Gregorian ISO date using
 * iterative refinement against Intl.DateTimeFormat('fa-IR-u-ca-persian').
 * Guarantees 100% round-trip parity and rejects invalid dates (e.g. non-leap Esfand 30).
 */
export function shamsiToGregorian(jy, jm, jd) {
  const y = Number(jy);
  const m = Number(jm);
  const d = Number(jd);

  if (!Number.isInteger(y) || y < 1 || y > 3000) {
    return { valid: false, error: 'Shamsi year must be between 1 and 3000.' };
  }
  if (!Number.isInteger(m) || m < 1 || m > 12) {
    return { valid: false, error: 'Shamsi month must be between 1 and 12.' };
  }
  const maxDay = getShamsiMonthLength(y, m);
  if (!Number.isInteger(d) || d < 1 || d > maxDay) {
    if (m === 12 && d === 30) {
      return {
        valid: false,
        error: `سال ${toPersianDigits(y)} کبیسه نیست (اسفند ۲۹ روز دارد).`,
      };
    }
    return {
      valid: false,
      error: `Day must be between 1 and ${maxDay} for Shamsi month ${m}.`,
    };
  }

  // Farvardin 1 of year y falls on March 20 or 21 of Gregorian year (y + 621).
  const targetDoy = shamsiDayOfYear(m, d);
  let candidateMs =
    Date.UTC(y + 621, 2, 20, 12, 0, 0) + (targetDoy - 1) * DAY_MS;

  for (let i = 0; i < 6; i++) {
    const dt = new Date(candidateMs);
    const cur = extractShamsiPartsFromUtcDate(dt);
    if (cur.jy === y && cur.jm === m && cur.jd === d) {
      const gYear = dt.getUTCFullYear();
      const gMonth = dt.getUTCMonth() + 1;
      const gDay = dt.getUTCDate();
      const iso = formatIsoDate(gYear, gMonth, gDay);
      return {
        valid: true,
        iso,
        year: gYear,
        month: gMonth,
        day: gDay,
        shamsi: gregorianToShamsi(iso),
      };
    }

    const curDoy = shamsiDayOfYear(cur.jm, cur.jd);
    let diffDays = (y - cur.jy) * 365 + (targetDoy - curDoy);
    if (diffDays === 0) {
      diffDays = y > cur.jy || (y === cur.jy && targetDoy > curDoy) ? 1 : -1;
    }
    candidateMs += diffDays * DAY_MS;
  }

  return { valid: false, error: 'Could not resolve Shamsi date.' };
}

/**
 * Format a BiDi-isolated dual-date string safe for plain-text surfaces
 * like the Super Productivity top header button.
 */
export function formatDualHeaderLabel(isoStr) {
  const s = gregorianToShamsi(isoStr);
  return `${BIDI_LRI}${s.iso}${BIDI_PDI} | ${BIDI_RLI}${s.formatted}${BIDI_PDI}`;
}

/**
 * Compute the overlapping Shamsi month(s) and year(s) for a Gregorian month (1-12).
 */
export function getShamsiSpanForGregorianMonth(gy, gm) {
  const daysInMonth = new Date(Date.UTC(gy, gm, 0)).getUTCDate();
  const start = gregorianToShamsi(formatIsoDate(gy, gm, 1));
  const end = gregorianToShamsi(formatIsoDate(gy, gm, daysInMonth));

  let label;
  if (start.jy === end.jy) {
    label =
      start.monthName === end.monthName
        ? `${start.monthName} ${start.yearFa}`
        : `${start.monthName} – ${end.monthName} ${start.yearFa}`;
  } else {
    label = `${start.monthName} ${start.yearFa} – ${end.monthName} ${end.yearFa}`;
  }

  const leapYears = [];
  if (start.isLeapYear) leapYears.push(start.jy);
  if (end.jy !== start.jy && end.isLeapYear) leapYears.push(end.jy);

  return {
    gregorianLabel: gregorianMonthFmt.format(
      new Date(Date.UTC(gy, gm - 1, 15, 12, 0, 0))
    ),
    label,
    start,
    end,
    leapYears,
    hasLeapYear: leapYears.length > 0,
  };
}

/**
 * Shift a Gregorian ISO date string (YYYY-MM-DD) by deltaDays (positive or negative).
 */
export function addDaysToIso(isoStr, deltaDays) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  const dt = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0) +
    deltaDays * DAY_MS
  );
  return formatIsoDate(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate()
  );
}

/**
 * Return the ISO-8601 week number (1-53) for a Gregorian ISO date string.
 */
export function getIsoWeekNumber(isoStr) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const dayNum = dt.getUTCDay() || 7; // Mon=1 .. Sun=7
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt - yearStart) / DAY_MS + 1) / 7);
}

/**
 * Return short English weekday (e.g. "Wed") for a Gregorian ISO date string.
 */
export function getGregorianShortWeekday(isoStr) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  return gregorianShortWeekdayFmt.format(
    new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0))
  );
}

/**
 * Format a single day header matching Super Productivity's Day view: "Wed, 16 Dec 2026".
 */
export function formatGregorianDayHeader(isoStr) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0));
  const wd = gregorianShortWeekdayFmt.format(dt);
  const mon = gregorianShortMonthFmt.format(dt);
  return `${wd}, ${parsed.day} ${mon} ${parsed.year}`;
}

/**
 * Format a compact Gregorian week range matching Super Productivity's Week view:
 * e.g. "Dec 16 – 22" or "Dec 28 – Jan 3".
 */
export function formatGregorianShortRange(startIso, endIso) {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e) throw new RangeError('Invalid range ISO dates');
  const sMon = gregorianShortMonthFmt.format(
    new Date(Date.UTC(s.year, s.month - 1, s.day, 12, 0, 0))
  );
  const eMon = gregorianShortMonthFmt.format(
    new Date(Date.UTC(e.year, e.month - 1, e.day, 12, 0, 0))
  );
  if (s.year === e.year && s.month === e.month) {
    return `${sMon} ${s.day} – ${e.day}`;
  }
  return `${sMon} ${s.day} – ${eMon} ${e.day}`;
}

/**
 * Format a Shamsi date range across two ISO dates (e.g. for Week view header):
 * e.g. "۲۵ آذر – ۱ دی ۱۴۰۵" or "۲۹ اسفند ۱۴۰۳ – ۵ فروردین ۱۴۰۴".
 */
export function getShamsiRangeLabel(startIso, endIso) {
  const s = gregorianToShamsi(startIso);
  const e = gregorianToShamsi(endIso);
  let label;
  if (s.jy === e.jy) {
    if (s.jm === e.jm) {
      label = `${s.dayFa} – ${e.dayFa} ${e.monthName} ${e.yearFa}`;
    } else {
      label = `${s.dayFa} ${s.monthName} – ${e.dayFa} ${e.monthName} ${e.yearFa}`;
    }
  } else {
    label = `${s.dayFa} ${s.monthName} ${s.yearFa} – ${e.dayFa} ${e.monthName} ${e.yearFa}`;
  }

  const leapYears = [];
  if (s.isLeapYear) leapYears.push(s.jy);
  if (e.jy !== s.jy && e.isLeapYear) leapYears.push(e.jy);

  return {
    label,
    start: s,
    end: e,
    leapYears,
    hasLeapYear: leapYears.length > 0,
  };
}

export const PERSIAN_WEEKDAYS_SAT_FIRST = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
];

/**
 * Return short English month name (e.g. "Dec") for a Gregorian ISO date string.
 */
export function getGregorianShortMonth(isoStr) {
  const parsed = parseIsoDate(isoStr);
  if (!parsed) throw new RangeError(`Invalid ISO date: "${isoStr}"`);
  return gregorianShortMonthFmt.format(
    new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0))
  );
}

/**
 * Compute the overlapping Gregorian month/year span for a Shamsi month (jy, jm).
 */
export function getGregorianSpanForShamsiMonth(jy, jm) {
  const daysInMonth = getShamsiMonthLength(jy, jm);
  const startRes = shamsiToGregorian(jy, jm, 1);
  const endRes = shamsiToGregorian(jy, jm, daysInMonth);
  if (!startRes.valid || !endRes.valid) {
    throw new RangeError(`Invalid Shamsi month: ${jy}-${jm}`);
  }

  const startMon = getGregorianShortMonth(startRes.iso);
  const endMon = getGregorianShortMonth(endRes.iso);
  let gregorianLabel;
  if (startRes.year === endRes.year && startRes.month === endRes.month) {
    gregorianLabel = `${startMon} ${startRes.year}`;
  } else if (startRes.year === endRes.year) {
    gregorianLabel = `${startMon} – ${endMon} ${endRes.year}`;
  } else {
    gregorianLabel = `${startMon} ${startRes.year} – ${endMon} ${endRes.year}`;
  }

  return {
    startIso: startRes.iso,
    endIso: endRes.iso,
    daysInMonth,
    shamsiLabel: `${startRes.shamsi.monthName} ${startRes.shamsi.yearFa}`,
    gregorianLabel,
    isLeapYear: startRes.shamsi.isLeapYear,
    jy,
    jm,
  };
}
