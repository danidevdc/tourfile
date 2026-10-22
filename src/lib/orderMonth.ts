/**
 * Helpers for the month encoded in an order name.
 *
 * Order names are generated as `ODS_<day>_<MONTH>_<year>_<file>` (for example
 * `ODS_21_OCTUBRE_2026_CTFI110489`). The month in that name is the source of
 * truth for the timeline counters, not the Firestore `createdAt` date.
 */

const MONTHS_BY_NAME: Record<string, number> = {
  ENERO: 0,
  FEBRERO: 1,
  MARZO: 2,
  ABRIL: 3,
  MAYO: 4,
  JUNIO: 5,
  JULIO: 6,
  AGOSTO: 7,
  SEPTIEMBRE: 8,
  OCTUBRE: 9,
  NOVIEMBRE: 10,
  DICIEMBRE: 11,
};

/** Returns the Firestore-friendly month key (`YYYY-MM`) for a date. */
export function getMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Reads the month and year encoded in an order name such as
 * `ODS_21_OCTUBRE_2026_CTFI110489`.
 *
 * Returns `null` when the name does not contain a recognizable Spanish month
 * and a four-digit year.
 */
export function getOrderMonthKey(orderName?: string): string | null {
  if (!orderName) return null;

  const normalized = orderName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();

  // Prefer the exact ODS date part. This avoids false positives when a guide,
  // driver or file name contains another month (e.g. "G-MAYO").
  const odsMatch = normalized.match(/\bODS\s+(\d{1,2})\s+([A-Z]+)\s+(20\d{2})\b/);
  if (odsMatch && MONTHS_BY_NAME[odsMatch[2]] !== undefined) {
    return `${odsMatch[3]}-${String(MONTHS_BY_NAME[odsMatch[2]] + 1).padStart(2, '0')}`;
  }

  // Fallback for legacy names without the leading "ODS <day>": use the month
  // immediately before the year.
  const monthYearMatch = normalized.match(/\b([A-Z]+)\s+(20\d{2})\b/);
  if (monthYearMatch && MONTHS_BY_NAME[monthYearMatch[1]] !== undefined) {
    return `${monthYearMatch[2]}-${String(MONTHS_BY_NAME[monthYearMatch[1]] + 1).padStart(2, '0')}`;
  }

  const yearMatch = normalized.match(/\b(20\d{2})\b/);
  if (!yearMatch) return null;

  const monthName = Object.keys(MONTHS_BY_NAME).find((month) =>
    new RegExp(`\\b${month}\\b`).test(normalized),
  );
  if (!monthName) return null;

  return `${yearMatch[1]}-${String(MONTHS_BY_NAME[monthName] + 1).padStart(2, '0')}`;
}
