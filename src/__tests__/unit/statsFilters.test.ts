import { describe, expect, it } from 'vitest';
import {
  buildFilterOptions,
  createEmptyFilters,
  filterEvents,
  hasActiveFilters,
} from '@/lib/statistics/statsFilters';
import { normalizeOrderEvents } from '@/lib/statistics/statsNormalizer';
import { makeOrder, makeService } from './statisticsFixtures';

function eventsFromOrders() {
  return [
    ...normalizeOrderEvents(makeOrder({
      id: 'one',
      data: {
        services: [
          makeService({ fecha: '10/05/2026', servicio: 'TRASLADO IN', guia: 'JUAN PEREZ', chofer: 'CARLOS MAMANI' }),
          makeService({ fecha: '11/06/2026', servicio: 'CITY TOUR', guia: 'Juan Perez', chofer: 'Carlos Mamani' }),
        ],
      },
    })),
    ...normalizeOrderEvents(makeOrder({
      id: 'two',
      data: {
        services: [
          makeService({ fecha: '12/06/2026', servicio: 'TRASLADO OUT', guia: 'MARIA LOPEZ', chofer: 'PEDRO QUISPE' }),
        ],
      },
    })),
  ];
}

describe('statsFilters', () => {
  it('builds filter options for guides, drivers and months', () => {
    const options = buildFilterOptions(eventsFromOrders(), ['2026-05', '2026-06']);

    expect(options.guides).toEqual([
      expect.objectContaining({ value: 'JUAN PEREZ', label: 'JUAN PEREZ', count: 2, fileCount: 1 }),
      expect.objectContaining({ value: 'MARIA LOPEZ', label: 'MARIA LOPEZ', count: 1, fileCount: 1 }),
    ]);
    expect(options.drivers.map((option) => option.label)).toEqual([
      'CARLOS MAMANI',
      'PEDRO QUISPE',
    ]);
    expect(options.months).toEqual([
      expect.objectContaining({ value: '2026-05', label: 'Mayo 2026', count: 1, fileCount: 1 }),
      expect.objectContaining({ value: '2026-06', label: 'Junio 2026', count: 2, fileCount: 2 }),
    ]);
  });

  it('keeps months without services so they are still selectable', () => {
    const options = buildFilterOptions(eventsFromOrders(), ['2026-04', '2026-05', '2026-06']);
    expect(options.months.map((option) => option.value)).toEqual(['2026-04', '2026-05', '2026-06']);
    expect(options.months[0]).toMatchObject({ count: 0, fileCount: 0 });
  });

  it('combines dimensions with AND and values within a dimension with OR', () => {
    const events = eventsFromOrders();
    const filters = {
      guides: ['JUAN PEREZ'],
      drivers: [],
      months: ['2026-06'],
    };

    expect(filterEvents(events, filters).map((event) => event.service)).toEqual(['CITY TOUR']);
  });

  it('filters by driver and month together', () => {
    const events = eventsFromOrders();
    const filters = {
      guides: [],
      drivers: ['CARLOS MAMANI'],
      months: ['2026-05'],
    };

    expect(filterEvents(events, filters)).toHaveLength(1);
  });

  it('returns every event when filters are empty', () => {
    const events = eventsFromOrders();
    expect(filterEvents(events, createEmptyFilters())).toHaveLength(3);
  });

  it('detects active filters', () => {
    expect(hasActiveFilters(createEmptyFilters())).toBe(false);
    expect(hasActiveFilters({ ...createEmptyFilters(), guides: ['JUAN PEREZ'] })).toBe(true);
    expect(hasActiveFilters({ ...createEmptyFilters(), months: ['2026-05'] })).toBe(true);
  });
});
