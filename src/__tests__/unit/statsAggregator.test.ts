import { describe, expect, it } from 'vitest';
import {
  buildComparison,
  buildDailySeries,
  buildRanking,
  buildStatsDataset,
  buildStatsSnapshot,
  MATRIX_GUIDE_LIMIT,
} from '@/lib/statistics/statsAggregator';
import { createEmptyFilters } from '@/lib/statistics/statsFilters';
import { normalizeOrderEvents } from '@/lib/statistics/statsNormalizer';
import { makeOrder, makeService } from './statisticsFixtures';

const MONTHS = ['2026-05', '2026-06'];

function datasetFixture() {
  const orders = [
    makeOrder({
      id: 'one',
      data: {
        nPax: '10',
        services: [
          makeService({ fecha: '10/05/2026', servicio: 'TRASLADO IN', guia: 'JUAN PEREZ', chofer: 'CARLOS MAMANI' }),
          makeService({ fecha: '11/05/2026', servicio: 'CITY TOUR', guia: 'JUAN PEREZ', chofer: 'CARLOS MAMANI' }),
        ],
      },
    }),
    makeOrder({
      id: 'two',
      orderName: 'ODS_20_JUNIO_2026_CTFI222',
      data: {
        guia: 'MARIA LOPEZ',
        nPax: '20',
        services: [
          makeService({ fecha: '20/06/2026', servicio: 'TRASLADO OUT', guia: 'MARIA LOPEZ', chofer: 'CONT PEDRO QUISPE' }),
        ],
      },
    }),
    makeOrder({
      id: 'child',
      splitFrom: 'one',
      data: {
        isSplitParent: false,
        services: [makeService({ fecha: '10/05/2026', servicio: 'TRASLADO IN', guia: 'JUAN PEREZ' })],
      },
    }),
  ];

  return buildStatsDataset(orders, MONTHS);
}

describe('statsAggregator', () => {
  it('builds a dataset with one canonical order per family and only selected months', () => {
    const dataset = datasetFixture();

    expect(dataset.canonicalOrders.map((order) => order.id).sort()).toEqual(['one', 'two']);
    expect(dataset.events).toHaveLength(3);
    expect(dataset.events.every((event) => MONTHS.includes(event.monthKey))).toBe(true);
  });

  it('calculates unique files, services, pax and rankings', () => {
    const snapshot = buildStatsSnapshot(datasetFixture(), MONTHS, createEmptyFilters());

    expect(snapshot.summary.files).toBe(2);
    expect(snapshot.summary.services).toBe(3);
    expect(snapshot.summary.pax).toBe(30);
    expect(snapshot.summary.guides).toBe(2);
    expect(snapshot.summary.averageServicesPerFile).toBe(1.5);
    expect(snapshot.topGuides[0]).toMatchObject({
      key: 'JUAN PEREZ',
      label: 'JUAN PEREZ',
      count: 2,
      fileCount: 1,
      pax: 10,
      share: 2 / 3,
    });
    expect(snapshot.topDrivers.map((item) => item.label)).toEqual([
      'CARLOS MAMANI',
      'CONT PEDRO QUISPE',
    ]);
  });

  it('ranks guides by files without losing their service count', () => {
    const events = [
      ...normalizeOrderEvents(makeOrder({
        id: 'a',
        data: {
          services: [
            makeService({ fecha: '10/05/2026', guia: 'MUCHOS SERVICIOS' }),
            makeService({ fecha: '11/05/2026', guia: 'MUCHOS SERVICIOS' }),
            makeService({ fecha: '12/05/2026', guia: 'MUCHOS SERVICIOS' }),
            makeService({ fecha: '13/05/2026', guia: 'MUCHOS SERVICIOS' }),
          ],
        },
      })),
      ...['b', 'c', 'd'].map((id) => normalizeOrderEvents(makeOrder({
        id,
        data: {
          services: [makeService({ fecha: '14/05/2026', guia: 'MUCHOS FILES' })],
        },
      }))).flat(),
    ];

    const byFiles = buildRanking(events, 'guide', 'files');
    expect(byFiles[0]).toMatchObject({ label: 'MUCHOS FILES', fileCount: 3, count: 3 });
    expect(byFiles[1]).toMatchObject({ label: 'MUCHOS SERVICIOS', fileCount: 1, count: 4 });

    const snapshot = buildStatsSnapshot(
      { canonicalOrders: [], events },
      ['2026-05'],
      createEmptyFilters(),
    );
    expect(snapshot.summary.topGuide?.label).toBe('MUCHOS SERVICIOS');
    expect(snapshot.summary.topGuideByFiles?.label).toBe('MUCHOS FILES');
  });

  it('splits contractors from own drivers', () => {
    const events = datasetFixture().events;

    expect(buildRanking(events, 'contractor').map((item) => item.label)).toEqual([
      'CONT PEDRO QUISPE',
    ]);
    expect(buildRanking(events, 'own').map((item) => item.label)).toEqual([
      'CARLOS MAMANI',
    ]);
  });

  it('builds the monthly trend including months with no services', () => {
    const dataset = buildStatsDataset(
      [makeOrder({ id: 'may', data: { services: [makeService({ fecha: '10/05/2026' })] } })],
      ['2026-04', '2026-05', '2026-06'],
    );

    const snapshot = buildStatsSnapshot(dataset, ['2026-04', '2026-05', '2026-06'], createEmptyFilters());

    expect(snapshot.monthly.map((point) => point.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
    expect(snapshot.monthly.map((point) => point.services)).toEqual([0, 1, 0]);
    expect(snapshot.summary.peakMonth?.month).toBe('2026-05');
  });

  it('builds a daily series with the guide and driver that moved the most files each day', () => {
    const daily = buildDailySeries(datasetFixture().events, MONTHS);

    expect(daily).toHaveLength(61);
    expect(daily.find((point) => point.day === '2026-05-10')).toMatchObject({
      services: 1,
      files: 1,
      topGuide: 'JUAN PEREZ',
      topGuideFiles: 1,
      topDriver: 'CARLOS MAMANI',
      topDriverFiles: 1,
    });
    expect(daily.find((point) => point.day === '2026-05-01')).toMatchObject({
      services: 0,
      files: 0,
      topGuide: null,
      topDriver: null,
    });
  });

  it('builds a two-series comparison for the selected guides', () => {
    const comparison = buildComparison(
      datasetFixture().events,
      'guide',
      ['JUAN PEREZ', 'MARIA LOPEZ'],
      MONTHS,
      'services',
    );

    expect(comparison.series.map((serie) => serie.label)).toEqual(['JUAN PEREZ', 'MARIA LOPEZ']);
    expect(comparison.series[0].values).toEqual([2, 0]);
    expect(comparison.series[1].values).toEqual([0, 1]);
    expect(comparison.series[0].total).toBe(2);
  });

  it('compares drivers by files and pax', () => {
    const events = datasetFixture().events;

    const byPax = buildComparison(events, 'driver', ['CARLOS MAMANI', 'CONT PEDRO QUISPE'], MONTHS, 'pax');
    expect(byPax.series[0].values).toEqual([10, 0]);
    expect(byPax.series[1].values).toEqual([0, 20]);
  });

  it('applies filters to every aggregate without changing the available options', () => {
    const dataset = datasetFixture();
    const snapshot = buildStatsSnapshot(dataset, MONTHS, {
      ...createEmptyFilters(),
      guides: ['MARIA LOPEZ'],
    });

    expect(snapshot.summary.files).toBe(1);
    expect(snapshot.summary.services).toBe(1);
    expect(snapshot.summary.pax).toBe(20);
    expect(snapshot.topGuides).toHaveLength(1);
    expect(snapshot.options.guides).toHaveLength(2);
  });

  it('only builds the guide × month matrix for periods of six months or more', () => {
    expect(buildStatsSnapshot(datasetFixture(), MONTHS, createEmptyFilters()).matrix).toBeNull();
  });

  it('builds a guide × month matrix with an "Otros" row when the guide limit is exceeded', () => {
    const months = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06'];
    const events = [];
    for (let guideIndex = 0; guideIndex <= MATRIX_GUIDE_LIMIT; guideIndex += 1) {
      for (const month of months) {
        events.push(
          ...normalizeOrderEvents(makeOrder({
            id: `order-${guideIndex}-${month}`,
            data: {
              services: [
                makeService({
                  fecha: `10/${month.slice(5)}/${month.slice(0, 4)}`,
                  guia: `GUIA ${guideIndex}`,
                }),
              ],
            },
          })),
        );
      }
    }

    const snapshot = buildStatsSnapshot({ canonicalOrders: [], events }, months, createEmptyFilters());
    const matrix = snapshot.matrix;

    expect(matrix).not.toBeNull();
    expect(matrix?.months).toHaveLength(6);
    expect(matrix?.guides).toHaveLength(MATRIX_GUIDE_LIMIT + 1);
    expect(matrix?.guides.at(-1)?.label).toBe('Otros');
    expect(matrix?.max).toBeGreaterThan(0);
    expect(
      Object.values(matrix?.rowTotals ?? {}).reduce((total, value) => total + value, 0),
    ).toBe(events.length);
  });
});
