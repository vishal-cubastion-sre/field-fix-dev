/*
 * oracleDate.js — parse the FFP 1.0 Oracle CSV date / timestamp format.
 *
 * The dumps export dates as either:
 *   "06-APR-18"
 *   "06-APR-18 12.00.00.000000000 AM"
 *   "06-APR-18 11.59.57.840000000 PM"
 *
 * Months are 3-letter English abbreviations, years are 2-digit with a
 * 1970-2069 windowing convention (matching Oracle's default
 * `NLS_DATE_FORMAT`). Time-of-day uses '.' as the seconds separator and
 * up to 9 fractional digits.
 *
 * Returns:
 *   - a JS Date (UTC) for timestamps
 *   - an ISO yyyy-mm-dd string for date-only inputs (so the value can be
 *     bound directly to a DATE column without timezone surprises)
 *   - null for empty / null / "NULL" / unrecognisable values
 */

const MONTHS = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

function isEmpty(v) {
  if (v === undefined || v === null) return true;
  const s = String(v).trim();
  return s === '' || s.toUpperCase() === 'NULL';
}

function expandTwoDigitYear(yy) {
  // Oracle's default is 1950-2049, but the FFP 1.0 dump spans 2017+ so
  // we use the more permissive 1970-2069 window which still keeps all
  // observed values correct.
  const n = Number(yy);
  if (!Number.isFinite(n)) return NaN;
  return n >= 70 ? 1900 + n : 2000 + n;
}

const DATE_ONLY_RE = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/;
const DATE_TIME_RE = /^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})\s+(\d{1,2})\.(\d{1,2})\.(\d{1,2})(?:\.(\d+))?\s*(AM|PM)?$/i;

export function parseOracleDate(value) {
  if (isEmpty(value)) return null;
  const s = String(value).trim();
  const m = DATE_ONLY_RE.exec(s);
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS[m[2].toUpperCase()];
  const year = m[3].length === 2 ? expandTwoDigitYear(m[3]) : Number(m[3]);
  if (!Number.isFinite(day) || month === undefined || !Number.isFinite(year)) {
    return null;
  }
  // Return as ISO yyyy-mm-dd (PG DATE-safe, no timezone juggling).
  return `${year.toString().padStart(4, '0')}-${(month + 1).toString().padStart(2, '0')}-${day
    .toString()
    .padStart(2, '0')}`;
}

export function parseOracleTimestamp(value) {
  if (isEmpty(value)) return null;
  const s = String(value).trim();
  const dt = DATE_TIME_RE.exec(s);
  if (dt) {
    const day = Number(dt[1]);
    const month = MONTHS[dt[2].toUpperCase()];
    const year = dt[3].length === 2 ? expandTwoDigitYear(dt[3]) : Number(dt[3]);
    let hour = Number(dt[4]);
    const minute = Number(dt[5]);
    const second = Number(dt[6]);
    const fractional = dt[7] ? Number(`0.${dt[7]}`) : 0;
    const meridiem = (dt[8] || '').toUpperCase();
    if (
      ![day, month, year, hour, minute, second].every((v) =>
        v === month ? true : Number.isFinite(v)
      ) ||
      month === undefined
    ) {
      return null;
    }
    if (meridiem === 'AM') {
      if (hour === 12) hour = 0;
    } else if (meridiem === 'PM') {
      if (hour !== 12) hour += 12;
    }
    const ms = Math.round(fractional * 1000);
    return new Date(Date.UTC(year, month, day, hour, minute, second, ms));
  }
  // Fallback: bare date → midnight UTC.
  const isoDate = parseOracleDate(value);
  if (isoDate) return new Date(`${isoDate}T00:00:00.000Z`);
  return null;
}

export function isOracleNullish(value) {
  return isEmpty(value);
}

export default {
  parseOracleDate,
  parseOracleTimestamp,
  isOracleNullish,
};
