import type { ServiceItem, ServiceOrderData } from '@/lib/serviceOrderGenerator';
import type { OrderStatus, StoredServiceOrder } from '@/lib/serviceOrderStorage';

export function makeService(overrides: Partial<ServiceItem> = {}): ServiceItem {
  return {
    fecha: '15/05/2026',
    hora: '09:00',
    servicio: 'TRASLADO IN',
    guia: 'JUAN PEREZ',
    chofer: 'CARLOS MAMANI',
    ...overrides,
  };
}

export function makeOrder(
  overrides: Partial<Omit<StoredServiceOrder, 'data'>> & {
    data?: Partial<ServiceOrderData> & {
      isSplitParent?: boolean;
      responsible?: { guia?: string; chofer?: string };
    };
    status?: OrderStatus;
  } = {},
): StoredServiceOrder {
  const data: ServiceOrderData = {
    guia: 'JUAN PEREZ',
    file: 'CTFI110489',
    ref: 'REF-1',
    nPax: '10',
    hotel: 'HOTEL CENTRAL',
    services: [makeService()],
    ...overrides.data,
  };

  return {
    id: overrides.id ?? 'order-1',
    orderName: overrides.orderName ?? 'ODS_15_MAYO_2026_CTFI110489',
    orderMonthKey: overrides.orderMonthKey ?? '2026-05',
    createdBy: overrides.createdBy ?? 'test@tourfile.com',
    createdAt: overrides.createdAt ?? new Date('2026-05-01T12:00:00Z'),
    updatedAt: overrides.updatedAt,
    status: overrides.status ?? 'creado',
    splitFrom: overrides.splitFrom,
    data,
  };
}
