import { describe, expect, it } from 'vitest';
import {
  addMonths,
  formatMonthLabel,
  getDefaultPeriod,
  getMonthRange,
  isValidMonthKey,
  resolveStatsPeriod,
} from '@/lib/statistics/statsPeriod';

describe('statsPeriod', () => {
  it('defaults to the current month only', () => {
    expect(getDefaultPeriod(new Date(2026, 9, 23))).toEqual({
      startMonth: '2026-10',
      endMonth: '2026-10',
    });
  });

  it('builds the last six months ending on the current month', () => {
    const range = getDefaultPeriod(new Date(2026, 9, 23), 6);

    expect(range).toEqual({ startMonth: '2026-05', endMonth: '2026-10' });
    expect(getMonthRange(range.startMonth, range.endMonth)).toEqual([
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
  });

  it('adds a lookback month to the months that must be loaded', () => {
    const period = resolveStatsPeriod('2026-05', '2026-10');

    expect(period.months).toHaveLength(6);
    expect(period.lookbackMonth).toBe('2026-04');
    expect(period.loadMonths).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
  });

  it('handles a range that crosses a year boundary', () => {
    expect(resolveStatsPeriod('2025-12', '2026-02')).toMatchObject({
      months: ['2025-12', '2026-01', '2026-02'],
      lookbackMonth: '2025-11',
    });
  });

  it('normalizes a reversed range', () => {
    expect(getMonthRange('2026-10', '2026-05')).toEqual([
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
  });

  it('returns an empty period for invalid months', () => {
    expect(resolveStatsPeriod('2026-13', '2026-10')).toMatchObject({
      months: [],
      loadMonths: [],
      lookbackMonth: null,
    });
  });

  it('validates and formats month keys', () => {
    expect(isValidMonthKey('2026-01')).toBe(true);
    expect(isValidMonthKey('2026-13')).toBe(false);
    expect(isValidMonthKey('mayo')).toBe(false);
    expect(formatMonthLabel('2026-05')).toBe('Mayo 2026');
    expect(formatMonthLabel('2026-05', 'short')).toBe('May 26');
    expect(formatMonthLabel('2026-09', 'short')).toBe('Sep 26');
  });

  it('moves across year boundaries', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-05', 0)).toBe('2026-05');
  });
});
