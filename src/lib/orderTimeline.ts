import { addDays, differenceInCalendarDays, endOfDay, startOfDay } from 'date-fns';
import { parseDateDDMMYYYY } from './formatters';
import { getMonthKey, getOrderMonthKey } from './orderMonth';
import type { StoredServiceOrder } from './serviceOrderStorage';

export { getMonthKey, getOrderMonthKey } from './orderMonth';

export type TimelineStatus = 'upcoming' | 'active' | 'completed';

export interface DailyAssignment {
  guide?: string;
  driver?: string;
  serviceCount: number;
}

export interface TimelineSegment {
  kind: 'service' | 'gap';
  startIndex: number;
  endIndex: number;
  serviceCount?: number;
  guide?: string;
  driver?: string;
}

export interface OrderTimeline {
  orderId: string;
  orderName: string;
  file: string;
  groupName: string;
  pax: string;
  startDate: Date;
  endDate: Date;
  color: string;
  status: TimelineStatus;
  totalDays: number;
  serviceDays: number;
  dailyAssignments: Map<number, DailyAssignment>;
  segments: TimelineSegment[];
}

export interface TimelineRange {
  start: Date;
  end: Date;
  days: Date[];
}

export interface VisibleSegment extends TimelineSegment {
  left: number;
  width: number;
  isFirstVisibleService: boolean;
}

export interface TimelineRow {
  timeline: OrderTimeline;
  segments: VisibleSegment[];
}

export interface TimelineStats {
  activeToday: number;
  upcoming: number;
  completed: number;
  total: number;
}

export interface TimelineFilters {
  query?: string;
  status?: TimelineStatus | 'all';
}

const PASTEL_COLORS = [
  '#FFB3BA', '#FFDFBA', '#FFFFBA', '#BAFFC9', '#BAE1FF',
  '#E0BBE4', '#D4A5A5', '#FFDAC1', '#C7CEEA', '#B5EAD7',
  '#FFE5B4', '#E6E6FA', '#FADADD', '#DDA0DD', '#F0E68C',
];

const STATUS_ORDER: Record<TimelineStatus, number> = {
  active: 0,
  upcoming: 1,
  completed: 2,
};

export function filterTimelinesByMonth(
  timelines: OrderTimeline[],
  monthDate: Date,
): OrderTimeline[] {
  const monthKey = getMonthKey(monthDate);
  return timelines.filter((timeline) => getOrderMonthKey(timeline.orderName) === monthKey);
}

export function getColorForOrder(orderId: string): string {
  let hash = 0;
  for (let i = 0; i < orderId.length; i += 1) {
    hash = orderId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return PASTEL_COLORS[Math.abs(hash) % PASTEL_COLORS.length];
}

/**
 * Short label used inside the timeline bars. It keeps the "CONT" marker so
 * contact responsibles remain distinguishable from regular staff.
 */
export function formatTimelinePerson(full?: string): string {
  const value = full?.trim();
  if (!value) return '';

  const isContact = /^CONT\.?\s/i.test(value);
  const firstName = value
    .replace(/^CONT\.?\s*/i, '')
    .trim()
    .split(/\s+/)[0]
    ?.toUpperCase() ?? '';

  if (!firstName) return '';
  return isContact ? `CONT ${firstName}` : firstName;
}


function getTimelineStatus(startDate: Date, endDate: Date, today: Date): TimelineStatus {
  if (endDate.getTime() < today.getTime()) return 'completed';
  if (startDate.getTime() > today.getTime()) return 'upcoming';
  return 'active';
}

function buildAssignments(order: StoredServiceOrder): {
  serviceDates: Date[];
  dailyAssignments: Map<number, DailyAssignment>;
} {
  const serviceDates: Date[] = [];
  const dailyAssignments = new Map<number, DailyAssignment>();

  order.data.services.forEach((service) => {
    if (!service?.fecha) return;

    const parsedDate = parseDateDDMMYYYY(service.fecha);
    if (!parsedDate) return;

    const normalizedDate = startOfDay(parsedDate);
    serviceDates.push(normalizedDate);

    const timestamp = normalizedDate.getTime();
    const assignment = dailyAssignments.get(timestamp) ?? { serviceCount: 0 };
    assignment.serviceCount += 1;

    const explicitGuide = service.guia?.trim();
    if (explicitGuide && !assignment.guide) {
      assignment.guide = explicitGuide;
    }

    const explicitDriver = service.chofer?.trim();
    if (explicitDriver && !assignment.driver) {
      assignment.driver = explicitDriver;
    }

    dailyAssignments.set(timestamp, assignment);
  });

  const fallbackGuide = order.data.guia?.trim();
  if (fallbackGuide) {
    dailyAssignments.forEach((assignment) => {
      if (!assignment.guide) assignment.guide = fallbackGuide;
    });
  }

  serviceDates.sort((a, b) => a.getTime() - b.getTime());
  return { serviceDates, dailyAssignments };
}

function preferTimeline(candidate: OrderTimeline, current: OrderTimeline, ordersById: Map<string, StoredServiceOrder>): OrderTimeline {  if (candidate.totalDays !== current.totalDays) {
    return candidate.totalDays > current.totalDays ? candidate : current;
  }
  if (candidate.serviceDays !== current.serviceDays) {
    return candidate.serviceDays > current.serviceDays ? candidate : current;
  }

  const candidateIsParent = Boolean(ordersById.get(candidate.orderId)?.data.isSplitParent);
  const currentIsParent = Boolean(ordersById.get(current.orderId)?.data.isSplitParent);
  if (candidateIsParent !== currentIsParent) {
    return candidateIsParent ? candidate : current;
  }

  return candidate.orderId < current.orderId ? candidate : current;
}

function buildSegments(
  startDate: Date,
  totalDays: number,
  dailyAssignments: Map<number, DailyAssignment>,
): TimelineSegment[] {
  const segments: TimelineSegment[] = [];
  let current: TimelineSegment | null = null;

  for (let dayIndex = 0; dayIndex < totalDays; dayIndex += 1) {
    const timestamp = addDays(startDate, dayIndex).getTime();
    const assignment = dailyAssignments.get(timestamp);

    if (assignment) {
      if (
        current?.kind === 'service'
        && current.guide === assignment.guide
        && current.driver === assignment.driver
      ) {
        current.endIndex = dayIndex;
        current.serviceCount = (current.serviceCount ?? 0) + assignment.serviceCount;
      } else {
        if (current) segments.push(current);
        current = {
          kind: 'service',
          startIndex: dayIndex,
          endIndex: dayIndex,
          serviceCount: assignment.serviceCount,
          guide: assignment.guide,
          driver: assignment.driver,
        };
      }
    } else if (current?.kind === 'gap') {
      current.endIndex = dayIndex;
    } else {
      if (current) segments.push(current);
      current = { kind: 'gap', startIndex: dayIndex, endIndex: dayIndex };
    }
  }

  if (current) segments.push(current);
  return segments;
}

/**
 * Builds the immutable timeline model from raw service orders.
 *
 * Rules:
 * - deleted/cancelled orders are excluded;
 * - orders that share the same file number are considered duplicates and only
 *   the longest one is rendered (orders without a file number are never merged);
 * - every day receives the first explicit guide/driver found in its services,
 *   falling back to the order guide when the service does not define one;
 * - rows are grouped by status (active, upcoming, completed) so in-progress
 *   work always stays on top.
 */
export function buildOrderTimelines(
  orders: StoredServiceOrder[],
  today: Date = new Date(),
): OrderTimeline[] {
  const normalizedToday = startOfDay(today);
  const ordersById = new Map(orders.map((order) => [order.id, order]));
  const timelines: OrderTimeline[] = [];

  orders.forEach((order) => {
    if (!order || order.status === 'eliminado' || order.status === 'cancelado') return;
    if (!order.data?.services || !Array.isArray(order.data.services)) return;

    const { serviceDates, dailyAssignments } = buildAssignments(order);
    if (serviceDates.length === 0) return;

    const startDate = serviceDates[0];
    const endDate = serviceDates[serviceDates.length - 1];
    const totalDays = differenceInCalendarDays(endDate, startDate) + 1;

    timelines.push({
      orderId: order.id,
      orderName: order.orderName,
      file: order.data.file?.trim() || 'N/A',
      groupName: order.data.ref?.trim() || order.data.hotel?.trim() || 'Sin nombre',
      pax: order.data.nPax?.trim() || '',
      startDate,
      endDate,
      color: getColorForOrder(order.id),
      status: getTimelineStatus(startDate, endDate, normalizedToday),
      totalDays,
      serviceDays: dailyAssignments.size,
      dailyAssignments,
      segments: buildSegments(startDate, totalDays, dailyAssignments),
    });
  });

  const byFile = new Map<string, OrderTimeline>();
  timelines.forEach((timeline) => {
    const fileKey = timeline.file === 'N/A'
      ? `__order__${timeline.orderId}`
      : timeline.file.toUpperCase();

    const current = byFile.get(fileKey);
    byFile.set(fileKey, current ? preferTimeline(timeline, current, ordersById) : timeline);
  });

  return Array.from(byFile.values()).sort((a, b) => {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;

    if (a.status === 'completed') {
      return b.startDate.getTime() - a.startDate.getTime();
    }

    return a.startDate.getTime() - b.startDate.getTime();
  });
}

export function buildTimelineRange(
  centerDate: Date,
  options: { before?: number; after?: number } = {},
): TimelineRange {
  const before = options.before ?? 5;
  const after = options.after ?? 5;
  const normalizedCenter = startOfDay(centerDate);
  const start = addDays(normalizedCenter, -before);
  const end = endOfDay(addDays(normalizedCenter, after));

  const days: Date[] = [];
  let current = start;
  while (current.getTime() <= end.getTime()) {
    days.push(startOfDay(current));
    current = addDays(current, 1);
  }

  return { start, end, days };
}

export function getNowMarker(range: TimelineRange, now: Date): { left: number; visible: boolean } {
  const rangeStart = range.start.getTime();
  const rangeEnd = range.end.getTime();
  const visible = now.getTime() >= rangeStart && now.getTime() <= rangeEnd;

  if (rangeEnd <= rangeStart) return { left: 0, visible: false };

  const rawLeft = ((now.getTime() - rangeStart) / (rangeEnd - rangeStart)) * 100;
  return {
    left: Math.min(100, Math.max(0, rawLeft)),
    visible,
  };
}

export function getVisibleRows(timelines: OrderTimeline[], range: TimelineRange): TimelineRow[] {
  const totalRangeDays = range.days.length;
  if (totalRangeDays === 0) return [];

  return timelines.flatMap((timeline) => {
    if (timeline.endDate.getTime() < range.start.getTime()) return [];
    if (timeline.startDate.getTime() > range.end.getTime()) return [];

    const orderOffset = differenceInCalendarDays(timeline.startDate, range.start);
    let hasServiceSegment = false;

    const segments = timeline.segments.flatMap((segment) => {
      const visibleStart = Math.max(0, orderOffset + segment.startIndex);
      const visibleEnd = Math.min(totalRangeDays - 1, orderOffset + segment.endIndex);
      if (visibleStart > visibleEnd) return [];

      const isFirstVisibleService = segment.kind === 'service' && !hasServiceSegment;
      if (segment.kind === 'service') hasServiceSegment = true;

      return [{
        ...segment,
        left: (visibleStart / totalRangeDays) * 100,
        width: ((visibleEnd - visibleStart + 1) / totalRangeDays) * 100,
        isFirstVisibleService,
      }];
    });

    return [{ timeline, segments }];
  });
}

function normalizeSearchTerm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterTimelines(
  timelines: OrderTimeline[],
  filters: TimelineFilters,
): OrderTimeline[] {
  const query = normalizeSearchTerm(filters.query ?? '');
  const status = filters.status ?? 'all';

  return timelines.filter((timeline) => {
    if (status !== 'all' && timeline.status !== status) return false;
    if (!query) return true;

    const responsibles: string[] = [];
    timeline.dailyAssignments.forEach((assignment) => {
      if (assignment.guide) responsibles.push(assignment.guide);
      if (assignment.driver) responsibles.push(assignment.driver);
    });

    const haystack = normalizeSearchTerm([
      timeline.file,
      timeline.groupName,
      timeline.orderName,
      ...responsibles,
    ].join(' '));

    return haystack.includes(query);
  });
}

export function getTimelineStats(timelines: OrderTimeline[]): TimelineStats {
  const stats: TimelineStats = { activeToday: 0, upcoming: 0, completed: 0, total: timelines.length };

  timelines.forEach((timeline) => {
    if (timeline.status === 'active') stats.activeToday += 1;
    if (timeline.status === 'upcoming') stats.upcoming += 1;
    if (timeline.status === 'completed') stats.completed += 1;
  });

  return stats;
}

export function findScrollRowIndex(timelines: OrderTimeline[], targetDate: Date): number | null {
  if (timelines.length === 0) return null;

  const normalizedTarget = startOfDay(targetDate).getTime();
  const coveringIndex = timelines.findIndex(
    (timeline) => timeline.startDate.getTime() <= normalizedTarget
      && timeline.endDate.getTime() >= normalizedTarget,
  );
  if (coveringIndex !== -1) return coveringIndex;

  const upcomingIndex = timelines.findIndex(
    (timeline) => timeline.startDate.getTime() > normalizedTarget,
  );
  return upcomingIndex !== -1 ? upcomingIndex : 0;
}
