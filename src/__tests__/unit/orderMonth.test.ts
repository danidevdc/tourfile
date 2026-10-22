import { describe, expect, it } from 'vitest';
import { getMonthKey, getOrderMonthKey } from '@/lib/orderMonth';

describe('orderMonth', () => {
  it('builds a YYYY-MM key from a date', () => {
    expect(getMonthKey(new Date(2026, 0, 15))).toBe('2026-01');
    expect(getMonthKey(new Date(2026, 9, 21))).toBe('2026-10');
    expect(getMonthKey(new Date(2026, 11, 31))).toBe('2026-12');
  });

  it('reads the month from underscore, space and accented names', () => {
    expect(getOrderMonthKey('ODS_21_OCTUBRE_2026_FILE-001')).toBe('2026-10');
    expect(getOrderMonthKey('ODS 03 ENERO 2027 CTFI110489')).toBe('2027-01');
    expect(getOrderMonthKey('ODS_15_SEPTIEMBRE_2025_PROG01')).toBe('2025-09');
    expect(getOrderMonthKey('ODS_15_DICIEMBRE_2026_CTFI110489 — G-JOSÉ')).toBe('2026-12');
  });

  it('prefers the ODS date over month names in the responsible or file', () => {
    expect(getOrderMonthKey('ODS_21_OCTUBRE_2026_FILE — G-MAYO')).toBe('2026-10');
    expect(getOrderMonthKey('ODS 21 OCTUBRE 2026 FILE — CHOFER ENERO')).toBe('2026-10');
    expect(getOrderMonthKey('ODS_21_OCTUBRE_2026_FILE-MAYO-2025')).toBe('2026-10');
  });

  it('returns null when the name has no recognizable month or year', () => {
    expect(getOrderMonthKey('ODS_CTFI110489')).toBeNull();
    expect(getOrderMonthKey('ODS_21_2026_CTFI110489')).toBeNull();
    expect(getOrderMonthKey('')).toBeNull();
    expect(getOrderMonthKey(undefined)).toBeNull();
  });
});
