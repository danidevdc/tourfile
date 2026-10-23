import { describe, expect, it, vi } from 'vitest';
import { loadStatisticsOrders } from '@/lib/statistics/statsService';
import { resolveStatsPeriod } from '@/lib/statistics/statsPeriod';
import { makeOrder } from './statisticsFixtures';

describe('statsService', () => {
  it('loads each required month once, including the lookback month', async () => {
    const loader = vi.fn(async (monthKey: string) => [makeOrder({ id: `order-${monthKey}` })]);
    const period = resolveStatsPeriod('2026-05', '2026-07');

    const orders = await loadStatisticsOrders(period, loader);

    expect(loader.mock.calls.map(([month]) => month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
    ]);
    expect(orders).toHaveLength(4);
  });

  it('deduplicates the same order if it appears in more than one month', async () => {
    const oldOrder = makeOrder({ id: 'shared', updatedAt: new Date('2026-05-01T00:00:00Z') });
    const newOrder = makeOrder({ id: 'shared', updatedAt: new Date('2026-05-02T00:00:00Z') });
    const loader = vi.fn(async (monthKey: string) => (
      monthKey === '2026-04' ? [oldOrder] : [newOrder]
    ));

    const orders = await loadStatisticsOrders(resolveStatsPeriod('2026-05', '2026-05'), loader);

    expect(orders).toHaveLength(1);
    expect(orders[0].updatedAt).toEqual(newOrder.updatedAt);
  });

  it('returns no orders for an empty period without calling Firestore', async () => {
    const loader = vi.fn(async () => []);
    const orders = await loadStatisticsOrders(resolveStatsPeriod('invalid', '2026-10'), loader);

    expect(orders).toEqual([]);
    expect(loader).not.toHaveBeenCalled();
  });
});
