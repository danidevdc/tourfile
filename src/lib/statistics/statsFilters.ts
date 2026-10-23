import { formatMonthLabel } from './statsPeriod';
import type {
  FilterOption,
  FilterOptions,
  ServiceEvent,
  StatsFilters,
} from './types';

type Dimension = 'guide' | 'driver';

interface Accumulator {
  labels: Map<string, number>;
  count: number;
  files: Set<string>;
}

const DIMENSION_FIELDS: Record<Dimension, { key: keyof ServiceEvent; label: keyof ServiceEvent }> = {
  guide: { key: 'guideKey', label: 'guide' },
  driver: { key: 'driverKey', label: 'driver' },
};

export function createEmptyFilters(): StatsFilters {
  return { guides: [], drivers: [], months: [] };
}

function pickLabel(labels: Map<string, number>): string {
  return [...labels.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      if (b[0].length !== a[0].length) return b[0].length - a[0].length;
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    })[0]?.[0] ?? '';
}

function optionList(accumulators: Map<string, Accumulator>): FilterOption[] {
  return [...accumulators.entries()]
    .map(([value, accumulator]) => ({
      value,
      label: pickLabel(accumulator.labels),
      count: accumulator.count,
      fileCount: accumulator.files.size,
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });
}

function buildMonthOptions(events: ServiceEvent[], months: string[]): FilterOption[] {
  return months.map((month) => {
    const monthEvents = events.filter((event) => event.monthKey === month);
    return {
      value: month,
      label: formatMonthLabel(month),
      count: monthEvents.length,
      fileCount: new Set(monthEvents.map((event) => event.orderId)).size,
    };
  });
}

export function buildFilterOptions(
  events: ServiceEvent[],
  months: string[] = [],
): FilterOptions {
  const accumulators: Record<Dimension, Map<string, Accumulator>> = {
    guide: new Map(),
    driver: new Map(),
  };

  for (const event of events) {
    (Object.keys(DIMENSION_FIELDS) as Dimension[]).forEach((dimension) => {
      const { key, label } = DIMENSION_FIELDS[dimension];
      const value = String(event[key]);
      const visibleLabel = String(event[label]);
      const map = accumulators[dimension];
      const accumulator = map.get(value) ?? {
        labels: new Map<string, number>(),
        count: 0,
        files: new Set<string>(),
      };
      accumulator.count += 1;
      accumulator.files.add(event.orderId);
      accumulator.labels.set(visibleLabel, (accumulator.labels.get(visibleLabel) ?? 0) + 1);
      map.set(value, accumulator);
    });
  }

  return {
    guides: optionList(accumulators.guide),
    drivers: optionList(accumulators.driver),
    months: buildMonthOptions(events, months),
  };
}

function matches(selected: string[], value: string): boolean {
  return selected.length === 0 || selected.includes(value);
}

export function filterEvents(events: ServiceEvent[], filters: StatsFilters): ServiceEvent[] {
  return events.filter((event) => (
    matches(filters.guides, event.guideKey)
    && matches(filters.drivers, event.driverKey)
    && matches(filters.months, event.monthKey)
  ));
}

export function hasActiveFilters(filters: StatsFilters): boolean {
  return filters.guides.length > 0
    || filters.drivers.length > 0
    || filters.months.length > 0;
}

export function getSelectedLabels(
  filters: StatsFilters,
  options: FilterOptions,
): { guides: string[]; drivers: string[]; months: string[] } {
  const labelsFor = (selected: string[], items: FilterOption[]): string[] => {
    const labels = new Map(items.map((item) => [item.value, item.label]));
    return selected.map((value) => labels.get(value) ?? value);
  };

  return {
    guides: labelsFor(filters.guides, options.guides),
    drivers: labelsFor(filters.drivers, options.drivers),
    months: labelsFor(filters.months, options.months),
  };
}
