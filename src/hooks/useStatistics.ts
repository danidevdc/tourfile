"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getServiceOrdersByMonth, type StoredServiceOrder } from '@/lib/serviceOrderStorage';
import {
  buildStatsDataset,
  buildStatsSnapshot,
} from '@/lib/statistics/statsAggregator';
import {
  buildFilterOptions,
  createEmptyFilters,
  getSelectedLabels,
} from '@/lib/statistics/statsFilters';
import {
  getDefaultPeriod,
  getMonthRange,
  resolveStatsPeriod,
} from '@/lib/statistics/statsPeriod';
import { loadStatisticsOrders } from '@/lib/statistics/statsService';
import type { StatsFilters, StatsPeriod } from '@/lib/statistics/types';

const MONTH_FILTER_OPTIONS = 12;

function getInitialPeriod(): StatsPeriod {
  const range = getDefaultPeriod(new Date(), 1);
  return resolveStatsPeriod(range.startMonth, range.endMonth);
}

/**
 * The "Meses" filter always offers the latest months, even when the current
 * period only loaded one of them, so the user can jump to any recent month.
 */
function getRecentMonths(): string[] {
  const now = new Date();
  const end = getDefaultPeriod(now, 1).endMonth;
  const start = getDefaultPeriod(now, MONTH_FILTER_OPTIONS).startMonth;
  return getMonthRange(start, end).reverse();
}

function isSameFilters(a: StatsFilters, b: StatsFilters): boolean {
  return a.guides === b.guides
    && a.drivers === b.drivers
    && a.months === b.months;
}

export function useStatistics() {
  const [period, setPeriod] = useState<StatsPeriod>(getInitialPeriod);
  const [orders, setOrders] = useState<StoredServiceOrder[]>([]);
  const [filters, setFilters] = useState<StatsFilters>(createEmptyFilters);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async (nextPeriod: StatsPeriod, clearPrevious: boolean) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setIsLoading(true);
    setError(null);
    if (clearPrevious) setOrders([]);

    try {
      const nextOrders = await loadStatisticsOrders(nextPeriod, getServiceOrdersByMonth);
      if (requestId !== requestIdRef.current) return;
      setOrders(nextOrders);
      setLoadedAt(new Date());
    } catch (cause) {
      if (requestId !== requestIdRef.current) return;
      setError(
        cause instanceof Error
          ? cause.message
          : 'No se pudieron cargar las estadísticas.',
      );
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period, false);
    // The initial period is the only period that should trigger the first
    // load. Later changes go through applyPeriod/refresh explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  const applyPeriod = useCallback((nextPeriod: StatsPeriod) => {
    setPeriod(nextPeriod);
    setFilters(createEmptyFilters());
    void load(nextPeriod, true);
  }, [load]);

  const refresh = useCallback(() => {
    void load(period, false);
  }, [load, period]);

  /**
   * Selecting months in the filter keeps the data honest: months that were not
   * loaded yet trigger a scoped read for that range instead of showing zeros.
   * When the selection matches the whole period it is not stored as a filter,
   * so the period card stays the single source of truth.
   */
  const applyMonthFilter = useCallback((months: string[]) => {
    if (months.length === 0) {
      setFilters((previous) => ({ ...previous, months: [] }));
      return;
    }

    const sorted = [...months].sort();
    const start = sorted[0];
    const end = sorted[sorted.length - 1];

    if (start === period.startMonth && end === period.endMonth) {
      const coversPeriod = months.length === period.months.length;
      setFilters((previous) => ({ ...previous, months: coversPeriod ? [] : months }));
      return;
    }

    const nextPeriod = resolveStatsPeriod(start, end);
    const coversPeriod = months.length === nextPeriod.months.length;
    setPeriod(nextPeriod);
    setFilters({ ...createEmptyFilters(), months: coversPeriod ? [] : months });
    void load(nextPeriod, true);
  }, [period.startMonth, period.endMonth, period.months.length, load]);

  const dataset = useMemo(
    () => buildStatsDataset(orders, period.months),
    [orders, period.months],
  );
  const recentMonths = useMemo(getRecentMonths, []);
  const options = useMemo(
    () => buildFilterOptions(dataset.events, recentMonths),
    [dataset.events, recentMonths],
  );
  const snapshot = useMemo(
    () => buildStatsSnapshot(dataset, period.months, filters, options),
    [dataset, period.months, filters, options],
  );

  useEffect(() => {
    setFilters((previous) => {
      const prune = (selected: string[], available: { value: string }[]) => {
        const allowed = new Set(available.map((option) => option.value));
        const next = selected.filter((value) => allowed.has(value));
        return next.length === selected.length ? selected : next;
      };

      const next: StatsFilters = {
        guides: prune(previous.guides, options.guides),
        drivers: prune(previous.drivers, options.drivers),
        months: prune(previous.months, options.months),
      };
      return isSameFilters(previous, next) ? previous : next;
    });
  }, [options]);

  const selectedLabels = useMemo(
    () => getSelectedLabels(filters, options),
    [filters, options],
  );

  return {
    period,
    applyPeriod,
    applyMonthFilter,
    refresh,
    isLoading,
    error,
    loadedAt,
    filters,
    setFilters,
    options,
    snapshot,
    selectedLabels,
    totalLoadedOrders: orders.length,
  };
}
