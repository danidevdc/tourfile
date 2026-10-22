import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/firestore', async () => await import('../test-utils/firestore-mock'));
vi.mock('@/lib/firebase', () => ({ db: {} }));

import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import type { Firestore } from 'firebase/firestore';
import {
  backfillOrderMonthKeys,
  getServiceOrdersByMonth,
  saveServiceOrder,
  type StoredServiceOrder,
} from '@/lib/serviceOrderStorage';
import type { ServiceOrderData } from '@/lib/serviceOrderGenerator';
import {
  resetMockFirestore,
  setCollectionDocs,
} from '../test-utils/firestore-mock';

function makeStoredOrder(id: string, orderName: string): StoredServiceOrder {
  return {
    id,
    orderName,
    createdBy: 'test@tourfile.com',
    createdAt: new Date(2026, 9, 1),
    status: 'creado',
    data: {
      guia: 'GUIA',
      file: id.toUpperCase(),
      ref: 'GRUPO',
      nPax: '2',
      hotel: 'HOTEL',
      services: [],
    },
  } as StoredServiceOrder;
}

async function readStoredOrders(): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const snapshot = await getDocs(collection(undefined as unknown as Firestore, 'serviceOrders'));
  return snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
}

describe('serviceOrderStorage month index', () => {
  beforeEach(() => {
    resetMockFirestore();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('stores orderMonthKey when creating a new order', async () => {
    const orderData: ServiceOrderData = {
      guia: 'GUIA',
      file: 'CTFI110489',
      ref: 'GRUPO',
      nPax: '2',
      hotel: 'HOTEL',
      services: [{ fecha: '21/10/2026', hora: '09:00', servicio: 'TRASLADO' }],
    };

    await saveServiceOrder(orderData, 'test@tourfile.com', 'ODS_21_OCTUBRE_2026_CTFI110489');

    const stored = await readStoredOrders();
    expect(stored).toHaveLength(1);
    expect(stored[0].data.orderMonthKey).toBe('2026-10');
  });

  it('backfills orderMonthKey only on orders that still lack it', async () => {
    setCollectionDocs('serviceOrders', [
      {
        id: 'october',
        data: {
          orderName: 'ODS_21_OCTUBRE_2026_CTFI110489',
          createdAt: Date.now(),
          status: 'creado',
        },
      },
      {
        id: 'september',
        data: {
          orderName: 'ODS_15_SEPTIEMBRE_2025_CTFI110490',
          orderMonthKey: '2025-09',
          createdAt: Date.now(),
          status: 'creado',
        },
      },
    ]);

    const orders = [
      makeStoredOrder('october', 'ODS_21_OCTUBRE_2026_CTFI110489'),
      {
        ...makeStoredOrder('september', 'ODS_15_SEPTIEMBRE_2025_CTFI110490'),
        orderMonthKey: '2025-09',
      },
    ];

    const updated = await backfillOrderMonthKeys(orders);

    expect(updated).toBe(1);
    const stored = await readStoredOrders();
    expect(stored.find((order) => order.id === 'october')?.data.orderMonthKey).toBe('2026-10');
    expect(stored.find((order) => order.id === 'september')?.data.orderMonthKey).toBe('2025-09');
  });

  it('queries only the requested month once the backfill marker is complete', async () => {
    setCollectionDocs('serviceOrders', [
      {
        id: 'october',
        data: {
          orderName: 'ODS_21_OCTUBRE_2026_CTFI110489',
          orderMonthKey: '2026-10',
          createdAt: Date.now(),
          status: 'creado',
          data: { file: 'OCTOBER', services: [] },
        },
      },
      {
        id: 'september',
        data: {
          orderName: 'ODS_15_SEPTIEMBRE_2025_CTFI110490',
          orderMonthKey: '2025-09',
          createdAt: Date.now(),
          status: 'creado',
          data: { file: 'SEPTEMBER', services: [] },
        },
      },
    ]);
    setCollectionDocs('appConfig', [
      { id: 'orderMonthBackfill', data: { completed: true } },
    ]);

    const orders = await getServiceOrdersByMonth('2026-10');

    expect(orders.map((order) => order.id)).toEqual(['october']);
  });

  it('uses the cached month and applies incremental changes on later loads', async () => {
    setCollectionDocs('serviceOrders', [
      {
        id: 'october',
        data: {
          orderName: 'ODS_21_OCTUBRE_2026_CTFI110489',
          orderMonthKey: '2026-10',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          status: 'creado',
          data: { file: 'OCTOBER', services: [] },
        },
      },
    ]);
    setCollectionDocs('appConfig', [
      { id: 'orderMonthBackfill', data: { completed: true } },
    ]);

    expect((await getServiceOrdersByMonth('2026-10')).map((order) => order.id)).toEqual(['october']);

    await updateDoc(doc(undefined as unknown as Firestore, 'serviceOrders', 'october'), {
      orderMonthKey: '2025-09',
      updatedAt: Date.now() + 60_000,
    });

    expect(await getServiceOrdersByMonth('2026-10')).toEqual([]);
  });
});
