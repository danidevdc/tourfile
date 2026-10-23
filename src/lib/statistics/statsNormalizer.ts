import { parseDateDDMMYYYY } from '../formatters';
import { getMonthKey } from '../orderMonth';
import type { StoredServiceOrder } from '../serviceOrderStorage';
import type { ServiceEvent } from './types';

export const SIN_ASIGNAR_LABEL = 'Sin asignar';
export const SIN_ASIGNAR_KEY = '__sin_asignar__';
export const SIN_SERVICIO_LABEL = 'Sin servicio';
export const SIN_SERVICIO_KEY = '__sin_servicio__';

export function cleanName(value?: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function nameKey(value?: string | null): string {
  const cleaned = cleanName(value);
  if (!cleaned) return '';
  return cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function parsePax(value?: string | null): number {
  const match = String(value ?? '').match(/\d+/);
  if (!match) return 0;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Converts one canonical order into one event per service. Invalid dates are
 * skipped because they cannot be attributed to a month or compared fairly.
 * The order-level guide is used when the service row has no guide.
 */
export function normalizeOrderEvents(order: StoredServiceOrder): ServiceEvent[] {
  const services = Array.isArray(order.data?.services) ? order.data.services : [];
  const fallbackGuide = cleanName(order.data?.guia) || cleanName(order.data?.responsible?.guia);
  const fallbackDriver = cleanName(order.data?.responsible?.chofer);
  const pax = parsePax(order.data?.nPax);
  const familyId = order.splitFrom ?? order.id;

  return services.flatMap((service, serviceIndex) => {
    const date = parseDateDDMMYYYY(service?.fecha ?? '');
    if (!date) return [];

    const guide = cleanName(service?.guia) || fallbackGuide;
    const driver = cleanName(service?.chofer) || fallbackDriver;
    const serviceName = cleanName(service?.servicio);
    const guideKey = nameKey(guide) || SIN_ASIGNAR_KEY;
    const driverKey = nameKey(driver) || SIN_ASIGNAR_KEY;
    const serviceKey = nameKey(serviceName) || SIN_SERVICIO_KEY;

    return [{
      id: `${order.id}::${serviceIndex}`,
      orderId: order.id,
      familyId,
      orderName: order.orderName,
      file: cleanName(order.data?.file),
      ref: cleanName(order.data?.ref),
      guide: guide || SIN_ASIGNAR_LABEL,
      guideKey,
      driver: driver || SIN_ASIGNAR_LABEL,
      driverKey,
      service: serviceName || SIN_SERVICIO_LABEL,
      serviceKey,
      date,
      monthKey: getMonthKey(date),
      pax,
      serviceIndex,
    }];
  });
}
