import { dedupeOrderFamilies } from './statsCanonical';
import {
  buildFilterOptions,
  filterEvents,
} from './statsFilters';
import {
  normalizeOrderEvents,
  SIN_ASIGNAR_KEY,
} from './statsNormalizer';
import { formatMonthLabel } from './statsPeriod';
import type {
  ComparisonData,
  ComparisonSeries,
  DailyPoint,
  EntityDimension,
  FilterOptions,
  MatrixData,
  MatrixDimension,
  MonthlyPoint,
  RankedItem,
  RankingMetric,
  ServiceEvent,
  StatsDataset,
  StatsFilters,
  StatsSnapshot,
  StatsSummary,
} from './types';

export const MATRIX_GUIDE_LIMIT = 10;
export const MATRIX_MIN_MONTHS = 6;
export const MATRIX_OTHER_KEY = '__otros__';
const MATRIX_OTHER_LABEL = 'Otros';

/**
 * Outsourced drivers are stored with a `CONT` prefix by the order form.
 * Everything else counts as an own driver.
 */
export function isContractorKey(key: string): boolean {
  return key.startsWith('CONT');
}

export function buildStatsDataset(
  orders: Parameters<typeof dedupeOrderFamilies>[0],
  selectedMonths: string[],
): StatsDataset {
  const canonicalOrders = dedupeOrderFamilies(orders);
  const monthSet = new Set(selectedMonths);
  const events = canonicalOrders.flatMap(normalizeOrderEvents)
    .filter((event) => monthSet.has(event.monthKey));

  return { canonicalOrders, events };
}

function pickLabel(labels: Map<string, number>): string {
  return [...labels.entries()]
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      if (b[0].length !== a[0].length) return b[0].length - a[0].length;
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    })[0]?.[0] ?? '';
}

function eventsForDimension(
  events: ServiceEvent[],
  dimension: EntityDimension,
): ServiceEvent[] {
  if (dimension === 'contractor') {
    return events.filter((event) => isContractorKey(event.driverKey));
  }
  if (dimension === 'own') {
    return events.filter((event) => (
      !isContractorKey(event.driverKey) && event.driverKey !== SIN_ASIGNAR_KEY
    ));
  }
  return events;
}

function dimensionKeyField(dimension: EntityDimension): 'guideKey' | 'driverKey' {
  return dimension === 'guide' ? 'guideKey' : 'driverKey';
}

function aggregateMetric(events: ServiceEvent[], metric: RankingMetric): number {
  if (metric === 'services') return events.length;
  if (metric === 'pax') {
    const byOrder = new Map<string, number>();
    for (const event of events) byOrder.set(event.orderId, event.pax);
    return [...byOrder.values()].reduce((total, pax) => total + pax, 0);
  }
  return new Set(events.map((event) => event.orderId)).size;
}

export function metricValue(item: RankedItem, metric: RankingMetric): number {
  if (metric === 'files') return item.fileCount;
  if (metric === 'pax') return item.pax;
  return item.count;
}

export function buildRanking(
  events: ServiceEvent[],
  dimension: EntityDimension,
  metric: RankingMetric = 'services',
): RankedItem[] {
  const scopedEvents = eventsForDimension(events, dimension);
  const keyField = dimensionKeyField(dimension);
  const labelField = dimension === 'guide' ? 'guide' : 'driver';
  const total = aggregateMetric(scopedEvents, metric);

  const rows = new Map<string, {
    labels: Map<string, number>;
    count: number;
    files: Set<string>;
    pax: number;
    paxOrders: Set<string>;
  }>();

  for (const event of scopedEvents) {
    const key = String(event[keyField]);
    const label = String(event[labelField]);
    const row = rows.get(key) ?? {
      labels: new Map<string, number>(),
      count: 0,
      files: new Set<string>(),
      pax: 0,
      paxOrders: new Set<string>(),
    };

    row.count += 1;
    row.files.add(event.orderId);
    row.labels.set(label, (row.labels.get(label) ?? 0) + 1);
    if (!row.paxOrders.has(event.orderId)) {
      row.paxOrders.add(event.orderId);
      row.pax += event.pax;
    }
    rows.set(key, row);
  }

  return [...rows.entries()]
    .map(([key, row]) => {
      const item: RankedItem = {
        value: key,
        key,
        label: pickLabel(row.labels),
        count: row.count,
        fileCount: row.files.size,
        pax: row.pax,
        share: 0,
      };
      return { ...item, share: total > 0 ? metricValue(item, metric) / total : 0 };
    })
    .sort((a, b) => {
      const delta = metricValue(b, metric) - metricValue(a, metric);
      if (delta !== 0) return delta;
      return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });
}

function dayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function leaderByFiles(
  events: ServiceEvent[],
  keyField: 'guideKey' | 'driverKey',
  labelField: 'guide' | 'driver',
): { label: string | null; files: number } {
  const rows = new Map<string, { labels: Map<string, number>; files: Set<string> }>();

  for (const event of events) {
    const key = String(event[keyField]);
    const label = String(event[labelField]);
    const row = rows.get(key) ?? { labels: new Map<string, number>(), files: new Set<string>() };
    row.files.add(event.orderId);
    row.labels.set(label, (row.labels.get(label) ?? 0) + 1);
    rows.set(key, row);
  }

  let best: { label: string; files: number } | null = null;
  for (const row of rows.values()) {
    const label = pickLabel(row.labels);
    if (!best
      || row.files.size > best.files
      || (row.files.size === best.files && label < best.label)) {
      best = { label, files: row.files.size };
    }
  }

  return { label: best?.label ?? null, files: best?.files ?? 0 };
}

/**
 * Daily series for the selected lapse: one point per calendar day, including
 * days without services, plus the guide and driver that moved the most files
 * that day.
 */
export function buildDailySeries(events: ServiceEvent[], months: string[]): DailyPoint[] {
  if (months.length === 0) return [];

  const byDay = new Map<string, ServiceEvent[]>();
  for (const event of events) {
    const key = dayKey(event.date);
    const list = byDay.get(key) ?? [];
    list.push(event);
    byDay.set(key, list);
  }

  const [startYear, startMonth] = months[0].split('-').map(Number);
  const [endYear, endMonth] = months[months.length - 1].split('-').map(Number);
  const cursor = new Date(startYear, startMonth - 1, 1);
  const last = new Date(endYear, endMonth, 0);
  const singleMonth = months.length === 1;
  const points: DailyPoint[] = [];

  while (cursor <= last) {
    const key = dayKey(cursor);
    const dayEvents = byDay.get(key) ?? [];
    const files = new Set(dayEvents.map((event) => event.orderId)).size;
    const monthKey = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    const guide = leaderByFiles(dayEvents, 'guideKey', 'guide');
    const driver = leaderByFiles(dayEvents, 'driverKey', 'driver');

    points.push({
      day: key,
      label: singleMonth
        ? String(cursor.getDate()).padStart(2, '0')
        : `${String(cursor.getDate()).padStart(2, '0')}/${String(cursor.getMonth() + 1).padStart(2, '0')}`,
      fullLabel: `${cursor.getDate()} ${formatMonthLabel(monthKey, 'short')}`,
      services: dayEvents.length,
      files,
      topGuide: guide.label,
      topGuideFiles: guide.files,
      topDriver: driver.label,
      topDriverFiles: driver.files,
    });

    cursor.setDate(cursor.getDate() + 1);
  }

  return points;
}

function buildMonthly(events: ServiceEvent[], months: string[]): MonthlyPoint[] {  const eventsByMonth = new Map<string, ServiceEvent[]>();
  for (const event of events) {
    const list = eventsByMonth.get(event.monthKey) ?? [];
    list.push(event);
    eventsByMonth.set(event.monthKey, list);
  }

  return months.map((month) => {
    const monthEvents = eventsByMonth.get(month) ?? [];
    const files = new Map<string, number>();
    const guides = new Set<string>();

    for (const event of monthEvents) {
      files.set(event.orderId, event.pax);
      if (event.guideKey !== SIN_ASIGNAR_KEY) guides.add(event.guideKey);
    }

    return {
      month,
      label: formatMonthLabel(month, 'short'),
      fullLabel: formatMonthLabel(month),
      services: monthEvents.length,
      files: files.size,
      pax: [...files.values()].reduce((total, pax) => total + pax, 0),
      guides: guides.size,
    };
  });
}

export function matrixCellKey(guideKey: string, monthKey: string): string {
  return `${guideKey}\u0001${monthKey}`;
}

function buildMatrix(
  events: ServiceEvent[],
  topGuides: RankedItem[],
  months: string[],
): MatrixData {
  const visibleGuideItems = topGuides.slice(0, MATRIX_GUIDE_LIMIT);
  const visibleGuideKeys = new Set(visibleGuideItems.map((item) => item.key));
  const hasOtherGuides = topGuides.length > MATRIX_GUIDE_LIMIT;
  const monthKeys = new Set(months);

  const cells: Record<string, number> = {};
  for (const event of events) {
    if (!monthKeys.has(event.monthKey)) continue;
    const rowKey = visibleGuideKeys.has(event.guideKey)
      ? event.guideKey
      : hasOtherGuides ? MATRIX_OTHER_KEY : null;
    if (!rowKey) continue;

    const key = matrixCellKey(rowKey, event.monthKey);
    cells[key] = (cells[key] ?? 0) + 1;
  }

  const guideRows: MatrixDimension[] = visibleGuideItems.map((item) => ({
    key: item.key,
    label: item.label,
    total: 0,
  }));
  if (hasOtherGuides) {
    guideRows.push({ key: MATRIX_OTHER_KEY, label: MATRIX_OTHER_LABEL, total: 0 });
  }

  const monthColumns: MatrixDimension[] = months.map((month) => ({
    key: month,
    label: formatMonthLabel(month, 'short'),
    total: 0,
  }));

  const rowTotals: Record<string, number> = {};
  const columnTotals: Record<string, number> = {};

  for (const guide of guideRows) rowTotals[guide.key] = 0;
  for (const month of monthColumns) columnTotals[month.key] = 0;

  for (const [key, count] of Object.entries(cells)) {
    const [guideKey, monthKey] = key.split('\u0001');
    rowTotals[guideKey] = (rowTotals[guideKey] ?? 0) + count;
    columnTotals[monthKey] = (columnTotals[monthKey] ?? 0) + count;
  }

  guideRows.forEach((row) => { row.total = rowTotals[row.key] ?? 0; });
  monthColumns.forEach((column) => { column.total = columnTotals[column.key] ?? 0; });

  return {
    guides: guideRows,
    months: monthColumns,
    cells,
    rowTotals,
    columnTotals,
    max: Object.values(cells).reduce((max, count) => Math.max(max, count), 0),
  };
}

function buildSummary(
  events: ServiceEvent[],
  monthly: MonthlyPoint[],
  topGuides: RankedItem[],
  topDrivers: RankedItem[],
  topGuidesByFiles: RankedItem[],
  topDriversByFiles: RankedItem[],
): StatsSummary {
  const files = new Map<string, number>();
  const guides = new Set<string>();
  const drivers = new Set<string>();

  for (const event of events) {
    files.set(event.orderId, event.pax);
    if (event.guideKey !== SIN_ASIGNAR_KEY) guides.add(event.guideKey);
    if (event.driverKey !== SIN_ASIGNAR_KEY) drivers.add(event.driverKey);
  }

  const peakMonth = monthly.reduce<MonthlyPoint | null>((peak, point) => {
    if (point.services === 0) return peak;
    if (!peak || point.services > peak.services) return point;
    return peak;
  }, null);

  return {
    files: files.size,
    services: events.length,
    pax: [...files.values()].reduce((total, pax) => total + pax, 0),
    guides: guides.size,
    drivers: drivers.size,
    averageServicesPerFile: files.size > 0 ? events.length / files.size : 0,
    peakMonth,
    topGuide: topGuides[0] ?? null,
    topDriver: topDrivers[0] ?? null,
    topGuideByFiles: topGuidesByFiles[0] ?? null,
    topDriverByFiles: topDriversByFiles[0] ?? null,
  };
}

/**
 * Builds the two-series comparison used by the "VS" mode: the same metric for
 * two guides or drivers, month by month.
 */
export function buildComparison(
  events: ServiceEvent[],
  dimension: EntityDimension,
  keys: string[],
  months: string[],
  metric: RankingMetric,
): ComparisonData {
  const scopedEvents = eventsForDimension(events, dimension);
  const keyField = dimensionKeyField(dimension);
  const labelField = dimension === 'guide' ? 'guide' : 'driver';

  const series: ComparisonSeries[] = keys
    .filter((key, index) => key !== '' && keys.indexOf(key) === index)
    .map((key) => {
      const entityEvents = scopedEvents.filter((event) => String(event[keyField]) === key);
      const labels = new Map<string, number>();
      for (const event of entityEvents) {
        const label = String(event[labelField]);
        labels.set(label, (labels.get(label) ?? 0) + 1);
      }

      return {
        key,
        label: pickLabel(labels) || key,
        values: months.map((month) => aggregateMetric(
          entityEvents.filter((event) => event.monthKey === month),
          metric,
        )),
        total: aggregateMetric(entityEvents, metric),
      };
    });

  return {
    months,
    labels: months.map((month) => formatMonthLabel(month, 'short')),
    series,
  };
}

export function buildStatsSnapshot(
  dataset: StatsDataset,
  months: string[],
  filters: StatsFilters,
  options: FilterOptions = buildFilterOptions(dataset.events, months),
): StatsSnapshot {
  const events = filterEvents(dataset.events, filters);
  const topGuides = buildRanking(events, 'guide');
  const topDrivers = buildRanking(events, 'driver');
  const topGuidesByFiles = buildRanking(events, 'guide', 'files');
  const topDriversByFiles = buildRanking(events, 'driver', 'files');
  const monthly = buildMonthly(events, months);
  const daily = buildDailySeries(events, months);
  const matrix = months.length >= MATRIX_MIN_MONTHS
    ? buildMatrix(events, topGuides, months)
    : null;
  const summary = buildSummary(
    events,
    monthly,
    topGuides,
    topDrivers,
    topGuidesByFiles,
    topDriversByFiles,
  );

  return {
    months,
    events,
    totalEvents: dataset.events.length,
    options,
    summary,
    topGuides,
    topDrivers,
    matrix,
    monthly,
    daily,
  };
}
