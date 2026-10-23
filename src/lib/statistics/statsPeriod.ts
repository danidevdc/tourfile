import type { StatsPeriod } from './types';

export const MAX_STATS_PERIOD_MONTHS = 24;

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const MONTH_KEY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isValidMonthKey(value: string): boolean {
  return MONTH_KEY_PATTERN.test(value);
}

function parseMonthKey(value: string): { year: number; month: number } | null {
  const match = value.match(MONTH_KEY_PATTERN);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1 };
}

export function addMonths(monthKey: string, delta: number): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;

  const date = new Date(parsed.year, parsed.month + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getMonthRange(startMonth: string, endMonth: string): string[] {
  if (!isValidMonthKey(startMonth) || !isValidMonthKey(endMonth)) return [];

  const first = startMonth <= endMonth ? startMonth : endMonth;
  const last = startMonth <= endMonth ? endMonth : startMonth;
  const months: string[] = [];
  let current = first;

  // The guard is intentionally higher than the UI limit. The UI validates the
  // limit so the domain stays reusable, but malformed input can never loop.
  for (let guard = 0; guard < 600 && current <= last; guard += 1) {
    months.push(current);
    current = addMonths(current, 1);
  }

  return months;
}

export function getDefaultPeriod(
  now: Date = new Date(),
  monthCount = 1,
): { startMonth: string; endMonth: string } {
  const safeCount = Math.max(1, Math.floor(monthCount));
  const endMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  return {
    startMonth: addMonths(endMonth, -(safeCount - 1)),
    endMonth,
  };
}

export function resolveStatsPeriod(startMonth: string, endMonth: string): StatsPeriod {
  const months = getMonthRange(startMonth, endMonth);
  if (months.length === 0) {
    return {
      startMonth,
      endMonth,
      months: [],
      lookbackMonth: null,
      loadMonths: [],
    };
  }

  const lookbackMonth = addMonths(months[0], -1);
  return {
    startMonth: months[0],
    endMonth: months[months.length - 1],
    months,
    lookbackMonth,
    loadMonths: [lookbackMonth, ...months],
  };
}

export function formatMonthLabel(
  monthKey: string,
  style: 'long' | 'short' = 'long',
): string {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) return monthKey;

  const monthName = MONTH_NAMES_ES[parsed.month];
  if (style === 'long') return `${monthName} ${parsed.year}`;
  return `${monthName.slice(0, 3)} ${String(parsed.year).slice(-2)}`;
}

export function formatPeriodRange(
  period: Pick<StatsPeriod, 'startMonth' | 'endMonth'>,
  style: 'long' | 'short' = 'long',
): string {
  if (period.startMonth === period.endMonth) {
    return formatMonthLabel(period.startMonth, style);
  }
  return `${formatMonthLabel(period.startMonth, style)} — ${formatMonthLabel(period.endMonth, style)}`;
}
