import type { StoredServiceOrder } from '../serviceOrderStorage';

export function isExcludedOrder(order: StoredServiceOrder): boolean {
  return order.status === 'eliminado' || order.status === 'cancelado';
}

function isParentOrder(order: StoredServiceOrder): boolean {
  return order.data?.isSplitParent === true || !order.splitFrom;
}

function serviceCount(order: StoredServiceOrder): number {
  return Array.isArray(order.data?.services) ? order.data.services.length : 0;
}

function createdAtValue(order: StoredServiceOrder): number {
  return order.createdAt instanceof Date ? order.createdAt.getTime() : 0;
}

function compareCanonical(a: StoredServiceOrder, b: StoredServiceOrder): number {
  const aParent = isParentOrder(a) ? 1 : 0;
  const bParent = isParentOrder(b) ? 1 : 0;
  if (aParent !== bParent) return bParent - aParent;

  const serviceDiff = serviceCount(b) - serviceCount(a);
  if (serviceDiff !== 0) return serviceDiff;

  const createdDiff = createdAtValue(a) - createdAtValue(b);
  if (createdDiff !== 0) return createdDiff;

  return a.id.localeCompare(b.id);
}

export function selectCanonicalOrder(orders: StoredServiceOrder[]): StoredServiceOrder | null {
  if (orders.length === 0) return null;
  return [...orders].sort(compareCanonical)[0] ?? null;
}

/**
 * Split children are copies for different responsibles. Counting every copy
 * would multiply the same service, so each family contributes exactly one
 * canonical order: the parent when it is present, otherwise the order with the
 * most service rows.
 */
export function dedupeOrderFamilies(orders: StoredServiceOrder[]): StoredServiceOrder[] {
  const families = new Map<string, StoredServiceOrder[]>();

  for (const order of orders) {
    if (isExcludedOrder(order)) continue;
    const familyId = order.splitFrom ?? order.id;
    const family = families.get(familyId) ?? [];
    family.push(order);
    families.set(familyId, family);
  }

  const canonicalOrders: StoredServiceOrder[] = [];
  families.forEach((family) => {
    const canonical = selectCanonicalOrder(family);
    if (canonical) canonicalOrders.push(canonical);
  });

  return canonicalOrders;
}
