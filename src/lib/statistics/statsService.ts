import type { StoredServiceOrder } from '../serviceOrderStorage';
import type { StatsPeriod } from './types';

export type MonthOrdersLoader = (monthKey: string) => Promise<StoredServiceOrder[]>;

function updatedAtValue(order: StoredServiceOrder): number {
  return order.updatedAt instanceof Date ? order.updatedAt.getTime() : 0;
}

/**
 * Loads the selected months plus the lookback month. Each month is requested
 * exactly once; `getServiceOrdersByMonth` already keeps its own monthly cache,
 * so changing filters or exporting never hits Firestore again.
 */
export async function loadStatisticsOrders(
  period: StatsPeriod,
  loadMonth: MonthOrdersLoader,
): Promise<StoredServiceOrder[]> {
  if (period.loadMonths.length === 0) return [];

  const months = [...new Set(period.loadMonths)];
  const results = await Promise.all(months.map((month) => loadMonth(month)));
  const byId = new Map<string, StoredServiceOrder>();

  for (const orders of results) {
    for (const order of orders) {
      const current = byId.get(order.id);
      if (!current || updatedAtValue(order) >= updatedAtValue(current)) {
        byId.set(order.id, order);
      }
    }
  }

  return [...byId.values()];
}
