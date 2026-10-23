import { describe, expect, it } from 'vitest';
import { dedupeOrderFamilies, selectCanonicalOrder } from '@/lib/statistics/statsCanonical';
import { makeOrder } from './statisticsFixtures';

describe('statsCanonical', () => {
  it('excludes deleted and cancelled orders', () => {
    const orders = [
      makeOrder({ id: 'deleted', status: 'eliminado' }),
      makeOrder({ id: 'cancelled', status: 'cancelado' }),
      makeOrder({ id: 'valid', status: 'creado' }),
    ];

    expect(dedupeOrderFamilies(orders).map((order) => order.id)).toEqual(['valid']);
  });

  it('counts one order per split family and prefers the parent', () => {
    const parent = makeOrder({
      id: 'parent',
      data: { isSplitParent: true, services: [] },
    });
    const childWithMostServices = makeOrder({
      id: 'child-a',
      splitFrom: 'parent',
      data: { services: [makeOrder().data.services[0], makeOrder().data.services[0]] },
    });
    const anotherChild = makeOrder({
      id: 'child-b',
      splitFrom: 'parent',
    });

    const canonical = dedupeOrderFamilies([childWithMostServices, anotherChild, parent]);

    expect(canonical).toHaveLength(1);
    expect(canonical[0].id).toBe('parent');
  });

  it('uses the order with the most services when there is no parent', () => {
    const small = makeOrder({ id: 'small', splitFrom: 'missing-parent' });
    const large = makeOrder({
      id: 'large',
      splitFrom: 'missing-parent',
      data: { services: [makeOrder().data.services[0], makeOrder().data.services[0]] },
    });

    expect(selectCanonicalOrder([small, large])?.id).toBe('large');
  });

  it('does not merge unrelated orders', () => {
    const orders = [
      makeOrder({ id: 'one' }),
      makeOrder({ id: 'two' }),
      makeOrder({ id: 'child', splitFrom: 'one' }),
    ];

    const canonical = dedupeOrderFamilies(orders);
    expect(canonical.map((order) => order.id).sort()).toEqual(['one', 'two']);
  });

  it('keeps a valid child when its parent was deleted', () => {
    const deletedParent = makeOrder({ id: 'parent', status: 'eliminado' });
    const child = makeOrder({ id: 'child', splitFrom: 'parent' });

    expect(dedupeOrderFamilies([deletedParent, child]).map((order) => order.id)).toEqual(['child']);
  });
});
