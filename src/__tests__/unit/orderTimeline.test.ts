import { describe, expect, it } from 'vitest';
import type { StoredServiceOrder } from '@/lib/serviceOrderStorage';
import {
  buildOrderTimelines,
  buildTimelineRange,
  filterTimelines,
  filterTimelinesByMonth,
  findScrollRowIndex,
  formatTimelinePerson,
  getNowMarker,
  getOrderMonthKey,
  getTimelineStats,
  getVisibleRows,
} from '@/lib/orderTimeline';

const localDate = (year: number, month: number, day: number) => new Date(year, month - 1, day);

function makeOrder(overrides: Partial<StoredServiceOrder> & {
  services?: Array<{ fecha: string; hora?: string; servicio?: string; guia?: string; chofer?: string }>;
  file?: string;
  ref?: string;
}): StoredServiceOrder {
  const { services = [], file = 'FILE-001', ref = 'GRUPO UNO', ...rest } = overrides;
  return {
    id: 'order-1',
    orderName: 'ODS_21_OCTUBRE_2026_FILE-001',
    createdBy: 'test@tourfile.com',
    createdAt: localDate(2026, 10, 1),
    status: 'creado',
    data: {
      guia: 'CONT. GUIA PRINCIPAL',
      file,
      ref,
      nPax: '2',
      hotel: 'HOTEL UNO',
      services: services.map((service, index) => ({
        id: String(index),
        hora: '08:00',
        servicio: 'TRANSFER',
        ...service,
      })),
    },
    ...rest,
  } as StoredServiceOrder;
}

describe('buildOrderTimelines', () => {
  const today = localDate(2026, 10, 21);

  it('ignores deleted and cancelled orders', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'a', status: 'eliminado' }),
      makeOrder({ id: 'b', status: 'cancelado' }),
      makeOrder({ id: 'c', services: [{ fecha: '21/10/2026' }] }),
    ], today);

    expect(timelines).toHaveLength(1);
    expect(timelines[0].orderId).toBe('c');
  });

  it('derives status, calendar span and service days from the service dates', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'active', services: [{ fecha: '20/10/2026' }, { fecha: '21/10/2026' }, { fecha: '22/10/2026' }] }),
      makeOrder({ id: 'upcoming', file: 'FILE-002', services: [{ fecha: '25/10/2026' }] }),
      makeOrder({ id: 'completed', file: 'FILE-003', services: [{ fecha: '10/10/2026' }, { fecha: '11/10/2026' }] }),
    ], today);

    const byId = new Map(timelines.map((timeline) => [timeline.orderId, timeline]));

    expect(byId.get('active')).toMatchObject({
      status: 'active',
      totalDays: 3,
      serviceDays: 3,
      pax: '2',
      startDate: localDate(2026, 10, 20),
      endDate: localDate(2026, 10, 22),
    });
    expect(byId.get('upcoming')?.status).toBe('upcoming');
    expect(byId.get('completed')).toMatchObject({ status: 'completed', totalDays: 2, serviceDays: 2 });
  });

  it('prefers the service guide over the order guide and counts services per day', () => {
    const [timeline] = buildOrderTimelines([
      makeOrder({
        services: [
          { fecha: '21/10/2026', guia: 'CONT. ANA' },
          { fecha: '21/10/2026', guia: 'CONT. LUIS', chofer: 'CONT. PEDRO' },
          { fecha: '22/10/2026' },
        ],
      }),
    ], today);

    const firstDay = timeline.dailyAssignments.get(localDate(2026, 10, 21).getTime());
    const secondDay = timeline.dailyAssignments.get(localDate(2026, 10, 22).getTime());

    expect(firstDay).toMatchObject({
      guide: 'CONT. ANA',
      driver: 'CONT. PEDRO',
      serviceCount: 2,
    });
    expect(secondDay).toMatchObject({
      guide: 'CONT. GUIA PRINCIPAL',
      serviceCount: 1,
    });
  });

  it('deduplicates orders that share a file, keeping the longest one', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'short', file: 'SAME-FILE', services: [{ fecha: '21/10/2026' }] }),
      makeOrder({ id: 'long', file: 'SAME-FILE', services: [{ fecha: '21/10/2026' }, { fecha: '22/10/2026' }, { fecha: '23/10/2026' }] }),
    ], today);

    expect(timelines).toHaveLength(1);
    expect(timelines[0].orderId).toBe('long');
  });

  it('does not merge different orders that have no file number', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'one', file: '', services: [{ fecha: '21/10/2026' }] }),
      makeOrder({ id: 'two', file: '', services: [{ fecha: '21/10/2026' }] }),
    ], today);

    expect(timelines).toHaveLength(2);
  });

  it('keeps active timelines first, then upcoming, then completed', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'completed-old', file: 'A', services: [{ fecha: '10/10/2026' }] }),
      makeOrder({ id: 'upcoming-later', file: 'B', services: [{ fecha: '25/10/2026' }] }),
      makeOrder({ id: 'active', file: 'C', services: [{ fecha: '21/10/2026' }] }),
      makeOrder({ id: 'completed-recent', file: 'D', services: [{ fecha: '18/10/2026' }] }),
      makeOrder({ id: 'upcoming-soon', file: 'E', services: [{ fecha: '23/10/2026' }] }),
    ], today);

    expect(timelines.map((timeline) => timeline.orderId)).toEqual([
      'active',
      'upcoming-soon',
      'upcoming-later',
      'completed-recent',
      'completed-old',
    ]);
  });
});

describe('timeline segments', () => {
  const today = localDate(2026, 10, 21);

  it('merges consecutive service days with the same assignment and separates guide changes', () => {
    const [timeline] = buildOrderTimelines([
      makeOrder({
        services: [
          { fecha: '20/10/2026', guia: 'CONT. ANA' },
          { fecha: '21/10/2026', guia: 'CONT. ANA' },
          { fecha: '22/10/2026', guia: 'CONT. LUIS' },
        ],
      }),
    ], today);

    expect(timeline.segments).toEqual([
      { kind: 'service', startIndex: 0, endIndex: 1, serviceCount: 2, guide: 'CONT. ANA', driver: undefined },
      { kind: 'service', startIndex: 2, endIndex: 2, serviceCount: 1, guide: 'CONT. LUIS', driver: undefined },
    ]);
  });

  it('represents service-free days as gap segments', () => {
    const [timeline] = buildOrderTimelines([
      makeOrder({
        services: [
          { fecha: '20/10/2026', guia: 'CONT. ANA' },
          { fecha: '22/10/2026', guia: 'CONT. ANA' },
        ],
      }),
    ], today);

    expect(timeline.segments).toEqual([
      { kind: 'service', startIndex: 0, endIndex: 0, serviceCount: 1, guide: 'CONT. ANA', driver: undefined },
      { kind: 'gap', startIndex: 1, endIndex: 1 },
      { kind: 'service', startIndex: 2, endIndex: 2, serviceCount: 1, guide: 'CONT. ANA', driver: undefined },
    ]);
  });
});

describe('buildTimelineRange', () => {
  it('builds a contiguous, full-day range around the center date', () => {
    const range = buildTimelineRange(localDate(2026, 10, 21), { before: 2, after: 2 });

    expect(range.days).toHaveLength(5);
    expect(range.days[0]).toEqual(localDate(2026, 10, 19));
    expect(range.days[4]).toEqual(localDate(2026, 10, 23));
    expect(range.start.getHours()).toBe(0);
    expect(range.start.getMinutes()).toBe(0);
    expect(range.end.getHours()).toBe(23);
    expect(range.end.getMinutes()).toBe(59);
  });
});

describe('getNowMarker', () => {
  const range = buildTimelineRange(localDate(2026, 10, 21), { before: 4, after: 4 });

  it('positions the marker across the visible range when now is inside it', () => {
    const marker = getNowMarker(range, new Date(2026, 9, 21, 12, 0));
    expect(marker.visible).toBe(true);
    expect(marker.left).toBeCloseTo(50, 5);
  });

  it('hides the marker when the user browses a different week', () => {
    expect(getNowMarker(range, localDate(2026, 10, 2)).visible).toBe(false);
    expect(getNowMarker(range, localDate(2026, 11, 5)).visible).toBe(false);
  });
});

describe('getVisibleRows', () => {
  const today = localDate(2026, 10, 21);

  it('omits orders outside the range', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'inside', file: 'A', services: [{ fecha: '21/10/2026' }] }),
      makeOrder({ id: 'before', file: 'B', services: [{ fecha: '01/10/2026' }] }),
      makeOrder({ id: 'after', file: 'C', services: [{ fecha: '30/10/2026' }] }),
    ], today);
    const range = buildTimelineRange(today, { before: 2, after: 2 });

    expect(getVisibleRows(timelines, range).map((row) => row.timeline.orderId)).toEqual(['inside']);
  });

  it('clips segments to the visible range and returns percentage geometry', () => {
    const timelines = buildOrderTimelines([
      makeOrder({
        id: 'clipped',
        services: [
          { fecha: '19/10/2026', guia: 'CONT. ANA' },
          { fecha: '20/10/2026', guia: 'CONT. ANA' },
          { fecha: '21/10/2026', guia: 'CONT. ANA' },
          { fecha: '22/10/2026', guia: 'CONT. ANA' },
        ],
      }),
    ], today);
    const range = buildTimelineRange(today, { before: 1, after: 1 });
    const [row] = getVisibleRows(timelines, range);

    expect(row.segments).toHaveLength(1);
    expect(row.segments[0]).toMatchObject({
      left: 0,
      width: 100,
      isFirstVisibleService: true,
    });
  });

  it('clips off-screen leading days to the correct visible percentage', () => {
    const timelines = buildOrderTimelines([
      makeOrder({
        id: 'leading',
        services: [
          { fecha: '19/10/2026' },
          { fecha: '20/10/2026' },
          { fecha: '21/10/2026' },
        ],
      }),
    ], today);
    const range = buildTimelineRange(today, { before: 1, after: 1 });
    const [row] = getVisibleRows(timelines, range);

    expect(row.segments[0].left).toBeCloseTo(0, 5);
    expect(row.segments[0].width).toBeCloseTo(100 * (2 / 3), 5);
  });

  it('keeps gap segments visible as dashed geometry', () => {
    const timelines = buildOrderTimelines([
      makeOrder({
        services: [
          { fecha: '20/10/2026', guia: 'CONT. ANA' },
          { fecha: '22/10/2026', guia: 'CONT. ANA' },
        ],
      }),
    ], today);
    const range = buildTimelineRange(today, { before: 2, after: 2 });
    const [row] = getVisibleRows(timelines, range);

    expect(row.segments.map((segment) => segment.kind)).toEqual(['service', 'gap', 'service']);
    expect(row.segments[1].width).toBeCloseTo(20, 5);
  });
});

describe('filterTimelines', () => {
  const today = localDate(2026, 10, 21);
  const timelines = buildOrderTimelines([
    makeOrder({
      id: 'active',
      file: 'CTFI110489',
      ref: 'HOTEL PLAZA',
      services: [{ fecha: '21/10/2026', guia: 'CONT. JOSÉ ÁLVAREZ', chofer: 'CONT. PEDRO' }],
    }),
    makeOrder({
      id: 'upcoming',
      file: 'CTFI999999',
      ref: 'AEROPUERTO',
      services: [{ fecha: '28/10/2026', guia: 'CONT. MARIA' }],
    }),
  ], today);

  it('matches file, group, guide and driver without accents or case', () => {
    expect(filterTimelines(timelines, { query: 'ctfi110' }).map((t) => t.orderId)).toEqual(['active']);
    expect(filterTimelines(timelines, { query: 'plaza' }).map((t) => t.orderId)).toEqual(['active']);
    expect(filterTimelines(timelines, { query: 'jose alvarez' }).map((t) => t.orderId)).toEqual(['active']);
    expect(filterTimelines(timelines, { query: 'pedro' }).map((t) => t.orderId)).toEqual(['active']);
  });

  it('filters by status', () => {
    expect(filterTimelines(timelines, { status: 'active' }).map((t) => t.orderId)).toEqual(['active']);
    expect(filterTimelines(timelines, { status: 'upcoming' }).map((t) => t.orderId)).toEqual(['upcoming']);
    expect(filterTimelines(timelines, { status: 'completed' })).toEqual([]);
  });
});

describe('getTimelineStats', () => {
  const today = localDate(2026, 10, 21);

  it('counts active, upcoming and completed orders', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'active', file: 'A', services: [{ fecha: '20/10/2026' }, { fecha: '22/10/2026' }] }),
      makeOrder({ id: 'upcoming', file: 'B', services: [{ fecha: '24/10/2026' }] }),
      makeOrder({ id: 'completed', file: 'C', services: [{ fecha: '10/10/2026' }] }),
    ], today);

    expect(getTimelineStats(timelines)).toEqual({
      activeToday: 1,
      upcoming: 1,
      completed: 1,
      total: 3,
    });
  });
});

describe('month scoping from the ODS order name', () => {
  const today = localDate(2026, 10, 21);

  it('reads the month and year from names with underscores or spaces', () => {
    expect(getOrderMonthKey('ODS_21_OCTUBRE_2026_FILE-001')).toBe('2026-10');
    expect(getOrderMonthKey('ODS 03 ENERO 2027 CTFI110489')).toBe('2027-01');
    expect(getOrderMonthKey('ODS_15_SEPTIEMBRE_2025_PROG01')).toBe('2025-09');
    expect(getOrderMonthKey('ODS_CTFI110489')).toBeNull();
    expect(getOrderMonthKey(undefined)).toBeNull();
  });

  it('filters timelines by the month in their ODS name, not by creation date', () => {
    const timelines = buildOrderTimelines([
      makeOrder({
        id: 'october',
        file: 'OCT',
        orderName: 'ODS_21_OCTUBRE_2026_CTFI110489',
        services: [{ fecha: '21/10/2026' }],
      }),
      makeOrder({
        id: 'september',
        file: 'SEP',
        orderName: 'ODS_30_SEPTIEMBRE_2026_CTFI110490',
        services: [{ fecha: '21/10/2026' }],
      }),
      makeOrder({
        id: 'without-date',
        file: 'NO-DATE',
        orderName: 'ODS_CTFI110491',
        services: [{ fecha: '21/10/2026' }],
      }),
    ], today);

    expect(
      filterTimelinesByMonth(timelines, today).map((timeline) => timeline.orderId),
    ).toEqual(['october']);
  });
});

describe('findScrollRowIndex', () => {
  const today = localDate(2026, 10, 21);

  it('returns the first row containing the target date', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'later', file: 'A', services: [{ fecha: '25/10/2026' }] }),
      makeOrder({ id: 'covering', file: 'B', services: [{ fecha: '20/10/2026' }, { fecha: '22/10/2026' }] }),
      makeOrder({ id: 'older', file: 'C', services: [{ fecha: '10/10/2026' }] }),
    ], today);

    expect(findScrollRowIndex(timelines, localDate(2026, 10, 21))).toBe(0);
  });

  it('falls back to the next upcoming row and then to the first row', () => {
    const timelines = buildOrderTimelines([
      makeOrder({ id: 'later', file: 'A', services: [{ fecha: '25/10/2026' }] }),
      makeOrder({ id: 'older', file: 'B', services: [{ fecha: '10/10/2026' }] }),
    ], today);

    expect(findScrollRowIndex(timelines, localDate(2026, 10, 22))).toBe(0);
    expect(findScrollRowIndex(timelines, localDate(2026, 11, 22))).toBe(0);
  });
});

describe('formatTimelinePerson', () => {
  it('keeps the CONT prefix for contact responsibles', () => {
    expect(formatTimelinePerson('CONT. JOSÉ ÁLVAREZ')).toBe('CONT JOSÉ');
    expect(formatTimelinePerson('CONT PEDRO')).toBe('CONT PEDRO');
  });

  it('uses only the first name for regular responsibles', () => {
    expect(formatTimelinePerson('JUAN PÉREZ')).toBe('JUAN');
    expect(formatTimelinePerson('')).toBe('');
  });
});
