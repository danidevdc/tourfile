import type { StoredServiceOrder } from '../serviceOrderStorage';

/**
 * A resolved analytics period. `months` are the months whose service dates
 * belong to the report. `loadMonths` also includes the previous month so an
 * order created at the end of the previous month can still contribute services
 * that happened during the selected period.
 */
export interface StatsPeriod {
  startMonth: string;
  endMonth: string;
  months: string[];
  lookbackMonth: string | null;
  loadMonths: string[];
}

export interface ServiceEvent {
  id: string;
  orderId: string;
  familyId: string;
  orderName: string;
  file: string;
  ref: string;
  guide: string;
  guideKey: string;
  driver: string;
  driverKey: string;
  service: string;
  serviceKey: string;
  date: Date;
  monthKey: string;
  pax: number;
  serviceIndex: number;
}

export interface StatsDataset {
  canonicalOrders: StoredServiceOrder[];
  events: ServiceEvent[];
}

export interface FilterOption {
  value: string;
  label: string;
  count: number;
  fileCount: number;
}

export interface FilterOptions {
  guides: FilterOption[];
  drivers: FilterOption[];
  months: FilterOption[];
}

export interface StatsFilters {
  guides: string[];
  drivers: string[];
  months: string[];
}

/**
 * Dimension used by the ranking and comparison charts. `contractor` is a
 * driver whose name starts with `CONT`, which is how the order form marks
 * outsourced drivers.
 */
export type EntityDimension = 'guide' | 'driver' | 'own' | 'contractor';

export type RankingMetric = 'services' | 'files' | 'pax';

export type ChartType = 'bar' | 'line' | 'area' | 'pie';

export interface RankedItem extends FilterOption {
  key: string;
  pax: number;
  share: number;
}

export interface MonthlyPoint {
  month: string;
  label: string;
  fullLabel: string;
  services: number;
  files: number;
  pax: number;
  guides: number;
}

export interface DailyPoint {
  day: string;
  label: string;
  fullLabel: string;
  services: number;
  files: number;
  topGuide: string | null;
  topGuideFiles: number;
  topDriver: string | null;
  topDriverFiles: number;
}

export interface MatrixDimension {
  key: string;
  label: string;
  total: number;
}

export interface MatrixData {
  guides: MatrixDimension[];
  months: MatrixDimension[];
  cells: Record<string, number>;
  rowTotals: Record<string, number>;
  columnTotals: Record<string, number>;
  max: number;
}

export interface ComparisonSeries {
  key: string;
  label: string;
  values: number[];
  total: number;
}

export interface ComparisonData {
  months: string[];
  labels: string[];
  series: ComparisonSeries[];
}

export interface StatsSummary {
  files: number;
  services: number;
  pax: number;
  guides: number;
  drivers: number;
  averageServicesPerFile: number;
  peakMonth: MonthlyPoint | null;
  topGuide: RankedItem | null;
  topDriver: RankedItem | null;
  topGuideByFiles: RankedItem | null;
  topDriverByFiles: RankedItem | null;
}

export interface StatsSnapshot {
  months: string[];
  events: ServiceEvent[];
  totalEvents: number;
  options: FilterOptions;
  summary: StatsSummary;
  topGuides: RankedItem[];
  topDrivers: RankedItem[];
  matrix: MatrixData | null;
  monthly: MonthlyPoint[];
  daily: DailyPoint[];
}
